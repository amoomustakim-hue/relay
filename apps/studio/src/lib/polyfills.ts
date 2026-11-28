// Solana libraries expect Node's Buffer to exist globally. Import this module before anything
// that touches @solana/web3.js, Anchor or the RELAY SDK.
import { Buffer } from "buffer";

if (typeof globalThis !== "undefined" && !(globalThis as { Buffer?: unknown }).Buffer) {
  (globalThis as { Buffer?: unknown }).Buffer = Buffer;
}

export {};
