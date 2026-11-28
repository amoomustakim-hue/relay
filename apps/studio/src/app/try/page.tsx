"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import {
  currentWindow,
  explorerAddress,
  explorerTx,
  KeypairWallet,
  RelayClient,
  remainingAllowance,
  toBaseUnits,
} from "@relay-protocol/sdk";
import { Badge, Button, cx, Notice, Spinner } from "@/components/ui";
import { useRelay } from "@/lib/relay";
import { errMessage, fmtAmount, shortAddr } from "@/lib/format";
import {
  detectSandbox,
  DEVNET_GENESIS,
  forgetSandbox,
  GroupProgress,
  loadBurnerAgent,
  loadSandbox,
  MIN_OWNER_SOL,
  newSandbox,
  planSetup,
  SANDBOX_DECIMALS,
  SandboxRecord,
  SandboxState,
  SandboxTxError,
  sendGroups,
  SetupGroup,
  setupComplete,
} from "@/lib/sandbox";

const FAUCET = "https://faucet.solana.com";

export default function TryPage() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const owner = wallet.publicKey;
  const { readClient } = useRelay();

  // ---- step 1: network + balance
  const [genesis, setGenesis] = useState<string | null>(null);
  const [rpcError, setRpcError] = useState<string | null>(null);
  const [sol, setSol] = useState<number | null>(null);
  useEffect(() => {
    connection
      .getGenesisHash()
      .then(setGenesis)
      .catch((e) => setRpcError(errMessage(e)));
  }, [connection]);
  const refreshSol = useCallback(async () => {
    if (!owner) return setSol(null);
    try {
      setSol((await connection.getBalance(owner, "confirmed")) / LAMPORTS_PER_SOL);
    } catch (e) {
      setRpcError(errMessage(e));
    }
  }, [connection, owner]);
  useEffect(() => {
    void refreshSol();
  }, [refreshSol]);

  // ---- step 2: sandbox record + on-chain state
  const [rec, setRec] = useState<SandboxRecord | null>(null);
  const [state, setState] = useState<SandboxState | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [detectError, setDetectError] = useState<string | null>(null);

  const detect = useCallback(
    async (r: SandboxRecord | null) => {
      if (!r) return setState(null);
      setDetecting(true);
      setDetectError(null);
      try {
        setState(await detectSandbox(readClient, r));
      } catch (e) {
        setDetectError(errMessage(e));
      } finally {
        setDetecting(false);
      }
    },
    [readClient],
  );

  useEffect(() => {
    const r = owner ? loadSandbox(owner) : null;
    setRec(r);
    void detect(r);
  }, [owner, detect]);

  const onDevnet = genesis === null ? null : genesis === DEVNET_GENESIS;
  const ready = !!rec && !!state && setupComplete(state);
  const agentKp = useMemo(() => (rec ? loadBurnerAgent(rec.executionAccount) : null), [rec]);

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-3 flex flex-wrap gap-2">
          <Badge tone="warn">Devnet only</Badge>
          <Badge>Free test SOL</Badge>
          <Badge>No backend: your wallet signs everything</Badge>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">Try RELAY on Devnet</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
          You become the owner of a real Execution Account. A throwaway agent key is generated in this browser. Then you watch the RELAY program allow, reject and escalate the agent&apos;s
          payments on-chain.
        </p>
      </div>

      {/* ---------------------------------------------------------------- 1 */}
      <Step n={1} title="Connect a Devnet wallet" done={!!owner && onDevnet === true && (sol ?? 0) >= MIN_OWNER_SOL}>
        {rpcError && <Notice tone="bad">RPC error: {rpcError}</Notice>}
        {onDevnet === false && (
          <Notice tone="bad">
            The Studio&apos;s RPC is not Devnet (genesis {genesis?.slice(0, 8)}…). Reset it in Settings; the sandbox only works on Devnet.
          </Notice>
        )}
        {!owner ? (
          <ConnectPrompt />
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span>
                Owner <span className="font-mono text-[12.5px]">{owner.toBase58()}</span>
              </span>
              <span>
                Balance{" "}
                <span className={cx("font-mono", sol !== null && sol < MIN_OWNER_SOL ? "text-warn" : "text-fg")}>{sol === null ? "…" : `${sol.toFixed(3)} SOL`}</span>
              </span>
              <Button size="sm" variant="ghost" onClick={() => void refreshSol()}>
                Refresh
              </Button>
            </div>
            <p className="text-xs text-muted">
              Set your wallet to <strong className="text-fg">Devnet</strong> so its previews match (Phantom: Settings → Developer Settings → Testnet Mode, then Solana Devnet. Solflare:
              Settings → Network → Devnet). The Studio submits every transaction to Devnet itself.
            </p>
            {sol !== null && sol < MIN_OWNER_SOL && (
              <Notice tone="warn">
                You need about {MIN_OWNER_SOL} SOL on Devnet for rent and fees. Devnet SOL is free test currency with no value: get some at{" "}
                <a href={FAUCET} target="_blank" rel="noreferrer" className="underline">
                  faucet.solana.com
                </a>{" "}
                (paste your address, pick Devnet), then press Refresh.
              </Notice>
            )}
          </div>
        )}
      </Step>

      {/* ---------------------------------------------------------------- 2 */}
      <Step n={2} title="Create your sandbox" done={ready} disabled={!owner || onDevnet !== true}>
        {owner && (
          <SetupPanel
            owner={owner}
            rec={rec}
            state={state}
            detecting={detecting}
            detectError={detectError}
            lowSol={sol !== null && sol < MIN_OWNER_SOL}
            onRecord={(r) => setRec(r)}
            onRedetect={(r) => detect(r)}
            onReset={() => {
              forgetSandbox(owner);
              setRec(null);
              setState(null);
            }}
            afterSend={() => void refreshSol()}
          />
        )}
      </Step>

      {/* ---------------------------------------------------------------- 3 */}
      <Step n={3} title="Agent playground" disabled={!ready}>
        {ready && rec && state && (agentKp ? <Playground rec={rec} agentKp={agentKp} state={state} onChanged={() => detect(rec)} /> : <MissingKey onReset={() => { forgetSandbox(owner!); setRec(null); setState(null); }} />)}
      </Step>

      {/* ---------------------------------------------------------------- 4 */}
      <Step n={4} title="Inspect it like an owner" disabled={!ready}>
        {ready && rec && <FinalLinks rec={rec} />}
      </Step>
    </div>
  );
}

