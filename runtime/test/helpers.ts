import { BN } from "@anchor-lang/core";
import { IDL, RELAY_PROGRAM_ID } from "@relay-protocol/sdk";
import {
  Keypair,
  PublicKey,
  SignatureStatus,
  SystemProgram,
  TransactionError,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import bs58 from "bs58";

import { buildApp } from "../src/app.js";
import { ExecutionService } from "../src/executions.js";
import { Indexer } from "../src/indexer.js";
import { coder, RpcTransaction } from "../src/parser.js";
import type { RelayRpc } from "../src/rpc.js";
import { MemoryStore } from "../src/store/memory.js";

export const PROGRAM_ID = RELAY_PROGRAM_ID;
export const BLOCKHASH = "GHtXQBsoZHVnNFa9YevAzFr17DJjgHXk3ycTKD5xD3Zi";
export const API_KEY = "test-admin-key-0123456789";

/** A throwaway-keypair-signed transaction with one RELAY `renounce_agent` instruction (never sent anywhere). */
export function relayTx(opts: { signer?: Keypair; sign?: boolean; extraData?: number } = {}) {
  const signer = opts.signer ?? Keypair.generate();
  const authorization = Keypair.generate().publicKey;
  const ix = new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: signer.publicKey, isSigner: true, isWritable: true },
      { pubkey: authorization, isSigner: false, isWritable: true },
    ],
    data: coder.instruction.encode("renounce_agent", {}),
  });
  const msg = new TransactionMessage({ payerKey: signer.publicKey, recentBlockhash: BLOCKHASH, instructions: [ix] }).compileToV0Message();
  const tx = new VersionedTransaction(msg);
  if (opts.sign !== false) tx.sign([signer]);
  const raw = Buffer.from(tx.serialize());
  return { tx, base64: raw.toString("base64"), signature: bs58.encode(tx.signatures[0]), signer };
}

/** A signed transaction with NO RELAY instruction (plain SOL transfer). */
export function nonRelayTx(): string {
  const signer = Keypair.generate();
  const ix = SystemProgram.transfer({ fromPubkey: signer.publicKey, toPubkey: Keypair.generate().publicKey, lamports: 1 });
  const msg = new TransactionMessage({ payerKey: signer.publicKey, recentBlockhash: BLOCKHASH, instructions: [ix] }).compileToV0Message();
  const tx = new VersionedTransaction(msg);
  tx.sign([signer]);
  return Buffer.from(tx.serialize()).toString("base64");
}

/** Encode an IDL event as an Anchor `Program data:` log line. */
export function eventLog(name: string, data: Record<string, unknown>): string {
  const ev = (IDL as unknown as { events: { name: string; discriminator: number[] }[] }).events.find((e) => e.name === name)!;
  const body = coder.types.encode(name, data);
  return `Program data: ${Buffer.concat([Buffer.from(ev.discriminator), body]).toString("base64")}`;
}

export interface FakeChainTx {
  signature: string;
  slot: number;
  executionAccount: PublicKey;
  agent: Keypair;
  destination?: PublicKey;
  amount?: number;
  err?: TransactionError | null;
  extraLogs?: string[];
}

