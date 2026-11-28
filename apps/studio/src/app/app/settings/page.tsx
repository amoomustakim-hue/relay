"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AccountGate } from "@/components/AccountGate";
import { Button, Field, monoInputCls } from "@/components/ui";
import { AccountData, useRelay } from "@/lib/relay";
import { useSession } from "@/lib/session";
import { useTx } from "@/lib/tx";
import { fmtAmount, parseAmount, parsePubkey } from "@/lib/format";
import { RpcSettings } from "./rpc-settings";

function Section({ title, desc, children, tone = "light" }: { title: string; desc?: string; children: React.ReactNode; tone?: "light" | "navy" | "sun" }) {
  const c = tone === "navy" ? "bg-navy text-white" : tone === "sun" ? "bg-sun" : "bg-panel ring-1 ring-line";
  return (
    <section className={`rounded-[32px] p-6 sm:p-7 ${c}`}>
      <h2 className="font-display text-xl font-bold tracking-tight">{title}</h2>
      {desc && <p className={`mt-1 text-sm ${tone === "navy" ? "text-white/70" : "text-muted"}`}>{desc}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

const plain = (v: bigint, d: number) => fmtAmount(v, d).replace(/,/g, "");

function AccountSettings({ data }: { data: AccountData }) {
  const { role } = useRelay();
  const { run } = useTx();
  const ea = data.account.address;
  const policy = data.policies[0];
  const agent = policy ? data.agents.find((a) => a.address.equals(policy.agentAuthorization)) : undefined;
  const vault = data.vaults[0];
  const d = policy?.decimals ?? vault?.decimals ?? 6;

  const [max, setMax] = useState("");
  const [day, setDay] = useState("");
  const [appr, setAppr] = useState("");
  const [breaker, setBreaker] = useState("");
  const [guardian, setGuardian] = useState("");
  useEffect(() => {
    if (policy) {
      setMax(plain(policy.maxPerTx, d));
      setDay(plain(policy.dailyLimit, d));
      setAppr(policy.approvalLimit === 0n ? "0" : plain(policy.approvalLimit, d));
    }
    if (vault) setBreaker(vault.breakerLimit === 0n ? "0" : plain(vault.breakerLimit, vault.decimals));
    setGuardian(data.account.guardian?.toBase58() ?? "");
  }, [policy, vault, data.account.guardian, d]);

  const m = parseAmount(max, d);
  const dl = parseAmount(day, d);
  const ap = parseAmount(appr || "0", d, { allowZero: true });
  let limErr: string | null = m.error ?? dl.error ?? ap.error ?? null;
  if (!limErr && m.value! > dl.value!) limErr = "Per-payment limit can't exceed the daily budget";
  if (!limErr && ap.value! !== 0n && ap.value! <= m.value!) limErr = "Approval limit must be 0 (off) or above the per-payment limit";
  const br = parseAmount(breaker || "0", vault?.decimals ?? 6, { allowZero: true });
  const g = guardian.trim() ? parsePubkey(guardian) : null;
  const owner = role.isOwner;
  const suspended = data.account.status === "suspended";

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Section title="Spending limits" desc={agent ? `Rules for ${agent.label || "your agent"} in dUSDC test dollars.` : "No agent policy yet."}>
        {policy && agent ? (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <Field label="Per payment">
                <input className={monoInputCls} value={max} onChange={(e) => setMax(e.target.value)} inputMode="decimal" disabled={!owner} />
              </Field>
              <Field label="Per day">
                <input className={monoInputCls} value={day} onChange={(e) => setDay(e.target.value)} inputMode="decimal" disabled={!owner} />
              </Field>
              <Field label="Ask me up to">
                <input className={monoInputCls} value={appr} onChange={(e) => setAppr(e.target.value)} inputMode="decimal" disabled={!owner} />
              </Field>
            </div>
            {limErr && <p className="text-xs text-bad">{limErr}</p>}
            <Button
              variant="primary"
              disabled={!owner || !!limErr}
              onClick={() =>
                run(
                  "Update spending limits",
                  (c) => c.updateSpendingLimit({ executionAccount: ea, agent: agent.agent, mint: policy.mint, maxPerTx: m.value!, dailyLimit: dl.value!, approvalLimit: ap.value! }),
                  { lines: [`Max $${max} per payment`, `Max $${day} per day`, ap.value === 0n ? "Turn off approval requests" : `Agent may ask you for up to $${appr}`] },
                )
              }
            >
              Save limits
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted">Set up your account to configure limits.</p>
        )}
      </Section>

      <Section title="Circuit breaker" desc="A cap on what all agents together may spend in 24 hours. Past it, the account freezes instead of paying." tone="sun">
        {vault ? (
          <div className="space-y-3">
            <p className="text-sm">
              Now: {vault.breakerLimit === 0n ? "off" : `$${fmtAmount(vault.breakerLimit, vault.decimals)} per day`}
            </p>
            <div className="flex gap-2">
              <input className={monoInputCls} value={breaker} onChange={(e) => setBreaker(e.target.value)} inputMode="decimal" disabled={!owner} aria-label="Circuit breaker limit" />
              <Button
                variant="primary"
                disabled={!owner || !!br.error}
                onClick={() =>
                  run("Set circuit breaker", (c) => c.configureCircuitBreaker(ea, vault.mint, br.value!), {
                    lines: [br.value === 0n ? "Turn the circuit breaker off" : `Freeze the account if agents together spend over $${breaker} in 24h`, "Also resets the current 24h window"],
                  })
                }
              >
                Save
              </Button>
            </div>
            <p className="text-xs text-fg/70">0 turns it off.</p>
          </div>
        ) : (
          <p className="text-sm">No vault yet.</p>
        )}
      </Section>

      <Section title={suspended ? "Account is frozen" : "Freeze account"} desc="Freezing blocks every agent payment immediately. Only the owner can unfreeze." tone="navy">
        {suspended ? (
          <button
            disabled={!owner}
            onClick={() => run("Unfreeze account", (c) => c.reactivate(ea), { lines: ["Agents can pay again within their rules", "If the circuit breaker tripped, raise or reset it first"] })}
            className="h-11 rounded-full bg-sun px-5 text-sm font-semibold text-navy disabled:opacity-40"
          >
            Unfreeze
          </button>
        ) : (
          <button
            disabled={!(role.isOwner || role.isGuardian)}
            onClick={() => run("Freeze account", (c) => c.suspend(ea), { lines: ["Block every agent payment right now", "Only the owner can unfreeze"] })}
            className="h-11 rounded-full bg-coral px-5 text-sm font-semibold text-navy disabled:opacity-40"
          >
            Freeze now
          </button>
        )}
      </Section>

      <Section title="Guardian" desc="An emergency key that can freeze the account, revoke agents and deny requests, but never move funds.">
        <div className="flex gap-2">
          <input className={monoInputCls} value={guardian} onChange={(e) => setGuardian(e.target.value)} placeholder="Wallet address or empty" spellCheck={false} disabled={!owner} aria-label="Guardian address" />
          <Button
            variant="primary"
            disabled={!owner || (!!guardian.trim() && !g)}
            onClick={() => run(g ? "Set guardian" : "Remove guardian", (c) => c.setGuardian(ea, g), { lines: [g ? `Make ${guardian.trim().slice(0, 8)}… the guardian` : "Remove the guardian"] })}
          >
            Save
          </Button>
        </div>
      </Section>
    </div>
  );
}

export default function SettingsPage() {
  const router = useRouter();
  const { session, signOut } = useSession();
  return (
    <>
      <h1 className="mb-6 font-display text-[clamp(2rem,5vw,3rem)] font-bold leading-none tracking-[-0.04em]">Settings</h1>
      <div className="space-y-5">
        <AccountGate>{(d) => <AccountSettings data={d} />}</AccountGate>
        <Section title="Session" desc={session?.kind === "demo" ? "You're using a demo account. Its Devnet-only owner key lives in this browser." : "Signed in with your wallet. Sessions last one hour."}>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                signOut();
                router.replace("/signin/");
              }}
            >
              Sign out
            </Button>
            {session?.kind === "demo" && (
              <Button
                variant="danger"
                onClick={() => {
                  if (!window.confirm("Forget the demo wallet? Its key is deleted from this browser and the demo account can't be used again.")) return;
                  signOut({ forgetDemoWallet: true });
                  router.replace("/signin/");
                }}
              >
                Sign out & forget demo wallet
              </Button>
            )}
          </div>
        </Section>
        <RpcSettings />
      </div>
    </>
  );
}
