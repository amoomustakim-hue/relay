import { AnchorProvider, BN, Program } from "@anchor-lang/core";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
  getMint,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
  Commitment,
  Connection,
  PublicKey,
  Signer,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";

import {
  Cluster,
  EXECUTION_ACCOUNT_FIELD_OFFSET,
  explorerTx,
  MAX_REQUEST_TTL,
  MIN_REQUEST_TTL,
  Ops,
  OutcomeName,
  outcomeName,
  OWNER_FIELD_OFFSET,
  RELAY_PROGRAM_ID,
} from "./constants.js";
import { decodeFixedString, encodeLabel, encodePurpose, newRequestId, requestIdToString, ZERO_HASH } from "./encoding.js";
import { decodeRelayError, RelayError, RelayErrorInfo } from "./errors.js";
import { IDL } from "./idl.js";
import {
  findAgentAuthorization,
  findExecutionAccount,
  findPolicy,
  findRecord,
  findRequest,
  findVault,
  findVaultTokenAccount,
} from "./pda.js";
import { authorizeSpend, breakerWouldTrip, hasOp, isExpired, remainingAllowance } from "./policy.js";
import type { RelayCore } from "./relay_core_types.js";
import { RelayWallet } from "./wallet.js";

export type Amount = bigint | number | string;
const bn = (v: Amount | BN): BN => (BN.isBN(v) ? (v as BN) : new BN(v.toString()));
const big = (v: BN | number | bigint): bigint => BigInt(v.toString());
const enumName = (v: Record<string, unknown>): string => Object.keys(v)[0];

// ------------------------------------------------------------------ public result & account types

export interface TxResult {
  /** true only when the transaction landed and succeeded (confirmed). */
  ok: boolean;
  /** Present whenever the transaction reached the cluster (success OR on-chain failure). */
  signature?: string;
  /** true if the transaction landed on-chain (it may still have failed). */
  landed: boolean;
  error?: RelayErrorInfo;
  logs?: string[];
  explorerUrl?: string;
}

export interface ExecutionResult extends TxResult {
  /** executed | blocked_by_breaker on success; "rejected" if the program refused it. */
  outcome: OutcomeName | "rejected";
  nonce: bigint;
  record?: PublicKey;
  requestId: string;
}

export interface RequestResult extends TxResult {
  nonce: bigint;
  request?: PublicKey;
  requestId: string;
}

export interface ExecutionAccountInfo {
  address: PublicKey;
  creator: PublicKey;
  accountId: bigint;
  owner: PublicKey;
  pendingOwner: PublicKey | null;
  guardian: PublicKey | null;
  status: "active" | "suspended";
  agentCount: number;
  createdAt: bigint;
  updatedAt: bigint;
}

export interface VaultInfo {
  address: PublicKey;
  executionAccount: PublicKey;
  mint: PublicKey;
  tokenAccount: PublicKey;
  decimals: number;
  enabled: boolean;
  balance: bigint;
  totalDeposited: bigint;
  totalWithdrawn: bigint;
  totalExecuted: bigint;
  breakerLimit: bigint;
  breakerWindowStart: bigint;
  breakerSpent: bigint;
}

export interface AgentInfo {
  address: PublicKey;
  executionAccount: PublicKey;
  agent: PublicKey;
  label: string;
  status: "active" | "revoked";
  allowedOps: number;
  approvedPrograms: PublicKey[];
  approvedRecipients: PublicKey[];
  expiresAt: bigint | null;
  nextNonce: bigint;
  lastExecutedAt: bigint;
  createdAt: bigint;
}

export interface PolicyInfo {
  address: PublicKey;
  executionAccount: PublicKey;
  agentAuthorization: PublicKey;
  mint: PublicKey;
  decimals: number;
  maxPerTx: bigint;
  dailyLimit: bigint;
  approvalLimit: bigint;
  windowStart: bigint;
  spentInWindow: bigint;
  lifetimeSpent: bigint;
  txCount: bigint;
}

export interface RecordInfo {
  address: PublicKey;
  executionAccount: PublicKey;
  agentAuthorization: PublicKey;
  agent: PublicKey;
  nonce: bigint;
  requestId: string;
  targetProgram: PublicKey;
  mint: PublicKey;
  destination: PublicKey;
  recipientOwner: PublicKey;
  amount: bigint;
  slot: bigint;
  timestamp: bigint;
  outcome: OutcomeName;
  purpose: string;
  intentHash: string | null;
}

