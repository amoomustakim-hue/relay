"use client";

// Self-serve Devnet sandbox. The visitor's wallet is the OWNER; a throwaway agent keypair is
// generated in the browser. Instructions are built with the SDK's Anchor program (same account
// lists as RelayClient in packages/sdk/src/client.ts) so several fit in one wallet approval.

import { BN } from "@anchor-lang/core";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMint2Instruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
  getMinimumBalanceForRentExemptMint,
  MINT_SIZE,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  decodeRelayError,
  encodeLabel,
  findAgentAuthorization,
  findExecutionAccount,
  findPolicy,
  findVault,
  findVaultTokenAccount,
  Ops,
  RelayClient,
  RelayErrorInfo,
} from "@relay-protocol/sdk";
import { storageGet, storageSet } from "./constants";

export const SANDBOX_DECIMALS = 6;
export const UNIT = 10n ** BigInt(SANDBOX_DECIMALS);
export const SANDBOX_MINT_AMOUNT = 1_000n * UNIT;
export const SANDBOX_POLICY = { maxPerTx: 50n * UNIT, dailyLimit: 100n * UNIT, approvalLimit: 500n * UNIT };
/** SOL sent from the owner to the burner agent: tx fees + rent for records, requests and ATAs. */
export const AGENT_FUNDING_LAMPORTS = Math.round(0.025 * LAMPORTS_PER_SOL);
const AGENT_MIN_LAMPORTS = Math.round(0.012 * LAMPORTS_PER_SOL);
export const MIN_OWNER_SOL = 0.05;
export const DEVNET_GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

// ---------------------------------------------------------------- local persistence

export interface SandboxRecord {
  version: 1;
  owner: string;
  accountId: string;
  executionAccount: string;
  mint: string;
  /** Devnet-only throwaway mint keypair, needed again only if the first transaction failed. */
  mintSecret: number[];
  agent: string;
  supplier: string;
  createdAt: number;
}

const recordKey = (owner: string) => `relay.studio.sandbox.${owner}`;
const burnerKey = (ea: string) => `relay.studio.burner.${ea}`;

export function loadSandbox(owner: PublicKey): SandboxRecord | null {
  const raw = storageGet(recordKey(owner.toBase58()));
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as SandboxRecord;
    return r.version === 1 && r.owner === owner.toBase58() ? r : null;
  } catch {
    return null;
  }
}

export function forgetSandbox(owner: PublicKey): void {
  storageSet(recordKey(owner.toBase58()), null);
}

/** Devnet-only throwaway agent key stored in this browser, keyed by Execution Account. */
export function loadBurnerAgent(executionAccount: string): Keypair | null {
  const raw = storageGet(burnerKey(executionAccount));
  if (!raw) return null;
  try {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw) as number[]));
  } catch {
    return null;
  }
}

/** Pick the first unused account id for this owner and generate fresh burner keys. */
export async function newSandbox(client: RelayClient, owner: PublicKey): Promise<SandboxRecord> {
  let accountId = -1;
  for (let start = 0; start < 256 && accountId < 0; start += 16) {
    const ids = Array.from({ length: 16 }, (_, i) => start + i);
    const infos = await client.connection.getMultipleAccountsInfo(ids.map((i) => findExecutionAccount(owner, BigInt(i), client.programId)));
    const free = infos.findIndex((x) => x === null);
    if (free !== -1) accountId = ids[free];
  }
  if (accountId < 0) throw new Error("No free account id found");
  const mint = Keypair.generate();
  const agent = Keypair.generate();
  const supplier = Keypair.generate(); // only its public key is used, as the approved recipient
  const ea = findExecutionAccount(owner, BigInt(accountId), client.programId).toBase58();
  const rec: SandboxRecord = {
    version: 1,
    owner: owner.toBase58(),
    accountId: String(accountId),
    executionAccount: ea,
    mint: mint.publicKey.toBase58(),
    mintSecret: Array.from(mint.secretKey),
    agent: agent.publicKey.toBase58(),
    supplier: supplier.publicKey.toBase58(),
    createdAt: Date.now(),
  };
  storageSet(burnerKey(ea), JSON.stringify(Array.from(agent.secretKey)));
  storageSet(recordKey(rec.owner), JSON.stringify(rec));
  return rec;
}

// ---------------------------------------------------------------- on-chain detection

export interface SandboxState {
  mintExists: boolean;
  ownerTokenBalance: bigint;
  accountExists: boolean;
  accountStatus: "active" | "suspended" | null;
  agentLamports: number;
  vaultExists: boolean;
  vaultBalance: bigint;
  deposited: boolean;
  agentAuthExists: boolean;
  agentStatus: "active" | "revoked" | null;
  recipientApproved: boolean;
  programApproved: boolean;
  policyExists: boolean;
}

