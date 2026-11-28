"use client";

// Browser-only sessions. There is no server: a session is a local record proving that this
// browser either holds the demo owner key, or that the wallet owner signed a Sign-In-With-Solana
// style message (signature verified locally with ed25519). It gates the UI only; the RELAY
// program is what authorizes every on-chain action.

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ed25519 } from "@noble/curves/ed25519";
import { Keypair, PublicKey } from "@solana/web3.js";
import { storageGet, storageSet } from "./constants";

export interface Session {
  kind: "demo" | "wallet";
  owner: string;
  issuedAt: string;
  expiresAt: string;
  nonce: string;
  /** base64 ed25519 signature over the sign-in message (wallet sessions). */
  signature?: string;
  message?: string;
}

const SESSION_KEY = "relay.session";
export const DEMO_OWNER_KEY = "relay.demo.owner";
export const DEMO_TTL_MS = 24 * 3600_000;
export const WALLET_TTL_MS = 3600_000;

export function readSession(): Session | null {
  const raw = storageGet(SESSION_KEY);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Session;
    if (!s.owner || !s.expiresAt || Date.parse(s.expiresAt) <= Date.now()) return null;
    new PublicKey(s.owner);
    if (s.kind === "demo" && loadDemoOwner()?.publicKey.toBase58() !== s.owner) return null;
    return s;
  } catch {
    return null;
  }
}

export function randomNonce(len = 16): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

// ---------------------------------------------------------------- demo owner key

/** Devnet-only throwaway owner key for the demo account, kept in this browser. */
export function loadDemoOwner(): Keypair | null {
  const raw = storageGet(DEMO_OWNER_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { note?: string; secretKey: number[] } | number[];
    const sk = Array.isArray(parsed) ? parsed : parsed.secretKey;
    return Keypair.fromSecretKey(Uint8Array.from(sk));
  } catch {
    return null;
  }
}

export function loadOrCreateDemoOwner(): Keypair {
  const existing = loadDemoOwner();
  if (existing) return existing;
  const kp = Keypair.generate();
  storageSet(
    DEMO_OWNER_KEY,
    JSON.stringify({ note: "RELAY demo: Devnet-only throwaway owner key. Never send real funds to it.", secretKey: Array.from(kp.secretKey) }),
  );
  return kp;
}

export function forgetDemoOwner(): void {
  storageSet(DEMO_OWNER_KEY, null);
}

// ---------------------------------------------------------------- sign-in message (SIWS style)

export function buildSignInMessage(owner: string, origin: string, nonce: string, issuedAt: Date, expiresAt: Date): string {
  return [
    "relay.studio wants you to sign in with your Solana account:",
    owner,
    "",
    "Sign in to RELAY Studio (Devnet).",
    "",
    `URI: ${origin}`,
    "Version: 1",
    "Chain ID: devnet",
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt.toISOString()}`,
    `Expiration Time: ${expiresAt.toISOString()}`,
  ].join("\n");
}

export function verifySignInSignature(message: string, signature: Uint8Array, owner: string): boolean {
  try {
    return ed25519.verify(signature, new TextEncoder().encode(message), new PublicKey(owner).toBytes());
  } catch {
    return false;
  }
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s);
}

// ---------------------------------------------------------------- context

interface SessionCtx {
  session: Session | null;
  hydrated: boolean;
  startDemoSession(owner: Keypair): Session;
  startWalletSession(params: { owner: string; message: string; signature: Uint8Array; nonce: string; issuedAt: Date; expiresAt: Date }): Session;
  signOut(opts?: { forgetDemoWallet?: boolean }): void;
}

const Ctx = createContext<SessionCtx | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setSession(readSession());
    setHydrated(true);
    const onStorage = (e: StorageEvent) => e.key === SESSION_KEY && setSession(readSession());
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const save = (s: Session | null) => {
    storageSet(SESSION_KEY, s ? JSON.stringify(s) : null);
    setSession(s);
  };

  const startDemoSession = useCallback((owner: Keypair) => {
    const now = new Date();
    const s: Session = {
      kind: "demo",
      owner: owner.publicKey.toBase58(),
      issuedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + DEMO_TTL_MS).toISOString(),
      nonce: randomNonce(),
    };
    save(s);
    return s;
  }, []);

  const startWalletSession = useCallback<SessionCtx["startWalletSession"]>((p) => {
    if (!verifySignInSignature(p.message, p.signature, p.owner)) throw new Error("Signature verification failed");
    const s: Session = {
      kind: "wallet",
      owner: p.owner,
      issuedAt: p.issuedAt.toISOString(),
      expiresAt: p.expiresAt.toISOString(),
      nonce: p.nonce,
      signature: toBase64(p.signature),
      message: p.message,
    };
    save(s);
    return s;
  }, []);

  const signOut = useCallback((opts?: { forgetDemoWallet?: boolean }) => {
    save(null);
    if (opts?.forgetDemoWallet) forgetDemoOwner();
  }, []);

  return <Ctx.Provider value={{ session, hydrated, startDemoSession, startWalletSession, signOut }}>{children}</Ctx.Provider>;
}

export function useSession(): SessionCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession outside SessionProvider");
  return v;
}