/** A fetched-transaction lookalike for an `execute_transfer` (success or on-chain failure). */
export function fakeTransfer(t: FakeChainTx): RpcTransaction {
  const pid = PROGRAM_ID.toBase58();
  const ix = new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      "agent",
      "payer",
      "execution_account",
      "agent_authorization",
      "execution_policy",
      "vault",
      "mint",
      "vault_token_account",
      "destination",
      "transaction_record",
      "token_program",
      "system_program",
    ].map((n) => ({
      pubkey:
        n === "agent" || n === "payer"
          ? t.agent.publicKey
          : n === "execution_account"
            ? t.executionAccount
            : Keypair.generate().publicKey,
      isSigner: n === "agent" || n === "payer",
      isWritable: true,
    })),
    data: coder.instruction.encode("execute_transfer", {
      amount: new BN(t.amount ?? 20),
      nonce: new BN(0),
      request_id: new Array(16).fill(1),
      purpose: new Array(64).fill(0),
      intent_hash: new Array(32).fill(0),
    }),
  });
  const message = new TransactionMessage({
    payerKey: t.agent.publicKey,
    recentBlockhash: BLOCKHASH,
    instructions: [ix],
  }).compileToV0Message();
  const failed = !!t.err;
  const logs = [
    `Program ${pid} invoke [1]`,
    "Program log: Instruction: ExecuteTransfer",
    ...(failed
      ? [
          "Program log: AnchorError occurred. Error Code: ExceedsPerTransactionLimit. Error Number: 6012. Error Message: Amount exceeds the per-transaction limit.",
          `Program ${pid} failed: custom program error: 0x177c`,
        ]
      : [
          eventLog("TransferExecuted", {
            execution_account: t.executionAccount,
            agent: t.agent.publicKey,
            nonce: new BN(0),
            request_id: new Array(16).fill(1),
            mint: Keypair.generate().publicKey,
            destination: t.destination ?? Keypair.generate().publicKey,
            recipient_owner: Keypair.generate().publicKey,
            amount: new BN(t.amount ?? 20),
            spent_in_window: new BN(t.amount ?? 20),
            record: Keypair.generate().publicKey,
            purpose: Array.from(Buffer.from("invoice #1".padEnd(64, "\0"))),
            intent_hash: new Array(32).fill(7),
          }),
          ...(t.extraLogs ?? []),
          `Program ${pid} success`,
        ]),
  ];
  return {
    slot: t.slot,
    blockTime: 1_700_000_000 + t.slot,
    transaction: { message, signatures: [t.signature] },
    meta: { err: t.err ?? null, logMessages: logs },
  };
}

/** Programmable in-memory RPC double. */
export class MockRpc implements RelayRpc {
  sent: { raw: Buffer; skipPreflight?: boolean }[] = [];
  sendImpl: (raw: Buffer, skipPreflight?: boolean) => Promise<string> = async () => "sig";
  statuses = new Map<string, SignatureStatus>();
  blockhashValid = true;
  blockHeight = 100;
  /** Newest first, as the RPC returns them. */
  programSignatures: { signature: string; slot: number; err: TransactionError | null }[] = [];
  transactions = new Map<string, RpcTransaction>();
  getTransactionCalls = 0;

  async sendRawTransaction(raw: Buffer | Uint8Array | number[], opts?: { skipPreflight?: boolean }) {
    const b = Buffer.from(raw as Uint8Array);
    this.sent.push({ raw: b, skipPreflight: opts?.skipPreflight });
    return this.sendImpl(b, opts?.skipPreflight);
  }
  async getSignatureStatuses(signatures: string[]) {
    return { context: { slot: 1 }, value: signatures.map((s) => this.statuses.get(s) ?? null) };
  }
  async getBlockHeight() {
    return this.blockHeight;
  }
  async isBlockhashValid() {
    return { context: { slot: 1 }, value: this.blockhashValid };
  }
  async getSignaturesForAddress(_a: PublicKey, o?: { until?: string; before?: string; limit?: number }) {
    let list = this.programSignatures;
    if (o?.until) {
      const i = list.findIndex((s) => s.signature === o.until);
      if (i >= 0) list = list.slice(0, i);
    }
    if (o?.before) {
      const i = list.findIndex((s) => s.signature === o.before);
      list = i >= 0 ? list.slice(i + 1) : [];
    }
    return list
      .slice(0, o?.limit ?? 1000)
      .map((s) => ({ signature: s.signature, slot: s.slot, err: s.err, memo: null, blockTime: null }));
  }
  async getTransaction(signature: string) {
    this.getTransactionCalls++;
    return this.transactions.get(signature) ?? null;
  }
}

export async function setup(opts: { apiKey?: string | null } = {}) {
  const store = new MemoryStore();
  const rpc = new MockRpc();
  const executions = new ExecutionService({ store, rpc, programId: PROGRAM_ID, cluster: "devnet" });
  const indexer = new Indexer({ store, rpc, programId: PROGRAM_ID, cluster: "devnet" });
  const app = await buildApp({
    store,
    executions,
    indexer,
    cluster: "devnet",
    programId: PROGRAM_ID,
    apiKey: opts.apiKey === undefined ? API_KEY : opts.apiKey,
  });
  return { store, rpc, executions, indexer, app };
}

export const fakeSig = (n: number): string => bs58.encode(Buffer.alloc(64, n));
