import { Keypair, PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";

/**
 * Minimal signer interface. Compatible with Solana wallet-adapter wallets in the browser and
 * with {@link KeypairWallet} in Node. RELAY never needs a private key, only a signer.
 */
export interface RelayWallet {
  publicKey: PublicKey;
  signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T>;
  signAllTransactions<T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]>;
}

/** Wallet backed by an in-memory Keypair (Node / agents / scripts only). */
export class KeypairWallet implements RelayWallet {
  constructor(readonly payer: Keypair) {}

  get publicKey(): PublicKey {
    return this.payer.publicKey;
  }

  async signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T> {
    if (tx instanceof VersionedTransaction) tx.sign([this.payer]);
    else tx.partialSign(this.payer);
    return tx;
  }

  async signAllTransactions<T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]> {
    for (const tx of txs) await this.signTransaction(tx);
    return txs;
  }
}

/** Parse a Solana CLI keypair file's contents (JSON byte array). */
export function keypairFromJson(json: string): Keypair {
  const bytes = JSON.parse(json) as number[];
  if (!Array.isArray(bytes) || bytes.length !== 64) throw new Error("expected a 64-byte JSON keypair array");
  return Keypair.fromSecretKey(Uint8Array.from(bytes));
}