export async function detectSandbox(client: RelayClient, rec: SandboxRecord): Promise<SandboxState> {
  const owner = new PublicKey(rec.owner);
  const mint = new PublicKey(rec.mint);
  const ea = new PublicKey(rec.executionAccount);
  const agent = new PublicKey(rec.agent);
  const supplier = new PublicKey(rec.supplier);
  const auth = findAgentAuthorization(ea, agent, client.programId);
  const ownerAta = getAssociatedTokenAddressSync(mint, owner);
  const vault = findVault(ea, mint, client.programId);
  const policy = findPolicy(auth, mint, client.programId);

  const [mintInfo, eaInfo, agentInfo, vaultInfo, authInfo, policyInfo, ataInfo] = await client.connection.getMultipleAccountsInfo(
    [mint, ea, agent, vault, auth, policy, ownerAta],
    "confirmed",
  );
  const st: SandboxState = {
    mintExists: !!mintInfo,
    ownerTokenBalance: 0n,
    accountExists: !!eaInfo,
    accountStatus: null,
    agentLamports: agentInfo?.lamports ?? 0,
    vaultExists: !!vaultInfo,
    vaultBalance: 0n,
    deposited: false,
    agentAuthExists: !!authInfo,
    agentStatus: null,
    recipientApproved: false,
    programApproved: false,
    policyExists: !!policyInfo,
  };
  if (ataInfo) st.ownerTokenBalance = BigInt((await client.connection.getTokenAccountBalance(ownerAta, "confirmed")).value.amount);
  if (eaInfo) st.accountStatus = (await client.fetchExecutionAccount(ea)).status;
  if (vaultInfo) {
    const v = await client.fetchVault(ea, mint);
    st.vaultBalance = v.balance;
    st.deposited = v.totalDeposited > 0n;
  }
  if (authInfo) {
    const a = await client.fetchAgent(ea, agent);
    st.agentStatus = a.status;
    st.recipientApproved = a.approvedRecipients.some((r) => r.equals(supplier));
    st.programApproved = a.approvedPrograms.some((p) => p.equals(TOKEN_PROGRAM_ID));
  }
  return st;
}

export function setupComplete(s: SandboxState): boolean {
  return s.mintExists && s.accountExists && s.agentLamports >= AGENT_MIN_LAMPORTS && s.vaultExists && s.deposited && s.agentAuthExists && s.recipientApproved && s.programApproved && s.policyExists;
}

// ---------------------------------------------------------------- transaction plan

export interface SetupGroup {
  title: string;
  steps: string[];
  ixs: TransactionInstruction[];
  signers: Keypair[];
}

