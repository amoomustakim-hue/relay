/** Default public Devnet RPC. Overridable in Settings. */
export const DEFAULT_RPC_URL = "https://api.devnet.solana.com";

/**
 * Persistent Devnet demo Execution Account (mint 9yaLbJwvGJ92xiLH1GPSRHCSETUJ6NHSoSXtYGkGAvjr).
 * The original smoke-test account from docs/devnet-proof.md is HkQ1uGitESghUvVePpWxcKwqLpEsr4WXoQpEcCXTiH7.
 * Loaded read-only by default so the Studio shows live data without a wallet.
 */
export const DEMO_EXECUTION_ACCOUNT = "HsXk1tTskb3BVt4epEk6iDRYgXMcEKA5izB4sHjZgtnr";

export const GITHUB_URL = "https://github.com/amoomustakim-hue/relay";

export const SPL_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";

export const STORAGE_KEYS = {
  rpcUrl: "relay.studio.rpcUrl",
  runtimeUrl: "relay.studio.runtimeUrl",
  account: "relay.studio.account",
} as const;

/** localStorage can be unavailable (private mode, blocked storage): never let it throw. */
export function storageGet(key: string): string | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function storageSet(key: string, value: string | null): void {
  try {
    if (typeof window === "undefined") return;
    if (value === null || value === "") window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}