export interface RequestInfo {
  address: PublicKey;
  executionAccount: PublicKey;
  agentAuthorization: PublicKey;
  agent: PublicKey;
  nonce: bigint;
  requestId: string;
  mint: PublicKey;
  destination: PublicKey;
  recipientOwner: PublicKey;
  amount: bigint;
  purpose: string;
  createdAt: bigint;
  expiresAt: bigint;
  rentPayer: PublicKey;
}

export interface PreflightResult {
  ok: boolean;
  /** Name of the RelayError the program WOULD return, if any. */
  reason?: string;
  /** Largest amount the agent could move right now without escalation. */
  remainingAllowance: bigint;
  /** true if this transfer would trip the account-wide circuit breaker. */
  wouldTripBreaker: boolean;
  /** true if the amount is above the autonomous limit but within the approval limit. */
  canEscalate: boolean;
}

export interface RelayClientOptions {
  commitment?: Commitment;
  cluster?: Cluster;
  programId?: PublicKey;
}

export interface SendOptions {
  /**
   * Skip RPC simulation so a transaction the program will reject still LANDS on-chain and its
   * failure is visible in explorers. Used to demonstrate on-chain enforcement.
   */
  skipPreflight?: boolean;
  extraSigners?: Signer[];
}

// ------------------------------------------------------------------ client

/**
 * RelayClient wraps RELAY Core with typed helpers. Construct one per signer:
 * the owner's wallet for configuration, or an agent's keypair for execution.
 */
export class RelayClient {
  readonly program: Program<RelayCore>;
  readonly connection: Connection;
  readonly wallet: RelayWallet;
  readonly cluster: Cluster;
  readonly commitment: Commitment;

  constructor(connection: Connection, wallet: RelayWallet, opts: RelayClientOptions = {}) {
    this.connection = connection;
    this.wallet = wallet;
    this.cluster = opts.cluster ?? "devnet";
    this.commitment = opts.commitment ?? "confirmed";
    const provider = new AnchorProvider(connection, wallet, { commitment: this.commitment });
    const idl = opts.programId
      ? ({ ...(IDL as unknown as object), address: opts.programId.toBase58() } as unknown as RelayCore)
      : IDL;
    this.program = new Program<RelayCore>(idl, provider);
  }

  get programId(): PublicKey {
    return this.program.programId ?? RELAY_PROGRAM_ID;
  }

  // ---------------------------------------------------------------- transaction plumbing

  /** Sign with the client wallet (fee payer) + extra signers, send, confirm, decode errors. */
  async send(ixs: TransactionInstruction[], opts: SendOptions = {}): Promise<TxResult> {
    const { blockhash, lastValidBlockHeight } = await this.connection.getLatestBlockhash(this.commitment);
    const tx = new Transaction({ feePayer: this.wallet.publicKey, blockhash, lastValidBlockHeight }).add(...ixs);
    if (opts.extraSigners?.length) tx.partialSign(...opts.extraSigners);
    const signed = await this.wallet.signTransaction(tx);

    let signature: string;
    try {
      signature = await this.connection.sendRawTransaction(signed.serialize(), {
        skipPreflight: opts.skipPreflight ?? false,
        preflightCommitment: this.commitment,
        maxRetries: 5,
      });
    } catch (e) {
      // Rejected during simulation: never reached the chain.
      const logs = (e as { logs?: string[] }).logs ?? (await (e as { getLogs?: (c: Connection) => Promise<string[]> }).getLogs?.(this.connection).catch(() => undefined));
      return { ok: false, landed: false, error: decodeRelayError(e, logs), logs };
    }

    // web3.js either RETURNS { value: { err } } or, when its status poll wins the race, THROWS the
    // raw on-chain error object. Both mean "landed and failed". A real Error (e.g. blockhash
    // expiry) means we can't tell; report it as not-landed so callers may retry (nonce-protected).
    let onChainErr: unknown = null;
    try {
      const conf = await this.connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, this.commitment);
      onChainErr = conf.value.err;
    } catch (e) {
      if (e instanceof Error) return { ok: false, landed: false, signature, error: decodeRelayError(e) };
      onChainErr = e;
    }
    const explorerUrl = explorerTx(signature, this.cluster);
    if (!onChainErr) return { ok: true, landed: true, signature, explorerUrl };
    const conf = { value: { err: onChainErr } };