// ---------------------------------------------------------------- building blocks

function Step({ n, title, done, disabled, children }: { n: number; title: string; done?: boolean; disabled?: boolean; children?: React.ReactNode }) {
  return (
    <section className={cx("rounded-lg border bg-panel", disabled ? "border-line opacity-50" : "border-line")}>
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <span className={cx("grid h-6 w-6 place-items-center rounded-full border font-mono text-xs", done ? "border-good/50 text-good" : "border-line2 text-muted")}>{done ? "✓" : n}</span>
        <h2 className="text-sm font-medium">{title}</h2>
      </header>
      {!disabled && children && <div className="space-y-4 p-4">{children}</div>}
    </section>
  );
}

function ConnectPrompt() {
  const { setVisible } = useWalletModal();
  return (
    <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-muted">Phantom, Solflare or any Solana wallet. Your wallet becomes the owner of the sandbox account.</p>
      <Button variant="primary" onClick={() => setVisible(true)}>
        Connect wallet
      </Button>
    </div>
  );
}

function MissingKey({ onReset }: { onReset(): void }) {
  return (
    <Notice tone="warn">
      This sandbox&apos;s burner agent key is not in this browser (it is stored locally only). <button className="underline" onClick={onReset}>Start a new sandbox</button>.
    </Notice>
  );
}

// ---------------------------------------------------------------- step 2

type GroupStatus = GroupProgress["status"] | "pending";

