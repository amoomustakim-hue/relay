"use client";

import "./polyfills";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAnchorWallet, useConnection } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import {
  AgentInfo,
  ExecutionAccountInfo,
  PolicyInfo,
  RecordInfo,
  RelayClient,
  RelayWallet,
  RequestInfo,
  VaultInfo,
} from "@relay-protocol/sdk";
import { KeypairWallet } from "@relay-protocol/sdk";
import { DEMO_EXECUTION_ACCOUNT, STORAGE_KEYS, storageGet, storageSet } from "./constants";
import { loadDemoOwner, useSession } from "./session";
import { parsePubkey } from "./format";

/** Signer stand-in for read-only access (Inspect mode). It can never sign. */
const READ_ONLY_WALLET: RelayWallet = {
  publicKey: PublicKey.default,
  signTransaction: async <T extends Transaction | VersionedTransaction>(_tx: T): Promise<T> => {
    throw new Error("Read-only: connect a wallet to sign");
  },
  signAllTransactions: async <T extends Transaction | VersionedTransaction>(_txs: T[]): Promise<T[]> => {
    throw new Error("Read-only: connect a wallet to sign");
  },
};

export interface AccountData {
  account: ExecutionAccountInfo;
  vaults: VaultInfo[];
  agents: AgentInfo[];
  policies: PolicyInfo[];
  requests: RequestInfo[];
  records: RecordInfo[];
  /** mint (base58) → decimals, from vaults and policies. */
  decimals: Map<string, number>;
  fetchedAt: number;
}

export interface Role {
  connected: boolean;
  isOwner: boolean;
  isGuardian: boolean;
}

interface RelayCtx {
  readClient: RelayClient;
  /** Client signing with the connected wallet, or null. */
  walletClient: RelayClient | null;
  /** Public key of whoever signs owner actions (demo owner key or connected wallet). */
  walletKey: PublicKey | null;
  /** The signer itself, for code that batches transactions (onboarding). */
  signer: RelayWallet | null;
  selected: string | null;
  select(address: string | null): void;
  data: AccountData | null;
  loading: boolean;
  error: string | null;
  refresh(): Promise<void>;
  role: Role;
}

const Ctx = createContext<RelayCtx | null>(null);

export function RelayProvider({ children }: { children: React.ReactNode }) {
  const { connection } = useConnection();
  const anchorWallet = useAnchorWallet();

  const readClient = useMemo(() => new RelayClient(connection, READ_ONLY_WALLET), [connection]);
  const { session } = useSession();
  // The signer is the demo owner key (demo session) or the connected wallet. A wallet session
  // only signs when the connected wallet is the one that signed in.
  const demoOwner = useMemo(() => (session?.kind === "demo" ? loadDemoOwner() : null), [session]);
  const signer: RelayWallet | null = useMemo(() => {
    if (demoOwner) return new KeypairWallet(demoOwner);
    if (anchorWallet && (!session || session.kind !== "wallet" || anchorWallet.publicKey.toBase58() === session.owner)) return anchorWallet as RelayWallet;
    return null;
  }, [demoOwner, anchorWallet, session]);
  const walletClient = useMemo(() => (signer ? new RelayClient(connection, signer) : null), [connection, signer]);
  const walletKey = signer?.publicKey ?? null;

  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => {
    setSelected(storageGet(STORAGE_KEYS.account) ?? DEMO_EXECUTION_ACCOUNT);
  }, []);
  const select = useCallback((a: string | null) => {
    setSelected(a);
    storageSet(STORAGE_KEYS.account, a);
  }, []);

  const [data, setData] = useState<AccountData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++seq.current;
    const key = selected ? parsePubkey(selected) : null;
    if (!key) {
      setData(null);
      setError(selected ? "Not a valid Solana address" : null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const account = await readClient.fetchExecutionAccount(key);
      const [vaults, agents, policies, requests, records] = await Promise.all([
        readClient.listVaults(key),
        readClient.listAgents(key),
        readClient.listPolicies(key),
        readClient.listRequests(key),
        readClient.listRecords(key),
      ]);
      const decimals = new Map<string, number>();
      for (const v of vaults) decimals.set(v.mint.toBase58(), v.decimals);
      for (const p of policies) decimals.set(p.mint.toBase58(), p.decimals);
      if (id !== seq.current) return;
      setData({ account, vaults, agents, policies, requests, records, decimals, fetchedAt: Date.now() });
    } catch (e) {
      if (id !== seq.current) return;
      const msg = e instanceof Error ? e.message : String(e);
      setData(null);
      setError(/Account does not exist|could not find/i.test(msg) ? "No RELAY Execution Account exists at this address on Devnet" : msg);
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [readClient, selected]);

  useEffect(() => {
    if (selected !== null) void refresh();
  }, [refresh, selected]);

  const role = useMemo<Role>(() => {
    const acct = data?.account;
    return {
      connected: !!walletKey,
      isOwner: !!(walletKey && acct && acct.owner.equals(walletKey)),
      isGuardian: !!(walletKey && acct?.guardian && acct.guardian.equals(walletKey)),
    };
  }, [walletKey, data]);

  return (
    <Ctx.Provider value={{ readClient, walletClient, walletKey, signer, selected, select, data, loading, error, refresh, role }}>
      {children}
    </Ctx.Provider>
  );
}

export function useRelay(): RelayCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useRelay outside RelayProvider");
  return v;
}