    // Landed on-chain but failed: fetch logs for a precise error.
    const txInfo = await this.connection
      .getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 })
      .catch(() => null);
    const logs = txInfo?.meta?.logMessages ?? undefined;
    return { ok: false, landed: true, signature, explorerUrl, error: decodeRelayError(conf.value.err, logs), logs };
  }

  private async sendOrThrow(ixs: TransactionInstruction[], opts: SendOptions = {}): Promise<TxResult> {
    const res = await this.send(ixs, opts);
    if (!res.ok) throw new RelayError(res.error!, res.signature, res.logs);
    return res;
  }

  private async mintDecimals(mint: PublicKey): Promise<number> {
    return (await getMint(this.connection, mint, this.commitment, TOKEN_PROGRAM_ID)).decimals;
  }

  // ---------------------------------------------------------------- owner: account lifecycle

  async createExecutionAccount(params: { accountId?: Amount; guardian?: PublicKey | null } = {}) {
    const accountId = BigInt((params.accountId ?? 0).toString());
    const executionAccount = findExecutionAccount(this.wallet.publicKey, accountId, this.programId);
    const ix = await this.program.methods
      .initializeExecutionAccount(bn(accountId), params.guardian ?? null)
      .accountsStrict({
        creator: this.wallet.publicKey,
        executionAccount,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
    const res = await this.sendOrThrow([ix]);
    return { ...res, executionAccount };
  }

  async setGuardian(executionAccount: PublicKey, guardian: PublicKey | null) {
    const ix = await this.program.methods
      .updateExecutionAccount(guardian)
      .accountsStrict({ owner: this.wallet.publicKey, executionAccount })
      .instruction();
    return this.sendOrThrow([ix]);
  }

  async suspend(executionAccount: PublicKey) {
    const ix = await this.program.methods
      .suspendExecutionAccount()
      .accountsStrict({ authority: this.wallet.publicKey, executionAccount })
      .instruction();
    return this.sendOrThrow([ix]);
  }

  async reactivate(executionAccount: PublicKey) {
    const ix = await this.program.methods
      .reactivateExecutionAccount()
      .accountsStrict({ owner: this.wallet.publicKey, executionAccount })
      .instruction();
    return this.sendOrThrow([ix]);
  }

  async proposeOwner(executionAccount: PublicKey, newOwner: PublicKey) {
    const ix = await this.program.methods
      .proposeOwner(newOwner)
      .accountsStrict({ owner: this.wallet.publicKey, executionAccount })
      .instruction();
    return this.sendOrThrow([ix]);
  }

  async acceptOwner(executionAccount: PublicKey) {
    const ix = await this.program.methods
      .acceptOwner()
      .accountsStrict({ newOwner: this.wallet.publicKey, executionAccount })
      .instruction();
    return this.sendOrThrow([ix]);
  }

  // ---------------------------------------------------------------- owner: vaults

  async registerAsset(executionAccount: PublicKey, mint: PublicKey) {
    const ix = await this.program.methods
      .registerAsset()
      .accountsStrict({
        owner: this.wallet.publicKey,
        executionAccount,
        mint,
        vault: findVault(executionAccount, mint, this.programId),
        vaultTokenAccount: findVaultTokenAccount(executionAccount, mint),
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
    return this.sendOrThrow([ix]);
  }

  /** Deposit from the signer's associated token account (or `source`). Anyone may deposit. */
  async deposit(executionAccount: PublicKey, mint: PublicKey, amount: Amount, source?: PublicKey) {
    const ix = await this.program.methods
      .deposit(bn(amount))
      .accountsStrict({
        depositor: this.wallet.publicKey,
        executionAccount,
        vault: findVault(executionAccount, mint, this.programId),
        mint,
        vaultTokenAccount: findVaultTokenAccount(executionAccount, mint),
        depositorTokenAccount: source ?? getAssociatedTokenAddressSync(mint, this.wallet.publicKey),
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .instruction();
    return this.sendOrThrow([ix]);
  }

  /** Owner withdrawal to `destination` (defaults to the owner's ATA, created if needed). */
  async withdraw(executionAccount: PublicKey, mint: PublicKey, amount: Amount, destination?: PublicKey) {
    const ixs: TransactionInstruction[] = [];
    const dest = destination ?? getAssociatedTokenAddressSync(mint, this.wallet.publicKey);
    if (!destination)
      ixs.push(createAssociatedTokenAccountIdempotentInstruction(this.wallet.publicKey, dest, this.wallet.publicKey, mint));
    ixs.push(
      await this.program.methods
        .withdraw(bn(amount))
        .accountsStrict({
          owner: this.wallet.publicKey,
          executionAccount,
          vault: findVault(executionAccount, mint, this.programId),
          mint,
          vaultTokenAccount: findVaultTokenAccount(executionAccount, mint),
          destination: dest,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .instruction(),
    );
    return this.sendOrThrow(ixs);
  }

  async configureCircuitBreaker(executionAccount: PublicKey, mint: PublicKey, limit: Amount) {
    const ix = await this.program.methods
      .configureCircuitBreaker(bn(limit))
      .accountsStrict({
        owner: this.wallet.publicKey,
        executionAccount,
        vault: findVault(executionAccount, mint, this.programId),
      })
      .instruction();
    return this.sendOrThrow([ix]);
  }

  // ---------------------------------------------------------------- owner: agents & policies

  async authorizeAgent(params: {
    executionAccount: PublicKey;
    agent: PublicKey;
    label?: string;
    allowedOps?: number;
    expiresAt?: Amount | null;
  }) {
    const agentAuthorization = findAgentAuthorization(params.executionAccount, params.agent, this.programId);
    const ix = await this.program.methods
      .authorizeAgent(
        params.agent,
        encodeLabel(params.label ?? "agent"),
        params.allowedOps ?? Ops.TRANSFER,
        params.expiresAt == null ? null : bn(params.expiresAt),
      )
      .accountsStrict({
        owner: this.wallet.publicKey,
        executionAccount: params.executionAccount,
        agentAuthorization,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
    const res = await this.sendOrThrow([ix]);
    return { ...res, agentAuthorization };
  }

  private configureAgentAccounts(executionAccount: PublicKey, agent: PublicKey) {
    return {
      owner: this.wallet.publicKey,
      executionAccount,
      agentAuthorization: findAgentAuthorization(executionAccount, agent, this.programId),
    };
  }

  async updateAgent(executionAccount: PublicKey, agent: PublicKey, allowedOps: number, expiresAt: Amount | null) {
    const ix = await this.program.methods
      .updateAgent(allowedOps, expiresAt == null ? null : bn(expiresAt))
      .accountsStrict(this.configureAgentAccounts(executionAccount, agent))
      .instruction();
    return this.sendOrThrow([ix]);
  }

  async addApprovedRecipient(executionAccount: PublicKey, agent: PublicKey, recipient: PublicKey) {
    const ix = await this.program.methods
      .addApprovedRecipient(recipient)
      .accountsStrict(this.configureAgentAccounts(executionAccount, agent))
      .instruction();
    return this.sendOrThrow([ix]);
  }

  async removeApprovedRecipient(executionAccount: PublicKey, agent: PublicKey, recipient: PublicKey) {
    const ix = await this.program.methods
      .removeApprovedRecipient(recipient)
      .accountsStrict(this.configureAgentAccounts(executionAccount, agent))
      .instruction();
    return this.sendOrThrow([ix]);
  }

  /** v1 supports only the SPL Token program as a target. */
  async addApprovedProgram(executionAccount: PublicKey, agent: PublicKey, program: PublicKey = TOKEN_PROGRAM_ID) {
    const ix = await this.program.methods
      .addApprovedProgram(program)
      .accountsStrict(this.configureAgentAccounts(executionAccount, agent))
      .instruction();
    return this.sendOrThrow([ix]);
  }

  async removeApprovedProgram(executionAccount: PublicKey, agent: PublicKey, program: PublicKey = TOKEN_PROGRAM_ID) {
    const ix = await this.program.methods
      .removeApprovedProgram(program)
      .accountsStrict(this.configureAgentAccounts(executionAccount, agent))
      .instruction();
    return this.sendOrThrow([ix]);
  }

  async configurePolicy(params: {
    executionAccount: PublicKey;
    agent: PublicKey;
    mint: PublicKey;
    maxPerTx: Amount;
    dailyLimit: Amount;
    approvalLimit?: Amount;
  }) {
    const agentAuthorization = findAgentAuthorization(params.executionAccount, params.agent, this.programId);
    const ix = await this.program.methods
      .configurePolicy(bn(params.maxPerTx), bn(params.dailyLimit), bn(params.approvalLimit ?? 0))
      .accountsStrict({
        owner: this.wallet.publicKey,
        executionAccount: params.executionAccount,
        agentAuthorization,
        vault: findVault(params.executionAccount, params.mint, this.programId),
        mint: params.mint,
        executionPolicy: findPolicy(agentAuthorization, params.mint, this.programId),
        systemProgram: SystemProgram.programId,
      })
      .instruction();
    return this.sendOrThrow([ix]);
  }

  async updateSpendingLimit(params: {
    executionAccount: PublicKey;
    agent: PublicKey;
    mint: PublicKey;
    maxPerTx: Amount;
    dailyLimit: Amount;
    approvalLimit?: Amount;
  }) {
    const agentAuthorization = findAgentAuthorization(params.executionAccount, params.agent, this.programId);
    const ix = await this.program.methods
      .updateSpendingLimit(bn(params.maxPerTx), bn(params.dailyLimit), bn(params.approvalLimit ?? 0))
      .accountsStrict({
        owner: this.wallet.publicKey,
        executionAccount: params.executionAccount,
        agentAuthorization,
        executionPolicy: findPolicy(agentAuthorization, params.mint, this.programId),
      })
      .instruction();
    return this.sendOrThrow([ix]);
  }

  /** Owner or guardian. */
  async revokeAgent(executionAccount: PublicKey, agent: PublicKey) {
    const ix = await this.program.methods
      .revokeAgent()
      .accountsStrict({
        authority: this.wallet.publicKey,
        executionAccount,
        agentAuthorization: findAgentAuthorization(executionAccount, agent, this.programId),
      })
      .instruction();
    return this.sendOrThrow([ix]);
  }

  /** Owner approves an escalated request: tokens move now. */
  async approveRequest(request: PublicKey) {
    const req = await this.fetchRequest(request);
    const ix = await this.program.methods
      .approveRequest()
      .accountsStrict({
        owner: this.wallet.publicKey,
        executionAccount: req.executionAccount,
        agentAuthorization: req.agentAuthorization,
        executionPolicy: findPolicy(req.agentAuthorization, req.mint, this.programId),
        vault: findVault(req.executionAccount, req.mint, this.programId),
        mint: req.mint,
        vaultTokenAccount: findVaultTokenAccount(req.executionAccount, req.mint),
        destination: req.destination,
        executionRequest: request,
        transactionRecord: findRecord(req.agentAuthorization, req.nonce, this.programId),
        rentPayer: req.rentPayer,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
    const res = await this.sendOrThrow([ix]);
    return { ...res, record: findRecord(req.agentAuthorization, req.nonce, this.programId) };
  }

  /** Owner or guardian denies (or cleans up an expired) request. */
  async denyRequest(request: PublicKey) {
    const req = await this.fetchRequest(request);
    const ix = await this.program.methods
      .denyRequest()
      .accountsStrict({
        authority: this.wallet.publicKey,
        executionAccount: req.executionAccount,
        executionRequest: request,
        rentPayer: req.rentPayer,
      })
      .instruction();
    return this.sendOrThrow([ix]);
  }

  async closeTransactionRecord(record: PublicKey) {
    const rec = await this.program.account.transactionRecord.fetch(record);
    const ix = await this.program.methods
      .closeTransactionRecord()
      .accountsStrict({
        owner: this.wallet.publicKey,
        executionAccount: rec.executionAccount,
        transactionRecord: record,
        rentPayer: rec.rentPayer,
      })
      .instruction();
    return this.sendOrThrow([ix]);
  }

  // ---------------------------------------------------------------- agent: execution

  private async agentContext(executionAccount: PublicKey, mint: PublicKey, recipient: PublicKey, destination?: PublicKey) {
    const agent = this.wallet.publicKey;
    const agentAuthorization = findAgentAuthorization(executionAccount, agent, this.programId);
    const auth = await this.program.account.agentAuthorization.fetchNullable(agentAuthorization);
    const nonce = auth ? big(auth.nextNonce) : 0n;
    const dest = destination ?? getAssociatedTokenAddressSync(mint, recipient, true);
    return { agent, agentAuthorization, nonce, destination: dest };
  }

  /**
   * Agent transfers `amount` (base units) of `mint` to `recipient`'s token account.
   * Returns the on-chain outcome; does not throw on program rejection.
   */
  async executeTransfer(params: {
    executionAccount: PublicKey;
    mint: PublicKey;
    recipient: PublicKey;
    amount: Amount;
    purpose: string;
    intentHash?: number[];
    destination?: PublicKey;
    createRecipientAta?: boolean;
    skipPreflight?: boolean;
  }): Promise<ExecutionResult> {
    const ctx = await this.agentContext(params.executionAccount, params.mint, params.recipient, params.destination);
    const { id, bytes } = newRequestId();
    const record = findRecord(ctx.agentAuthorization, ctx.nonce, this.programId);
    const ixs: TransactionInstruction[] = [];
    if (!params.destination && params.createRecipientAta !== false)
      ixs.push(createAssociatedTokenAccountIdempotentInstruction(this.wallet.publicKey, ctx.destination, params.recipient, params.mint));
    ixs.push(
      await this.program.methods
        .executeTransfer(bn(params.amount), bn(ctx.nonce), bytes, encodePurpose(params.purpose), params.intentHash ?? ZERO_HASH)
        .accountsStrict({
          agent: ctx.agent,
          payer: this.wallet.publicKey,
          executionAccount: params.executionAccount,
          agentAuthorization: ctx.agentAuthorization,
          executionPolicy: findPolicy(ctx.agentAuthorization, params.mint, this.programId),
          vault: findVault(params.executionAccount, params.mint, this.programId),
          mint: params.mint,
          vaultTokenAccount: findVaultTokenAccount(params.executionAccount, params.mint),
          destination: ctx.destination,
          transactionRecord: record,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .instruction(),
    );
    const res = await this.send(ixs, { skipPreflight: params.skipPreflight });
    if (!res.ok) return { ...res, outcome: "rejected", nonce: ctx.nonce, requestId: id };
    const rec = await this.fetchRecord(record);
    return { ...res, outcome: rec.outcome, nonce: ctx.nonce, record, requestId: id };
  }

  /** Agent asks the owner to approve a transfer above its autonomous limit. */
  async requestTransfer(params: {
    executionAccount: PublicKey;
    mint: PublicKey;
    recipient: PublicKey;
    amount: Amount;
    purpose: string;
    intentHash?: number[];
    ttlSeconds?: number;
    destination?: PublicKey;
    createRecipientAta?: boolean;
    skipPreflight?: boolean;
  }): Promise<RequestResult> {
    const ttl = params.ttlSeconds ?? 86_400;
    if (ttl < MIN_REQUEST_TTL || ttl > MAX_REQUEST_TTL) throw new Error("ttlSeconds must be between 60 and 604800");
    const ctx = await this.agentContext(params.executionAccount, params.mint, params.recipient, params.destination);
    const { id, bytes } = newRequestId();
    const request = findRequest(ctx.agentAuthorization, ctx.nonce, this.programId);
    const ixs: TransactionInstruction[] = [];
    if (!params.destination && params.createRecipientAta !== false)
      ixs.push(createAssociatedTokenAccountIdempotentInstruction(this.wallet.publicKey, ctx.destination, params.recipient, params.mint));
    ixs.push(
      await this.program.methods
        .requestTransfer(bn(params.amount), bn(ctx.nonce), bytes, encodePurpose(params.purpose), params.intentHash ?? ZERO_HASH, ttl)
        .accountsStrict({
          agent: ctx.agent,
          payer: this.wallet.publicKey,
          executionAccount: params.executionAccount,
          agentAuthorization: ctx.agentAuthorization,
          executionPolicy: findPolicy(ctx.agentAuthorization, params.mint, this.programId),
          vault: findVault(params.executionAccount, params.mint, this.programId),
          mint: params.mint,
          vaultTokenAccount: findVaultTokenAccount(params.executionAccount, params.mint),
          destination: ctx.destination,
          executionRequest: request,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .instruction(),
    );
    const res = await this.send(ixs, { skipPreflight: params.skipPreflight });
    return { ...res, nonce: ctx.nonce, request: res.ok ? request : undefined, requestId: id };
  }

  /** The agent revokes its own authorization (e.g. after detecting a compromise). */
  async renounce(executionAccount: PublicKey) {
    const ix = await this.program.methods
      .renounceAgent()
      .accountsStrict({
        agent: this.wallet.publicKey,
        agentAuthorization: findAgentAuthorization(executionAccount, this.wallet.publicKey, this.programId),
      })
      .instruction();
    return this.sendOrThrow([ix]);
  }

  // ---------------------------------------------------------------- reads

  async fetchExecutionAccount(address: PublicKey): Promise<ExecutionAccountInfo> {
    return normalizeExecutionAccount(address, await this.program.account.executionAccount.fetch(address));
  }

  /** All Execution Accounts currently owned by `owner`. */
  async listExecutionAccounts(owner: PublicKey): Promise<ExecutionAccountInfo[]> {
    const all = await this.program.account.executionAccount.all([{ memcmp: { offset: OWNER_FIELD_OFFSET, bytes: owner.toBase58() } }]);
    return all.map((a) => normalizeExecutionAccount(a.publicKey, a.account));
  }

  async fetchVault(executionAccount: PublicKey, mint: PublicKey): Promise<VaultInfo> {
    const address = findVault(executionAccount, mint, this.programId);
    const v = await this.program.account.vaultAccount.fetch(address);
    const bal = await this.connection.getTokenAccountBalance(v.tokenAccount, this.commitment);
    return normalizeVault(address, v, BigInt(bal.value.amount));
  }

  async listVaults(executionAccount: PublicKey): Promise<VaultInfo[]> {
    const all = await this.program.account.vaultAccount.all([this.byExecutionAccount(executionAccount)]);
    return Promise.all(
      all.map(async (a) => {
        const bal = await this.connection.getTokenAccountBalance(a.account.tokenAccount, this.commitment);
        return normalizeVault(a.publicKey, a.account, BigInt(bal.value.amount));
      }),
    );
  }

  async fetchAgent(executionAccount: PublicKey, agent: PublicKey): Promise<AgentInfo> {
    const address = findAgentAuthorization(executionAccount, agent, this.programId);
    return normalizeAgent(address, await this.program.account.agentAuthorization.fetch(address));
  }

  async listAgents(executionAccount: PublicKey): Promise<AgentInfo[]> {
    const all = await this.program.account.agentAuthorization.all([this.byExecutionAccount(executionAccount)]);
    return all.map((a) => normalizeAgent(a.publicKey, a.account));
  }

  async fetchPolicy(executionAccount: PublicKey, agent: PublicKey, mint: PublicKey): Promise<PolicyInfo> {
    const address = findPolicy(findAgentAuthorization(executionAccount, agent, this.programId), mint, this.programId);
    return normalizePolicy(address, await this.program.account.executionPolicy.fetch(address));
  }

  async listPolicies(executionAccount: PublicKey): Promise<PolicyInfo[]> {
    const all = await this.program.account.executionPolicy.all([this.byExecutionAccount(executionAccount)]);
    return all.map((a) => normalizePolicy(a.publicKey, a.account));
  }

  async fetchRecord(address: PublicKey): Promise<RecordInfo> {
    return normalizeRecord(address, await this.program.account.transactionRecord.fetch(address));
  }

  /** On-chain records for an account, newest first. (Rejected attempts are not stored on-chain; see the runtime indexer.) */
  async listRecords(executionAccount: PublicKey): Promise<RecordInfo[]> {
    const all = await this.program.account.transactionRecord.all([this.byExecutionAccount(executionAccount)]);
    return all.map((a) => normalizeRecord(a.publicKey, a.account)).sort((a, b) => Number(b.timestamp - a.timestamp));
  }

  async fetchRequest(address: PublicKey): Promise<RequestInfo> {
    return normalizeRequest(address, await this.program.account.executionRequest.fetch(address));
  }

  async listRequests(executionAccount: PublicKey): Promise<RequestInfo[]> {
    const all = await this.program.account.executionRequest.all([this.byExecutionAccount(executionAccount)]);
    return all.map((a) => normalizeRequest(a.publicKey, a.account)).sort((a, b) => Number(b.createdAt - a.createdAt));
  }

  /**
   * ADVISORY check of what the program would decide for a transfer by this client's agent.
   * Never a substitute for on-chain enforcement.
   */
  async preflightTransfer(params: { executionAccount: PublicKey; mint: PublicKey; recipient: PublicKey; amount: Amount }): Promise<PreflightResult> {
    const amount = BigInt(params.amount.toString());
    const now = BigInt(Math.floor(Date.now() / 1000));
    const [ea, agent, policy, vault] = await Promise.all([
      this.fetchExecutionAccount(params.executionAccount),
      this.fetchAgent(params.executionAccount, this.wallet.publicKey),
      this.fetchPolicy(params.executionAccount, this.wallet.publicKey, params.mint),
      this.fetchVault(params.executionAccount, params.mint),
    ]);
    const limits = { maxPerTx: policy.maxPerTx, dailyLimit: policy.dailyLimit };
    const state = { windowStart: policy.windowStart, spentInWindow: policy.spentInWindow };
    const remaining = remainingAllowance(limits, state, now);
    const breaker = { windowStart: vault.breakerWindowStart, spentInWindow: vault.breakerSpent };
    const base = {
      remainingAllowance: remaining,
      wouldTripBreaker: breakerWouldTrip(vault.breakerLimit, breaker, now, amount),
      canEscalate: policy.approvalLimit > 0n && amount > policy.maxPerTx && amount <= policy.approvalLimit,
    };
    const fail = (reason: string): PreflightResult => ({ ok: false, reason, ...base });
    if (ea.status !== "active") return fail("AccountSuspended");
    if (agent.status !== "active") return fail("AgentRevoked");
    if (isExpired(agent.expiresAt, now)) return fail("AgentExpired");
    if (!hasOp(agent.allowedOps)) return fail("OperationNotPermitted");
    if (!agent.approvedPrograms.some((p) => p.equals(TOKEN_PROGRAM_ID))) return fail("ProgramNotApproved");
    if (!agent.approvedRecipients.some((r) => r.equals(params.recipient))) return fail("RecipientNotApproved");
    const d = authorizeSpend(limits, state, now, amount);
    if (!d.ok) return fail(d.reason);
    if (vault.balance < amount) return fail("InsufficientVaultBalance");
    return { ok: true, ...base };
  }

  private byExecutionAccount(executionAccount: PublicKey) {
    return { memcmp: { offset: EXECUTION_ACCOUNT_FIELD_OFFSET, bytes: executionAccount.toBase58() } };
  }
}

// ------------------------------------------------------------------ normalizers (Anchor → plain TS)

/* eslint-disable @typescript-eslint/no-explicit-any */
function normalizeExecutionAccount(address: PublicKey, a: any): ExecutionAccountInfo {
  return {
    address,
    creator: a.creator,
    accountId: big(a.accountId),
    owner: a.owner,
    pendingOwner: a.pendingOwner ?? null,
    guardian: a.guardian ?? null,
    status: enumName(a.status) as "active" | "suspended",
    agentCount: a.agentCount,
    createdAt: big(a.createdAt),
    updatedAt: big(a.updatedAt),
  };
}

function normalizeVault(address: PublicKey, v: any, balance: bigint): VaultInfo {
  return {
    address,
    executionAccount: v.executionAccount,
    mint: v.mint,
    tokenAccount: v.tokenAccount,
    decimals: v.decimals,
    enabled: v.enabled,
    balance,
    totalDeposited: big(v.totalDeposited),
    totalWithdrawn: big(v.totalWithdrawn),
    totalExecuted: big(v.totalExecuted),
    breakerLimit: big(v.breakerLimit),
    breakerWindowStart: big(v.breakerWindowStart),
    breakerSpent: big(v.breakerSpent),
  };
}

function normalizeAgent(address: PublicKey, a: any): AgentInfo {
  return {
    address,
    executionAccount: a.executionAccount,
    agent: a.agent,
    label: decodeFixedString(a.label),
    status: enumName(a.status) as "active" | "revoked",
    allowedOps: a.allowedOps,
    approvedPrograms: a.approvedPrograms,
    approvedRecipients: a.approvedRecipients,
    expiresAt: a.expiresAt == null ? null : big(a.expiresAt),
    nextNonce: big(a.nextNonce),
    lastExecutedAt: big(a.lastExecutedAt),
    createdAt: big(a.createdAt),
  };
}

function normalizePolicy(address: PublicKey, p: any): PolicyInfo {
  return {
    address,
    executionAccount: p.executionAccount,
    agentAuthorization: p.agentAuthorization,
    mint: p.mint,
    decimals: p.decimals,
    maxPerTx: big(p.maxPerTx),
    dailyLimit: big(p.dailyLimit),
    approvalLimit: big(p.approvalLimit),
    windowStart: big(p.windowStart),
    spentInWindow: big(p.spentInWindow),
    lifetimeSpent: big(p.lifetimeSpent),
    txCount: big(p.txCount),
  };
}

function normalizeRecord(address: PublicKey, r: any): RecordInfo {
  const hash: number[] = Array.from(r.intentHash);
  return {
    address,
    executionAccount: r.executionAccount,
    agentAuthorization: r.agentAuthorization,
    agent: r.agent,
    nonce: big(r.nonce),
    requestId: requestIdToString(r.requestId),
    targetProgram: r.targetProgram,
    mint: r.mint,
    destination: r.destination,
    recipientOwner: r.recipientOwner,
    amount: big(r.amount),
    slot: big(r.slot),
    timestamp: big(r.timestamp),
    outcome: outcomeName(r.outcome),
    purpose: decodeFixedString(r.purpose),
    intentHash: hash.every((b) => b === 0) ? null : hash.map((b) => b.toString(16).padStart(2, "0")).join(""),
  };
}

function normalizeRequest(address: PublicKey, r: any): RequestInfo {
  return {
    address,
    executionAccount: r.executionAccount,
    agentAuthorization: r.agentAuthorization,
    agent: r.agent,
    nonce: big(r.nonce),
    requestId: requestIdToString(r.requestId),
    mint: r.mint,
    destination: r.destination,
    recipientOwner: r.recipientOwner,
    amount: big(r.amount),
    purpose: decodeFixedString(r.purpose),
    createdAt: big(r.createdAt),
    expiresAt: big(r.expiresAt),
    rentPayer: r.rentPayer,
  };
}
