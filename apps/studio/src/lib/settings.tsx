"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { DEFAULT_RPC_URL, STORAGE_KEYS, storageGet, storageSet } from "./constants";

interface Settings {
  rpcUrl: string;
  /** Optional RELAY Runtime (indexer) base URL. Empty = not connected. */
  runtimeUrl: string;
  hydrated: boolean;
  setRpcUrl(v: string): void;
  setRuntimeUrl(v: string): void;
  reset(): void;
}

const Ctx = createContext<Settings | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [rpcUrl, setRpc] = useState(DEFAULT_RPC_URL);
  const [runtimeUrl, setRuntime] = useState("");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setRpc(storageGet(STORAGE_KEYS.rpcUrl) || DEFAULT_RPC_URL);
    setRuntime(storageGet(STORAGE_KEYS.runtimeUrl) || "");
    setHydrated(true);
  }, []);

  const setRpcUrl = useCallback((v: string) => {
    const val = v.trim() || DEFAULT_RPC_URL;
    setRpc(val);
    storageSet(STORAGE_KEYS.rpcUrl, val === DEFAULT_RPC_URL ? null : val);
  }, []);
  const setRuntimeUrl = useCallback((v: string) => {
    const val = v.trim().replace(/\/+$/, "");
    setRuntime(val);
    storageSet(STORAGE_KEYS.runtimeUrl, val || null);
  }, []);
  const reset = useCallback(() => {
    setRpcUrl(DEFAULT_RPC_URL);
    setRuntimeUrl("");
  }, [setRpcUrl, setRuntimeUrl]);

  return <Ctx.Provider value={{ rpcUrl, runtimeUrl, hydrated, setRpcUrl, setRuntimeUrl, reset }}>{children}</Ctx.Provider>;
}

export function useSettings(): Settings {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSettings outside SettingsProvider");
  return v;
}
