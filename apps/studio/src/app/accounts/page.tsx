"use client";

import { useCallback, useEffect, useState } from "react";
import { getAssociatedTokenAddressSync, getMint } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import { currentWindow, ExecutionAccountInfo, findExecutionAccount, VaultInfo, WINDOW_SECONDS } from "@relay-protocol/sdk";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { AccountGate, DataFootnote } from "@/components/AccountGate";
import { ActionModal } from "@/components/ActionModal";
import { Addr, Badge, Button, Card, Empty, Field, inputCls, KV, monoInputCls, Notice, PageHeader, Spinner } from "@/components/ui";
import { useRelay } from "@/lib/relay";
import { useTx } from "@/lib/tx";
import { errMessage, fmtAmount, fmtRelative, fmtTime, nowSec, parseAmount, parsePubkey } from "@/lib/format";

type VaultAction = { kind: "deposit" | "withdraw" | "breaker"; vault: VaultInfo } | null;

export default function AccountsPage() {
  return (
    <>
      <PageHeader title="Execution Accounts" subtitle="Owner-controlled vault accounts. Agents act only within the permissions stored on them." />
      <div className="space-y-8">
        <MyAccounts />
        <div>
          <h2 className="mb-3 text-[13px] font-medium uppercase tracking-wide text-faint">Selected account</h2>
          <AccountGate>{() => <AccountDetail />}</AccountGate>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- list + create

function MyAccounts() {
  const { readClient, walletKey, select, selected } = useRelay();
  const { setVisible } = useWalletModal();
  const [accounts, setAccounts] = useState<ExecutionAccountInfo[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    if (!walletKey) return setAccounts(null);
    setErr(null);
    try {
      const list = await readClient.listExecutionAccounts(walletKey);
      setAccounts(list.sort((a, b) => Number(a.createdAt - b.createdAt)));
    } catch (e) {
      setErr(errMessage(e));
    }
  }, [readClient, walletKey]);
  useEffect(() => {
    void load();
  }, [load]);

  if (!walletKey)
    return (
      <Card title="Your accounts">
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted">Connect a Devnet wallet to list and create the Execution Accounts you own. You can still inspect any account read-only.</p>
          <Button variant="primary" onClick={() => setVisible(true)}>
            Connect wallet
          </Button>
        </div>
      </Card>
    );

  return (
    <Card
      title="Your accounts"
      pad={false}
      actions={
        <Button size="sm" variant="primary" onClick={() => setCreating(true)}>
          Create account
        </Button>
      }
    >
      {err ? (
        <div className="p-4">
          <Notice tone="bad">{err}</Notice>
        </div>
      ) : accounts === null ? (
        <div className="flex items-center gap-2 p-4 text-sm text-muted">
          <Spinner /> Querying accounts owned by your wallet…
        </div>
      ) : accounts.length === 0 ? (
        <div className="p-4">
          <Empty title="You don't own any Execution Accounts on Devnet">Create one to register a vault and authorize agents.</Empty>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-faint">
                <th className="px-4 py-2 font-medium">Address</th>
                <th className="px-4 py-2 font-medium">ID</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium">Agents</th>
                <th className="px-4 py-2 font-medium">Created</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {accounts.map((a) => {
                const addr = a.address.toBase58();
                const isSel = addr === selected;
                return (
                  <tr key={addr} className={isSel ? "bg-panel2" : undefined}>
                    <td className="px-4 py-2.5">
                      <Addr value={a.address} short />
                    </td>
                    <td className="px-4 py-2.5 font-mono">{a.accountId.toString()}</td>
                    <td className="px-4 py-2.5">{a.status === "active" ? <Badge tone="good">active</Badge> : <Badge tone="bad">suspended</Badge>}</td>
                    <td className="px-4 py-2.5 font-mono">{a.agentCount}</td>
                    <td className="px-4 py-2.5 text-muted">{fmtRelative(a.createdAt)}</td>
                    <td className="px-4 py-2.5 text-right">
                      {isSel ? <Badge tone="accent">selected</Badge> : <Button size="sm" onClick={() => select(addr)}>Select</Button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <CreateAccountModal open={creating} onClose={() => setCreating(false)} onCreated={(a) => { select(a); void load(); }} />
    </Card>
  );
}

function CreateAccountModal({ open, onClose, onCreated }: { open: boolean; onClose(): void; onCreated(address: string): void }) {
  const { readClient, walletKey } = useRelay();
  const { run } = useTx();
  const [accountId, setAccountId] = useState("");
  const [guardian, setGuardian] = useState("");

  // Suggest the first account id whose PDA is unused for this creator.
  useEffect(() => {
    if (!open || !walletKey) return;
    let cancelled = false;
    (async () => {
      for (let start = 0; start < 64; start += 16) {
        const ids = Array.from({ length: 16 }, (_, i) => start + i);
        const infos = await readClient.connection.getMultipleAccountsInfo(ids.map((i) => findExecutionAccount(walletKey, BigInt(i), readClient.programId)));
        const free = infos.findIndex((x) => x === null);
        if (free !== -1) {
          if (!cancelled) setAccountId(String(ids[free]));
          return;
        }
      }
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open, walletKey, readClient]);

  const idOk = /^\d+$/.test(accountId.trim());
  const g = guardian.trim() ? parsePubkey(guardian) : null;
  const gErr = guardian.trim() && !g ? "Invalid address" : null;
  const pda = walletKey && idOk ? findExecutionAccount(walletKey, BigInt(accountId.trim()), readClient.programId) : null;

  return (
    <ActionModal
      open={open}
      onClose={onClose}
      title="Create Execution Account"
      submitLabel="Create"
      canSubmit={idOk && !gErr}
      onSubmit={async () => {
        let created: string | null = null;
        const ok = await run("Create Execution Account", async (c) => {
          const res = await c.createExecutionAccount({ accountId: accountId.trim(), guardian: g });
          created = res.executionAccount.toBase58();
          return res;
        });
        if (ok && created) onCreated(created);
        return ok;
      }}
    >
      <Field label="Account ID" hint="PDA seed. One creator can own many accounts; the first unused id is suggested." error={accountId && !idOk ? "Must be a non-negative integer" : null}>
        <input className={monoInputCls} value={accountId} onChange={(e) => setAccountId(e.target.value)} inputMode="numeric" />
      </Field>
      <Field label="Guardian (optional)" hint="Emergency key that may suspend the account, revoke agents and deny requests. It cannot move funds." error={gErr}>
        <input className={monoInputCls} value={guardian} onChange={(e) => setGuardian(e.target.value)} placeholder="Pubkey or empty" spellCheck={false} />
      </Field>
      {pda && (
        <div className="text-xs text-muted">
          Address: <span className="font-mono text-fg">{pda.toBase58()}</span>
        </div>
      )}
    </ActionModal>
  );
}

// ---------------------------------------------------------------- detail

function AccountDetail() {
  const { data, role, walletKey } = useRelay();
  const { run } = useTx();
  const [modal, setModal] = useState<"guardian" | "register" | "suspend" | "reactivate" | null>(null);
  const [vaultAction, setVaultAction] = useState<VaultAction>(null);
  if (!data) return null;
  const a = data.account;
  const ea = a.address;
  const canSuspend = (role.isOwner || role.isGuardian) && a.status === "active";
  const now = nowSec();

  return (
    <div className="space-y-6">
      {!role.connected ? (
        <Notice>Read-only. Connect the owner&apos;s wallet to manage this account.</Notice>
      ) : !role.isOwner && !role.isGuardian ? (
        <Notice tone="warn">Your connected wallet is neither the owner nor the guardian of this account. Showing read-only data.</Notice>
      ) : null}

      <Card
        title="Account"
        actions={
          <>
            {canSuspend && (
              <Button size="sm" variant="danger" onClick={() => setModal("suspend")}>
                Suspend
              </Button>
            )}
            {role.isOwner && a.status === "suspended" && (
              <Button size="sm" variant="primary" onClick={() => setModal("reactivate")}>
                Reactivate
              </Button>
            )}
            {role.isOwner && (
              <Button size="sm" onClick={() => setModal("guardian")}>
                Set guardian
              </Button>
            )}
          </>
        }
      >
        <KV
          rows={[
            ["Address", <Addr key="a" value={ea} />],
            ["Status", a.status === "active" ? <Badge tone="good">active</Badge> : <Badge tone="bad">suspended</Badge>],
            ["Owner", <Addr key="o" value={a.owner} />],
            ["Guardian", a.guardian ? <Addr key="g" value={a.guardian} /> : <span className="text-faint">none</span>],
            ...(a.pendingOwner ? ([["Pending owner", <Addr key="p" value={a.pendingOwner} />]] as [React.ReactNode, React.ReactNode][]) : []),
            ["Creator / ID", <span key="c" className="flex flex-wrap items-center gap-2"><Addr value={a.creator} short /> <span className="font-mono text-muted">#{a.accountId.toString()}</span></span>],
            ["Agents", <span key="n" className="font-mono">{a.agentCount}</span>],
            ["Created", <span key="t" className="font-mono text-xs">{fmtTime(a.createdAt)}</span>],
            ["Updated", <span key="u" className="font-mono text-xs">{fmtTime(a.updatedAt)}</span>],
          ]}
        />
      </Card>

      <Card
        title={`Vaults (${data.vaults.length})`}
        pad={false}
        actions={
          role.isOwner && (
            <Button size="sm" variant="primary" onClick={() => setModal("register")}>
              Register asset
            </Button>
          )
        }
      >
        {data.vaults.length === 0 ? (
          <div className="p-4">
            <Empty title="No vaults registered">Register an SPL Token (classic) mint to create a vault for this account.</Empty>
          </div>
        ) : (
          <div className="divide-y divide-line">
            {data.vaults.map((v) => {
              const w = currentWindow({ windowStart: v.breakerWindowStart, spentInWindow: v.breakerSpent }, now);
              const resets = w.windowStart + BigInt(WINDOW_SECONDS);
              return (
                <div key={v.address.toBase58()} className="p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="font-mono text-2xl tabular-nums">{fmtAmount(v.balance, v.decimals)}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                        {v.enabled ? <Badge tone="good">enabled</Badge> : <Badge tone="bad">disabled</Badge>}
                        <span>{v.decimals} decimals</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {walletKey && (
                        <Button size="sm" onClick={() => setVaultAction({ kind: "deposit", vault: v })}>
                          Deposit
                        </Button>
                      )}
                      {role.isOwner && (
                        <>
                          <Button size="sm" onClick={() => setVaultAction({ kind: "withdraw", vault: v })}>
                            Withdraw
                          </Button>
                          <Button size="sm" onClick={() => setVaultAction({ kind: "breaker", vault: v })}>
                            Circuit breaker
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <KV
                      rows={[
                        ["Mint", <Addr key="m" value={v.mint} />],
                        ["Token account", <Addr key="t" value={v.tokenAccount} />],
                        ["Vault PDA", <Addr key="v" value={v.address} />],
                      ]}
                    />
                    <KV
                      rows={[
                        ["Deposited", <span key="d" className="font-mono">{fmtAmount(v.totalDeposited, v.decimals)}</span>],
                        ["Withdrawn", <span key="w" className="font-mono">{fmtAmount(v.totalWithdrawn, v.decimals)}</span>],
                        ["Executed", <span key="e" className="font-mono">{fmtAmount(v.totalExecuted, v.decimals)}</span>],
                        [
                          "Breaker",
                          v.breakerLimit === 0n ? (
                            <span key="b" className="text-faint">disabled (no account-wide cap)</span>
                          ) : (
                            <span key="b" className="font-mono">
                              {fmtAmount(w.spentInWindow, v.decimals)} / {fmtAmount(v.breakerLimit, v.decimals)}
                              <span className="ml-2 font-sans text-xs text-muted">this window · resets {w.spentInWindow === 0n ? "on next spend" : fmtRelative(resets)}</span>
                            </span>
                          ),
                        ],
                      ]}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
      <DataFootnote data={data} />

      {/* ---- account modals */}
      <ActionModal
        open={modal === "suspend"}
        onClose={() => setModal(null)}
        title="Suspend account"
        submitLabel="Suspend"
        danger
        onSubmit={() => run("Suspend account", (c) => c.suspend(ea))}
      >
        <p className="text-sm text-muted">Suspending blocks all agent execution immediately. Only the owner can reactivate.</p>
      </ActionModal>
      <ActionModal
        open={modal === "reactivate"}
        onClose={() => setModal(null)}
        title="Reactivate account"
        submitLabel="Reactivate"
        onSubmit={() => run("Reactivate account", (c) => c.reactivate(ea))}
      >
        <p className="text-sm text-muted">Agents will be able to execute again within their policies. If a circuit breaker tripped, reset its window or raise its limit first.</p>
      </ActionModal>
      <GuardianModal open={modal === "guardian"} onClose={() => setModal(null)} current={a.guardian} ea={ea} />
      <RegisterAssetModal open={modal === "register"} onClose={() => setModal(null)} ea={ea} />
      {vaultAction?.kind === "deposit" && <DepositModal vault={vaultAction.vault} ea={ea} onClose={() => setVaultAction(null)} />}
      {vaultAction?.kind === "withdraw" && <WithdrawModal vault={vaultAction.vault} ea={ea} onClose={() => setVaultAction(null)} />}
      {vaultAction?.kind === "breaker" && <BreakerModal vault={vaultAction.vault} ea={ea} onClose={() => setVaultAction(null)} />}
    </div>
  );
}

function GuardianModal({ open, onClose, current, ea }: { open: boolean; onClose(): void; current: PublicKey | null; ea: PublicKey }) {
  const { run } = useTx();
  const [v, setV] = useState("");
  useEffect(() => setV(current?.toBase58() ?? ""), [current, open]);
  const pk = v.trim() ? parsePubkey(v) : null;
  const bad = !!v.trim() && !pk;
  return (
    <ActionModal open={open} onClose={onClose} title="Set guardian" submitLabel={v.trim() ? "Set guardian" : "Remove guardian"} canSubmit={!bad} onSubmit={() => run(v.trim() ? "Set guardian" : "Remove guardian", (c) => c.setGuardian(ea, pk))}>
      <Field label="Guardian address" hint="Leave empty to remove the guardian." error={bad ? "Invalid address" : null}>
        <input className={monoInputCls} value={v} onChange={(e) => setV(e.target.value)} spellCheck={false} />
      </Field>
    </ActionModal>
  );
}

function RegisterAssetModal({ open, onClose, ea }: { open: boolean; onClose(): void; ea: PublicKey }) {
  const { run } = useTx();
  const { readClient } = useRelay();
  const [mint, setMint] = useState("");
  const [info, setInfo] = useState<{ decimals?: number; error?: string } | null>(null);
  const pk = parsePubkey(mint);
  useEffect(() => {
    setInfo(null);
    if (!pk) return;
    let cancelled = false;
    getMint(readClient.connection, pk)
      .then((m) => !cancelled && setInfo({ decimals: m.decimals }))
      .catch(() => !cancelled && setInfo({ error: "Not an SPL Token (classic) mint on Devnet" }));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mint, readClient]);
  return (
    <ActionModal open={open} onClose={onClose} title="Register asset" submitLabel="Register" canSubmit={!!pk && info?.decimals !== undefined} onSubmit={() => run("Register asset", (c) => c.registerAsset(ea, pk!))}>
      <Field
        label="Mint address"
        error={mint.trim() && !pk ? "Invalid address" : info?.error}
        hint={info?.decimals !== undefined ? `SPL Token mint · ${info.decimals} decimals` : "Token-2022 mints are rejected by the program in v1."}
      >
        <input className={monoInputCls} value={mint} onChange={(e) => setMint(e.target.value)} spellCheck={false} autoFocus />
      </Field>
    </ActionModal>
  );
}

function DepositModal({ vault, ea, onClose }: { vault: VaultInfo; ea: PublicKey; onClose(): void }) {
  const { run } = useTx();
  const { readClient, walletKey } = useRelay();
  const [amount, setAmount] = useState("");
  const [walletBal, setWalletBal] = useState<bigint | null | undefined>(undefined);
  useEffect(() => {
    if (!walletKey) return;
    readClient.connection
      .getTokenAccountBalance(getAssociatedTokenAddressSync(vault.mint, walletKey))
      .then((b) => setWalletBal(BigInt(b.value.amount)))
      .catch(() => setWalletBal(null));
  }, [readClient, walletKey, vault.mint]);
  const p = amount ? parseAmount(amount, vault.decimals) : {};
  const over = p.value !== undefined && walletBal != null && p.value > walletBal;
  return (
    <ActionModal open onClose={onClose} title="Deposit" submitLabel="Deposit" canSubmit={p.value !== undefined && !over} onSubmit={() => run("Deposit", (c) => c.deposit(ea, vault.mint, p.value!))}>
      <Field
        label="Amount"
        error={amount ? (p.error ?? (over ? "Exceeds your token balance" : null)) : null}
        hint={walletBal === undefined ? "Reading your token balance…" : walletBal === null ? "You have no token account for this mint." : `Your balance: ${fmtAmount(walletBal, vault.decimals)}`}
      >
        <input className={monoInputCls} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0.0" autoFocus />
      </Field>
      <div className="text-xs text-muted">
        From your associated token account for mint <span className="font-mono">{vault.mint.toBase58()}</span>.
      </div>
    </ActionModal>
  );
}

function WithdrawModal({ vault, ea, onClose }: { vault: VaultInfo; ea: PublicKey; onClose(): void }) {
  const { run } = useTx();
  const [amount, setAmount] = useState("");
  const p = amount ? parseAmount(amount, vault.decimals) : {};
  const over = p.value !== undefined && p.value > vault.balance;
  return (
    <ActionModal open onClose={onClose} title="Withdraw" submitLabel="Withdraw" canSubmit={p.value !== undefined && !over} onSubmit={() => run("Withdraw", (c) => c.withdraw(ea, vault.mint, p.value!))}>
      <Field label="Amount" error={amount ? (p.error ?? (over ? "Exceeds vault balance" : null)) : null} hint={`Vault balance: ${fmtAmount(vault.balance, vault.decimals)}`}>
        <div className="flex gap-2">
          <input className={monoInputCls} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0.0" autoFocus />
          <Button onClick={() => setAmount(fmtAmount(vault.balance, vault.decimals).replace(/,/g, ""))}>Max</Button>
        </div>
      </Field>
      <div className="text-xs text-muted">Sent to the owner&apos;s associated token account (created if needed).</div>
    </ActionModal>
  );
}

function BreakerModal({ vault, ea, onClose }: { vault: VaultInfo; ea: PublicKey; onClose(): void }) {
  const { run } = useTx();
  const [limit, setLimit] = useState(vault.breakerLimit === 0n ? "" : fmtAmount(vault.breakerLimit, vault.decimals).replace(/,/g, ""));
  const p = parseAmount(limit || "0", vault.decimals, { allowZero: true });
  return (
    <ActionModal open onClose={onClose} title="Circuit breaker" submitLabel="Save limit" canSubmit={p.value !== undefined} onSubmit={() => run("Configure circuit breaker", (c) => c.configureCircuitBreaker(ea, vault.mint, p.value!))}>
      <p className="text-sm text-muted">
        Caps total autonomous spending by <em>all</em> agents in this mint per 24h window. An execution that would exceed it moves no tokens, suspends the account and is recorded as
        <span className="font-mono"> blocked_by_breaker</span>. Saving also resets the current window.
      </p>
      <Field label="Limit per 24h window" error={limit ? p.error : null} hint="0 or empty disables the breaker.">
        <input className={`${inputCls} font-mono`} value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="decimal" placeholder="0" autoFocus />
      </Field>
    </ActionModal>
  );
}