function SetupPanel(props: {
  owner: PublicKey;
  rec: SandboxRecord | null;
  state: SandboxState | null;
  detecting: boolean;
  detectError: string | null;
  lowSol: boolean;
  onRecord(r: SandboxRecord): void;
  onRedetect(r: SandboxRecord): Promise<void>;
  onReset(): void;
  afterSend(): void;
}) {
  const { owner, rec, state, detecting, detectError, lowSol } = props;
  const { readClient, select } = useRelay();
  const wallet = useWallet();
  const [plan, setPlan] = useState<SetupGroup[] | null>(null);
  const [progress, setProgress] = useState<Record<number, { status: GroupStatus; signature?: string }>>({});
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<{ message: string; signature?: string; logs?: string[] } | null>(null);

  // Show what is still missing whenever on-chain state changes.
  useEffect(() => {
    if (!rec || !state || running) return;
    let cancelled = false;
    planSetup(readClient, rec, state)
      .then((p) => {
        if (cancelled) return;
        setPlan(p);
        setProgress({});
      })
      .catch((e) => !cancelled && setError({ message: errMessage(e) }));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readClient, rec, state]);

  const run = async () => {
    if (!wallet.signTransaction) return setError({ message: "This wallet cannot sign transactions." });
    setRunning(true);
    setError(null);
    setProgress({});
    let r = rec;
    try {
      if (!r) {
        r = await newSandbox(readClient, owner);
        props.onRecord(r);
      }
      const s = await detectSandbox(readClient, r);
      const groups = await planSetup(readClient, r, s);
      setPlan(groups);
      if (groups.length) {
        await sendGroups(
          readClient.connection,
          { publicKey: owner, signTransaction: wallet.signTransaction, signAllTransactions: wallet.signAllTransactions },
          groups,
          (p) => setProgress((prev) => ({ ...prev, [p.group]: { status: p.status, signature: p.signature } })),
        );
      }
      select(r.executionAccount);
    } catch (e) {
      if (e instanceof SandboxTxError) setError({ message: `Transaction ${e.group + 1} failed: ${e.info.name}: ${e.info.message}`, signature: e.signature, logs: e.logs });
      else setError({ message: errMessage(e) });
      console.error("[relay sandbox] setup failed", e);
    } finally {
      setRunning(false);
      props.afterSend();
      if (r) await props.onRedetect(r);
    }
  };

  const complete = !!state && setupComplete(state);
  const revoked = state?.agentStatus === "revoked";

  return (
    <div className="space-y-4">
      {rec && (
        <div className="grid gap-1 text-xs text-muted sm:grid-cols-2">
          <span>
            Execution Account <a className="font-mono text-fg hover:text-accent" href={explorerAddress(rec.executionAccount)} target="_blank" rel="noreferrer">{shortAddr(rec.executionAccount, 6)}</a>
          </span>
          <span>
            Test mint <a className="font-mono text-fg hover:text-accent" href={explorerAddress(rec.mint)} target="_blank" rel="noreferrer">{shortAddr(rec.mint, 6)}</a> (dUSDC)
          </span>
          <span>
            Burner agent <span className="font-mono text-fg">{shortAddr(rec.agent, 6)}</span>
          </span>
          <span>
            Supplier <span className="font-mono text-fg">{shortAddr(rec.supplier, 6)}</span>
          </span>
        </div>
      )}

      {detecting && (
        <div className="flex items-center gap-2 text-sm text-muted">
          <Spinner /> Checking what already exists on Devnet…
        </div>
      )}
      {detectError && <Notice tone="bad">Could not read sandbox state: {detectError}</Notice>}

      {!rec && !running && (
        <div className="space-y-3">
          <p className="text-sm text-muted">One wallet approval signs up to three Devnet transactions that:</p>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
            <li>create a test token <span className="font-mono text-fg">dUSDC</span>, mint 1,000 to you, create your Execution Account and send 0.04 SOL to a burner agent for fees;</li>
            <li>register the dUSDC vault and deposit the 1,000;</li>
            <li>authorize the agent, approve a supplier wallet and the SPL Token program, and set the policy: 50 per tx, 100 per day, owner approval up to 500.</li>
          </ol>
          <p className="text-xs text-faint">Total cost is roughly 0.06 Devnet SOL (rent and fees). The burner agent key is a Devnet-only throwaway stored in this browser&apos;s localStorage.</p>
        </div>
      )}

      {plan && plan.length > 0 && (rec || running) && (
        <ol className="space-y-2">
          {plan.map((g, i) => {
            const p = progress[i];
            return (
              <li key={i} className="rounded-md border border-line bg-bg px-3 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm">
                    Transaction {i + 1}: {g.title}
                  </span>
                  <GroupBadge status={p?.status ?? "pending"} />
                </div>
                <ul className="mt-1.5 space-y-0.5 text-xs text-muted">
                  {g.steps.map((s) => (
                    <li key={s}>· {s}</li>
                  ))}
                </ul>
                {p?.signature && (
                  <a href={explorerTx(p.signature)} target="_blank" rel="noreferrer" className="mt-1 inline-block font-mono text-xs text-accent hover:underline">
                    {p.signature.slice(0, 20)}… ↗
                  </a>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {error && (
        <Notice tone="bad">
          <div>{error.message}</div>
          {error.signature && (
            <a href={explorerTx(error.signature)} target="_blank" rel="noreferrer" className="underline">
              View failed transaction ↗
            </a>
          )}
          {error.logs && (
            <details className="mt-1 text-xs">
              <summary className="cursor-pointer">Program logs</summary>
              <pre className="mt-1 overflow-x-auto whitespace-pre-wrap font-mono text-[11px] text-muted">{error.logs.join("\n")}</pre>
            </details>
          )}
          <div className="mt-1 text-xs text-muted">Nothing is lost: press the button again to resume from what already exists on-chain.</div>
        </Notice>
      )}

      {complete ? (
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone="good">sandbox ready</Badge>
          {revoked && <Badge tone="bad">agent revoked</Badge>}
          <Button size="sm" variant="ghost" onClick={props.onReset}>
            Start a new sandbox
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" disabled={running || detecting || lowSol || !!detectError} onClick={() => void run()}>
            {running ? "Working…" : rec ? "Resume setup" : "Create my sandbox"}
          </Button>
          {rec && !running && (
            <Button variant="ghost" onClick={props.onReset}>
              Discard and start over
            </Button>
          )}
          {lowSol && <span className="text-xs text-warn">Get Devnet SOL first (step 1).</span>}
        </div>
      )}
    </div>
  );
}

function GroupBadge({ status }: { status: GroupStatus }) {
  if (status === "confirmed") return <Badge tone="good">confirmed</Badge>;
  if (status === "failed") return <Badge tone="bad">failed</Badge>;
  if (status === "signing") return <Badge tone="warn">approve in wallet</Badge>;
  if (status === "sending")
    return (
      <span className="flex items-center gap-1.5">
        <Spinner /> <Badge tone="accent">sending</Badge>
      </span>
    );
  return <Badge>to do</Badge>;
}

// ---------------------------------------------------------------- step 3

interface ResultCard {
  id: number;
  title: string;
  actor: "agent" | "owner";
  tone: "good" | "bad" | "warn" | "accent";
  badge: string;
  why: string;
  signature?: string;
  landed?: boolean;
}

const WHY: Record<string, string> = {
  executed: "Within the 50-per-tx and 100-per-day limits, to an approved recipient: the program moved the tokens and wrote a TransactionRecord.",
  ExceedsPerTransactionLimit: "100 is above the agent's 50-per-transaction limit. The Solana program rejected it on-chain, not this website.",
  ExceedsDailyLimit: "The agent's 100-per-day budget for this 24h window is used up. Rejected on-chain by the program.",
  RecipientNotApproved: "That wallet is not on the agent's approved-recipient list, so the program refused to pay it.",
  AgentRevoked: "You revoked this agent. Its key still signs fine, but the program refuses everything it asks for.",
  AccountSuspended: "The Execution Account is suspended, which blocks all agent execution.",
  ExceedsApprovalLimit: "Above the 500 owner-approval limit: the agent cannot even ask.",
  InsufficientVaultBalance: "The vault does not hold enough dUSDC for this payment.",
};

let cardId = 1;

function Playground({ rec, agentKp, state, onChanged }: { rec: SandboxRecord; agentKp: Keypair; state: SandboxState; onChanged(): Promise<void> }) {
  const { readClient, walletClient } = useRelay();
  const ea = useMemo(() => new PublicKey(rec.executionAccount), [rec]);
  const mint = useMemo(() => new PublicKey(rec.mint), [rec]);
  const supplier = useMemo(() => new PublicKey(rec.supplier), [rec]);
  const agentClient = useMemo(() => new RelayClient(readClient.connection, new KeypairWallet(agentKp)), [readClient, agentKp]);

  const [busy, setBusy] = useState<string | null>(null);
  const [cards, setCards] = useState<ResultCard[]>([]);
  const [live, setLive] = useState<{ vault: bigint; spent: bigint; remaining: bigint; supplierBal: bigint | null; requests: PublicKey[] } | null>(null);
  const revoked = state.agentStatus === "revoked";

  const loadLive = useCallback(async () => {
    try {
      const now = BigInt(Math.floor(Date.now() / 1000));
      const [vault, policy, requests, supplierBal] = await Promise.all([
        readClient.fetchVault(ea, mint),
        readClient.fetchPolicy(ea, agentKp.publicKey, mint),
        readClient.listRequests(ea),
        readClient.connection
          .getTokenAccountBalance(getAssociatedTokenAddressSync(mint, supplier))
          .then((b) => BigInt(b.value.amount))
          .catch(() => null),
      ]);
      const st = { windowStart: policy.windowStart, spentInWindow: policy.spentInWindow };
      setLive({
        vault: vault.balance,
        spent: currentWindow(st, now).spentInWindow,
        remaining: remainingAllowance({ maxPerTx: policy.maxPerTx, dailyLimit: policy.dailyLimit }, st, now),
        supplierBal,
        requests: requests.filter((r) => r.expiresAt > now).map((r) => r.address),
      });
    } catch (e) {
      console.error("[relay sandbox] live state", e);
    }
  }, [readClient, ea, mint, supplier, agentKp]);
  useEffect(() => {
    void loadLive();
  }, [loadLive]);

  const push = (c: Omit<ResultCard, "id">) => setCards((cs) => [{ ...c, id: cardId++ }, ...cs]);

  const act = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      const sig = (e as { signature?: string })?.signature;
      const name = (e as { info?: { name: string } })?.info?.name;
      push({ title: label, actor: "owner", tone: "bad", badge: name ?? "error", why: errMessage(e), signature: sig });
      console.error(`[relay sandbox] ${label}`, e);
    } finally {
      setBusy(null);
      await Promise.all([loadLive(), onChanged()]);
    }
  };

  const agentPay = (label: string, amount: string, recipient: PublicKey, skipPreflight: boolean, purpose: string) =>
    act(label, async () => {
      const res = await agentClient.executeTransfer({ executionAccount: ea, mint, recipient, amount: toBaseUnits(amount, SANDBOX_DECIMALS), purpose, skipPreflight });
      if (res.ok) {
        push({
          title: label,
          actor: "agent",
          tone: res.outcome === "blocked_by_breaker" ? "warn" : "good",
          badge: res.outcome,
          why: WHY[res.outcome] ?? "Confirmed on-chain.",
          signature: res.signature,
          landed: true,
        });
      } else {
        const name = res.error?.name ?? "rejected";
        const where = res.landed ? "The transaction landed on Devnet and failed inside the RELAY program; open it to read the error in the logs." : "Rejected during simulation, so it never landed.";
        push({ title: label, actor: "agent", tone: "bad", badge: name, why: `${WHY[name] ?? res.error?.message ?? ""} ${where}`, signature: res.signature, landed: res.landed });
      }
    });

  const request = () =>
    act("Agent asks the owner to approve 80", async () => {
      const res = await agentClient.requestTransfer({ executionAccount: ea, mint, recipient: supplier, amount: toBaseUnits("80", SANDBOX_DECIMALS), purpose: "Sandbox: annual license (needs approval)", ttlSeconds: 3600 });
      if (res.ok)
        push({
          title: "Agent asks the owner to approve 80",
          actor: "agent",
          tone: "accent",
          badge: "request created",
          why: "80 is above the 50-per-tx limit but within the 500 approval limit, so the agent may only ask. Nothing moves until you approve.",
          signature: res.signature,
        });
      else push({ title: "Agent asks the owner to approve 80", actor: "agent", tone: "bad", badge: res.error?.name ?? "rejected", why: WHY[res.error?.name ?? ""] ?? res.error?.message ?? "", signature: res.signature });
    });

  const approve = (req: PublicKey) =>
    act("You approve the request", async () => {
      if (!walletClient) throw new Error("Connect your wallet");
      const res = await walletClient.approveRequest(req);
      push({ title: "You approve the request", actor: "owner", tone: "accent", badge: "approved_by_owner", why: "You signed approve_request: the vault paid the supplier and the record says approved_by_owner.", signature: res.signature });
    });

  const revoke = () =>
    act("You revoke the agent", async () => {
      if (!walletClient) throw new Error("Connect your wallet");
      const res = await walletClient.revokeAgent(ea, agentKp.publicKey);
      push({ title: "You revoke the agent", actor: "owner", tone: "warn", badge: "revoked", why: "Revocation is terminal in v1. The agent's key can no longer move anything from this account.", signature: res.signature });
    });

  const d = (v: bigint | null | undefined) => (v === null || v === undefined ? "—" : fmtAmount(v, SANDBOX_DECIMALS));
  const disabled = !!busy;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Mini label="Vault" value={d(live?.vault)} />
        <Mini label="Spent today" value={`${d(live?.spent)} / 100`} />
        <Mini label="Agent can pay now" value={revoked ? "0 (revoked)" : d(live?.remaining)} />
        <Mini label="Supplier received" value={d(live?.supplierBal ?? 0n)} />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <ActionBtn who="agent" disabled={disabled || revoked} busy={busy} label="Pay supplier 20" hint="within limits" onClick={() => agentPay("Pay supplier 20", "20", supplier, false, "Sandbox: supplier invoice #1042")} />
        <ActionBtn who="agent" disabled={disabled || revoked} busy={busy} label="Pay supplier 100" hint="over the 50 per-tx limit" onClick={() => agentPay("Pay supplier 100", "100", supplier, true, "Sandbox: oversized invoice")} />
        <ActionBtn who="agent" disabled={disabled || revoked} busy={busy} label="Pay an unapproved wallet 5" hint="not on the allowlist" onClick={() => agentPay("Pay an unapproved wallet 5", "5", Keypair.generate().publicKey, true, "Sandbox: unknown wallet")} />
        <ActionBtn who="agent" disabled={disabled || revoked} busy={busy} label="Ask owner to approve 80" hint="escalation request" onClick={() => void request()} />
        {(live?.requests ?? []).map((r) => (
          <ActionBtn key={r.toBase58()} who="owner" disabled={disabled || revoked} busy={busy} label="Approve the 80 request" hint={`request ${shortAddr(r)}`} onClick={() => void approve(r)} primary />
        ))}
        {!revoked ? (
          <ActionBtn who="owner" disabled={disabled} busy={busy} label="Revoke agent" hint="you sign revoke_agent" onClick={() => void revoke()} />
        ) : (
          <ActionBtn who="agent" disabled={disabled} busy={busy} label="Try paying again (1)" hint="after revocation" onClick={() => agentPay("Revoked agent tries to pay 1", "1", supplier, true, "Sandbox: after revocation")} />
        )}
      </div>
      <p className="text-xs text-faint">
        Agent buttons are signed instantly by the burner key in this browser. Owner buttons open your wallet. Rejected agent payments are sent with <span className="font-mono">skipPreflight</span>{" "}
        so they land on-chain and fail inside the program, where anyone can verify them.
      </p>

      {busy && (
        <div className="flex items-center gap-2 text-sm text-muted">
          <Spinner /> {busy}…
        </div>
      )}

      <div className="space-y-2">
        {cards.map((c) => (
          <div key={c.id} className="rounded-md border border-line bg-bg px-3 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-sm">
                <Badge tone={c.actor === "agent" ? "neutral" : "accent"}>{c.actor}</Badge>
                {c.title}
              </span>
              <Badge tone={c.tone}>{c.badge}</Badge>
            </div>
            <p className="mt-1.5 text-sm text-muted">{c.why}</p>
            {c.signature && (
              <a href={explorerTx(c.signature)} target="_blank" rel="noreferrer" className="mt-1 inline-block font-mono text-xs text-accent hover:underline">
                {c.signature.slice(0, 20)}… on Explorer ↗
              </a>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-line bg-bg px-3 py-2">
      <div className="text-[10.5px] uppercase tracking-wide text-faint">{label}</div>
      <div className="mt-0.5 font-mono text-sm tabular-nums">{value}</div>
    </div>
  );
}

function ActionBtn({ who, label, hint, onClick, disabled, busy, primary }: { who: "agent" | "owner"; label: string; hint: string; onClick(): void; disabled?: boolean; busy: string | null; primary?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cx(
        "flex items-center justify-between gap-3 rounded-md border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        primary ? "border-accent/50 bg-accent/10 hover:bg-accent/15" : "border-line2 bg-panel2 hover:bg-line",
      )}
      aria-busy={busy === label}
    >
      <span>
        <span className="block text-sm">{label}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <span className={cx("font-mono text-[10.5px] uppercase tracking-wide", who === "owner" ? "text-accent" : "text-faint")}>{who === "owner" ? "you sign" : "agent"}</span>
    </button>
  );
}

// ---------------------------------------------------------------- step 4

function FinalLinks({ rec }: { rec: SandboxRecord }) {
  const { select } = useRelay();
  const router = useRouter();
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="primary"
        onClick={() => {
          select(rec.executionAccount);
          router.push("/overview/");
        }}
      >
        Open this account in Studio
      </Button>
      <Button
        onClick={() => {
          select(rec.executionAccount);
          router.push("/transactions/");
        }}
      >
        See its on-chain records
      </Button>
      <a href={explorerAddress(rec.executionAccount)} target="_blank" rel="noreferrer" className="inline-flex h-8.5 items-center rounded-md border border-line2 px-3 text-[13px] text-muted hover:text-fg">
        Execution Account on Explorer ↗
      </a>
    </div>
  );
}
