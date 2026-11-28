import type {
  BlockhashWithExpiryBlockHeight,
  Commitment,
  ConfirmedSignatureInfo,
  PublicKey,
  SendOptions,
  SignatureStatus,
  SignaturesForAddressOptions,
  TransactionSignature,
} from "@solana/web3.js";

import type { RpcTransaction } from "./parser.js";

/**
 * The subset of `@solana/web3.js` `Connection` the runtime uses. A real `Connection` satisfies it;
 * tests pass a mock. Read-only except `sendRawTransaction`, which only relays bytes the agent signed.
 */
export interface RelayRpc {
  sendRawTransaction(raw: Buffer | Uint8Array | number[], opts?: SendOptions): Promise<TransactionSignature>;
  getSignatureStatuses(
    signatures: TransactionSignature[],
    config?: { searchTransactionHistory: boolean },
  ): Promise<{ context: { slot: number }; value: (SignatureStatus | null)[] }>;
  getBlockHeight(commitmentOrConfig?: Commitment | { commitment?: Commitment }): Promise<number>;
  isBlockhashValid(
    blockhash: BlockhashWithExpiryBlockHeight["blockhash"],
    rawConfig?: { commitment?: Commitment },
  ): Promise<{ context: { slot: number }; value: boolean }>;
  getSignaturesForAddress(
    address: PublicKey,
    options?: SignaturesForAddressOptions,
    commitment?: "confirmed" | "finalized",
  ): Promise<ConfirmedSignatureInfo[]>;
  getTransaction(
    signature: string,
    rawConfig: { commitment?: "confirmed" | "finalized"; maxSupportedTransactionVersion: number },
  ): Promise<RpcTransaction | null>;
}