/** Builds only what is still missing on-chain, so a failed setup can simply be resumed. */
export async function planSetup(client: RelayClient, rec: SandboxRecord, s: SandboxState): Promise<SetupGroup[]> {
  const owner = new PublicKey(rec.owner);
  const mint = new PublicKey(rec.mint);
  const ea = new PublicKey(rec.executionAccount);
  const agent = new PublicKey(rec.agent);
  const supplier = new PublicKey(rec.supplier);
  const program = client.program;
  const auth = findAgentAuthorization(ea, agent, client.programId);
  const vault = findVault(ea, mint, client.programId);
  const vaultTokenAccount = findVaultTokenAccount(ea, mint);
  const ownerAta = getAssociatedTokenAddressSync(mint, owner);

  const a: SetupGroup = { title: "Test token, Execution Account, agent gas", steps: [], ixs: [], signers: [] };
  if (!s.mintExists) {
    const mintKp = Keypair.fromSecretKey(Uint8Array.from(rec.mintSecret));
    const rent = await getMinimumBalanceForRentExemptMint(client.connection);
    a.ixs.push(
      SystemProgram.createAccount({ fromPubkey: owner, newAccountPubkey: mint, lamports: rent, space: MINT_SIZE, programId: TOKEN_PROGRAM_ID }),
      createInitializeMint2Instruction(mint, SANDBOX_DECIMALS, owner, null),
      createAssociatedTokenAccountIdempotentInstruction(owner, ownerAta, owner, mint),
      createMintToInstruction(mint, ownerAta, owner, SANDBOX_MINT_AMOUNT),
    );
    a.signers.push(mintKp);
    a.steps.push("Create test token dUSDC (6 decimals, you are the mint authority)", "Mint 1,000 dUSDC to your wallet");
  }
  if (!s.accountExists) {
    a.ixs.push(
      await program.methods
        .initializeExecutionAccount(new BN(rec.accountId), null)
        .accountsStrict({ creator: owner, executionAccount: ea, systemProgram: SystemProgram.programId })
        .instruction(),
    );
    a.steps.push(`Create your Execution Account (#${rec.accountId})`);
  }
  if (s.agentLamports < AGENT_MIN_LAMPORTS) {
    a.ixs.push(SystemProgram.transfer({ fromPubkey: owner, toPubkey: agent, lamports: AGENT_FUNDING_LAMPORTS - s.agentLamports }));
    a.steps.push(`Send ${((AGENT_FUNDING_LAMPORTS - s.agentLamports) / LAMPORTS_PER_SOL).toFixed(3)} SOL to the burner agent for fees and rent`);
  }

  const b: SetupGroup = { title: "Vault and deposit", steps: [], ixs: [], signers: [] };
  if (!s.vaultExists) {
    b.ixs.push(
      await program.methods
        .registerAsset()
        .accountsStrict({
          owner,
          executionAccount: ea,
          mint,
          vault,
          vaultTokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
          associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .instruction(),
    );
    b.steps.push("Register dUSDC as a vault asset");
  }
  if (!s.deposited) {
    // If the mint already existed (resume), deposit whatever the owner still holds, up to 1,000.
    const amount = s.mintExists ? (s.ownerTokenBalance < SANDBOX_MINT_AMOUNT ? s.ownerTokenBalance : SANDBOX_MINT_AMOUNT) : SANDBOX_MINT_AMOUNT;
    if (amount > 0n) {
      b.ixs.push(
        await program.methods
          .deposit(new BN(amount.toString()))
          .accountsStrict({
            depositor: owner,
            executionAccount: ea,
            vault,
            mint,
            vaultTokenAccount,
            depositorTokenAccount: ownerAta,
            tokenProgram: TOKEN_PROGRAM_ID,
          })
          .instruction(),
      );
      b.steps.push(`Deposit ${(amount / UNIT).toString()} dUSDC into the vault`);
    }
  }

  const c: SetupGroup = { title: "Agent permissions and policy", steps: [], ixs: [], signers: [] };
  const cfg = { owner, executionAccount: ea, agentAuthorization: auth };
  if (!s.agentAuthExists) {
    c.ixs.push(
      await program.methods
        .authorizeAgent(agent, encodeLabel("sandbox-agent"), Ops.TRANSFER, null)
        .accountsStrict({ ...cfg, systemProgram: SystemProgram.programId })
        .instruction(),
    );
    c.steps.push("Authorize the burner agent (transfer only)");
  }
  if (!s.recipientApproved) {
    c.ixs.push(await program.methods.addApprovedRecipient(supplier).accountsStrict(cfg).instruction());
    c.steps.push("Approve the supplier as a recipient");
  }
  if (!s.programApproved) {
    c.ixs.push(await program.methods.addApprovedProgram(TOKEN_PROGRAM_ID).accountsStrict(cfg).instruction());
    c.steps.push("Approve the SPL Token program");
  }
  if (!s.policyExists) {
    c.ixs.push(
      await program.methods
        .configurePolicy(new BN(SANDBOX_POLICY.maxPerTx.toString()), new BN(SANDBOX_POLICY.dailyLimit.toString()), new BN(SANDBOX_POLICY.approvalLimit.toString()))
        .accountsStrict({
          ...cfg,
          vault,
          mint,
          executionPolicy: findPolicy(auth, mint, client.programId),
          systemProgram: SystemProgram.programId,
        })
        .instruction(),
    );
    c.steps.push("Policy: 50 per tx, 100 per day, owner approval up to 500");
  }
  return [a, b, c].filter((g) => g.ixs.length > 0);
}

// ---------------------------------------------------------------- sending with the wallet

export interface OwnerSigner {
  publicKey: PublicKey;
  signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T>;
  signAllTransactions?<T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]>;
}

export class SandboxTxError extends Error {
  constructor(
    readonly group: number,
    readonly info: RelayErrorInfo,
    readonly signature?: string,
    readonly logs?: string[],
  ) {
    super(`${info.name}: ${info.message}`);
  }
}

export type GroupProgress = { group: number; status: "signing" | "sending" | "confirmed" | "failed"; signature?: string };

/**
 * One wallet approval for all groups (signAllTransactions when available), then send and confirm
 * them in order: each one depends on accounts the previous one created.
 */
export async function sendGroups(connection: Connection, signer: OwnerSigner, groups: SetupGroup[], onProgress: (p: GroupProgress) => void): Promise<string[]> {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const txs = groups.map((g) => {
    const tx = new Transaction({ feePayer: signer.publicKey, blockhash, lastValidBlockHeight }).add(...g.ixs);
    if (g.signers.length) tx.partialSign(...g.signers);
    return tx;
  });
  groups.forEach((_, i) => onProgress({ group: i, status: "signing" }));
  let signed: Transaction[];
  if (signer.signAllTransactions && txs.length > 1) signed = await signer.signAllTransactions(txs);
  else {
    signed = [];
    for (const t of txs) signed.push(await signer.signTransaction(t));
  }

  const sigs: string[] = [];
  for (let i = 0; i < signed.length; i++) {
    onProgress({ group: i, status: "sending" });
    let signature: string;
    try {
      signature = await connection.sendRawTransaction(signed[i].serialize(), { preflightCommitment: "confirmed", maxRetries: 5 });
    } catch (e) {
      onProgress({ group: i, status: "failed" });
      const logs = (e as { logs?: string[] }).logs;
      throw new SandboxTxError(i, decodeRelayError(e, logs), undefined, logs);
    }
    let err: unknown = null;
    try {
      err = (await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed")).value.err;
    } catch (e) {
      err = e;
    }
    if (err) {
      onProgress({ group: i, status: "failed", signature });
      const tx = await connection.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 }).catch(() => null);
      const logs = tx?.meta?.logMessages ?? undefined;
      throw new SandboxTxError(i, decodeRelayError(err, logs), signature, logs);
    }
    onProgress({ group: i, status: "confirmed", signature });
    sigs.push(signature);
  }
  return sigs;
}
