"use client";

import { Addr, Badge, Card, PageHeader } from "@/components/ui";
import { SPL_TOKEN_PROGRAM } from "@/lib/constants";

interface AdapterEntry {
  id: string;
  name: string;
  program?: string;
  operations: string[];
  status: "active" | "planned";
  notes: string;
}

const ADAPTERS: AdapterEntry[] = [
  {
    id: "spl-token-transfer@1.0.0",
    name: "SPL Token transfer",
    program: SPL_TOKEN_PROGRAM,
    operations: ["transfer"],
    status: "active",
    notes: "Built into RELAY Core. Transfers from the vault token account via CPI to SPL Token (classic) with transfer_checked. Token-2022 mints are rejected in v1.",
  },
  {
    id: "jupiter-swap",
    name: "Jupiter swap",
    operations: ["swap"],
    status: "planned",
    notes: "Planned external adapter. Not implemented; no agent can request a swap today.",
  },
  {
    id: "kamino-lend",
    name: "Kamino lend",
    operations: ["deposit", "withdraw"],
    status: "planned",
    notes: "Planned external adapter. Not implemented.",
  },
];

export default function AdaptersPage() {
  return (
    <>
      <PageHeader
        title="Adapters"
        subtitle="Adapters define which programs RELAY may call on an agent's behalf. An agent can only use an adapter whose target program the owner approved."
      />
      <div className="overflow-x-auto rounded-lg border border-line bg-panel">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-faint">
              <th className="px-4 py-2 font-medium">Adapter</th>
              <th className="px-4 py-2 font-medium">Target program</th>
              <th className="px-4 py-2 font-medium">Operations</th>
              <th className="px-4 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {ADAPTERS.map((a) => (
              <tr key={a.id} className={a.status === "planned" ? "text-muted" : undefined}>
                <td className="px-4 py-3 align-top">
                  <div className={a.status === "planned" ? "text-muted" : "text-fg"}>{a.name}</div>
                  <div className="font-mono text-xs text-faint">{a.id}</div>
                  <p className="mt-1.5 max-w-md text-xs text-muted">{a.notes}</p>
                </td>
                <td className="px-4 py-3 align-top">{a.program ? <Addr value={a.program} short /> : <span className="text-faint">—</span>}</td>
                <td className="px-4 py-3 align-top">
                  <div className="flex flex-wrap gap-1">
                    {a.operations.map((o) => (
                      <Badge key={o} tone={a.status === "active" ? "accent" : "neutral"}>
                        {o}
                      </Badge>
                    ))}
                  </div>
                </td>
                <td className="px-4 py-3 align-top">
                  {a.status === "active" ? <Badge tone="good">built-in · active</Badge> : <Badge>planned · not implemented</Badge>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Card className="mt-6" title="How adapters are enforced">
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted">
          <li>Each AgentAuthorization holds up to 8 approved target programs; the program refuses a CPI target that is not on the list.</li>
          <li>Each operation maps to a bit in the agent&apos;s <span className="font-mono">allowed_ops</span> mask. v1 defines only <span className="font-mono">TRANSFER = 1 &lt;&lt; 0</span>.</li>
          <li>This registry is static: it describes what RELAY Core v1 supports, not data read from chain.</li>
        </ul>
      </Card>
    </>
  );
}
