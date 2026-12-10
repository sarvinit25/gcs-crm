import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import clsx from "clsx";
import { api } from "../lib/api";
import { formatAmount, formatDate } from "../lib/format";
import { todayIST } from "../lib/date";
import { Modal } from "./modal";
import { TableSkeleton } from "./skeleton";

type UnbilledCommission = { commissionId: string; applicationNo: string; applicant: string | null; lender: string | null; payer: string; viaDsa: boolean; product: string | null; disbursed: number; disbursedAt: string; commission: number; gst: number; tds: number; status: string };
type UnbilledSplit = { splitId: string; partnerId: string; payee: string; role: string | null; applicationNo: string; applicant: string | null; amount: number; tds: number; net: number; status: string };
type Unbilled = { commissions: UnbilledCommission[]; splits: UnbilledSplit[] };

const useUnbilled = () => useQuery({ queryKey: ["unbilled"], queryFn: () => api<Unbilled>("/invoices/unbilled") });

function refresh(queryClient: ReturnType<typeof useQueryClient>) {
  for (const key of ["unbilled", "invoices", "commissions", "commission-overview", "commission-report"]) void queryClient.invalidateQueries({ queryKey: [key] });
}

/** Commissions that have no invoice yet. Tick the ones one payer owes and raise the invoice: the lines, rates and tax come from the commissions. */
export function ToInvoiceTab({ onCreated }: { onCreated: (invoiceId: string) => void }) {
  const queryClient = useQueryClient();
  const q = useUnbilled();
  const [ticked, setTicked] = useState<string[]>([]);
  const make = useMutation({
    mutationFn: () => api<{ id: string }>("/invoices/from-commissions", { method: "POST", body: JSON.stringify({ commissionIds: ticked }) }),
    onSuccess: (inv) => {
      setTicked([]);
      refresh(queryClient);
      onCreated(inv.id);
    },
  });
  if (q.isError) return <p className="card p-4 text-[13px] font-medium text-red-700">{(q.error as Error).message}</p>;
  if (!q.data) return <div className="card">{q.isPending && <TableSkeleton />}</div>;
  const rows = q.data.commissions;
  const chosen = rows.filter((r) => ticked.includes(r.commissionId));
  const payer = chosen[0]?.payer;
  const sum = (f: (r: UnbilledCommission) => number) => chosen.reduce((t, r) => t + f(r), 0);
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-muted">Tick commissions owed by one lender or Corporate DSA, then raise one invoice. The payer, loan details, GST and TDS come from the commission, and issuing the invoice marks it claimed.</p>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={!chosen.length || make.isPending} onClick={() => make.mutate()}>
          {make.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Raise invoice{chosen.length ? ` for ${payer} (${chosen.length})` : ""}
        </button>
        {chosen.length > 0 && (
          <span className="text-[13px] text-navy">
            Commission {formatAmount(sum((r) => r.commission))} + GST {formatAmount(sum((r) => r.gst))} − TDS {formatAmount(sum((r) => r.tds))} = <strong>{formatAmount(sum((r) => r.commission + r.gst - r.tds))}</strong> to receive
          </span>
        )}
        {make.isError && <span className="text-[13px] font-medium text-red-700">{(make.error as Error).message}</span>}
      </div>
      <div className="card overflow-x-auto">
        {rows.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted">Every recorded commission has been invoiced.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th className="w-8" />
                <th>Application</th>
                <th>Payer</th>
                <th className="num">Disbursed</th>
                <th className="num">Commission</th>
                <th className="num">GST</th>
                <th className="num">TDS</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const on = ticked.includes(r.commissionId);
                const blocked = Boolean(payer) && r.payer.toLowerCase() !== payer!.toLowerCase();
                return (
                  <tr key={r.commissionId} className={clsx(blocked && "opacity-40")}>
                    <td>
                      <input type="checkbox" aria-label={`Bill ${r.applicationNo}`} checked={on} disabled={blocked} onChange={() => setTicked((t) => (on ? t.filter((x) => x !== r.commissionId) : [...t, r.commissionId]))} />
                    </td>
                    <td className="font-semibold text-navy">
                      {r.applicationNo}
                      <span className="block text-[11px] font-normal text-muted">{[r.applicant, r.product].filter(Boolean).join(" · ")}</span>
                    </td>
                    <td>
                      {r.payer}
                      <span className="block text-[11px] text-muted">{r.viaDsa ? `Corporate DSA · lender ${r.lender ?? "—"}` : "Direct bank"}</span>
                    </td>
                    <td className="num">
                      {formatAmount(r.disbursed)}
                      <span className="block text-[11px] text-muted">{formatDate(r.disbursedAt)}</span>
                    </td>
                    <td className="num font-semibold">{formatAmount(r.commission)}</td>
                    <td className="num">{formatAmount(r.gst)}</td>
                    <td className="num">{formatAmount(r.tds)}</td>
                    <td>{r.status === "PENDING" ? "Due" : r.status === "CLAIMED" ? "Claimed" : r.status === "PARTIAL" ? "Part received" : "Received"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

/** Shares of agents, freelancers and Sub-DSAs with no bill recorded. Tick one person's shares and record the bill they sent. */
export function AgentBillsTab({ onCreated }: { onCreated: (invoiceId: string) => void }) {
  const queryClient = useQueryClient();
  const q = useUnbilled();
  const [ticked, setTicked] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  const make = useMutation({
    mutationFn: (v: { number: string; invoiceDate: string }) => api<{ id: string }>("/invoices/from-splits", { method: "POST", body: JSON.stringify({ splitIds: ticked, ...v }) }),
    onSuccess: (inv) => {
      setTicked([]);
      setAsking(false);
      refresh(queryClient);
      onCreated(inv.id);
    },
  });
  if (q.isError) return <p className="card p-4 text-[13px] font-medium text-red-700">{(q.error as Error).message}</p>;
  if (!q.data) return <div className="card">{q.isPending && <TableSkeleton />}</div>;
  const rows = q.data.splits;
  const chosen = rows.filter((r) => ticked.includes(r.splitId));
  const who = chosen[0]?.partnerId;
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-muted">When an agent, freelancer or Sub-DSA sends their bill, tick their shares and record it. The amounts and TDS come from the commission, and paying the bill pays their share.</p>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={!chosen.length} onClick={() => setAsking(true)}>
          Record bill{chosen.length ? ` from ${chosen[0].payee} (${chosen.length})` : ""}
        </button>
        {chosen.length > 0 && (
          <span className="text-[13px] text-navy">
            Shares {formatAmount(chosen.reduce((t, r) => t + r.amount, 0))} − TDS {formatAmount(chosen.reduce((t, r) => t + r.tds, 0))} = <strong>{formatAmount(chosen.reduce((t, r) => t + r.net, 0))}</strong> to pay
          </span>
        )}
      </div>
      <div className="card overflow-x-auto">
        {rows.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted">No partner shares waiting for a bill.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th className="w-8" />
                <th>Person</th>
                <th>Application</th>
                <th>Role</th>
                <th className="num">Share</th>
                <th className="num">TDS</th>
                <th className="num">Net to pay</th>
                <th>Payout</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const on = ticked.includes(r.splitId);
                const blocked = Boolean(who) && r.partnerId !== who;
                return (
                  <tr key={r.splitId} className={clsx(blocked && "opacity-40")}>
                    <td>
                      <input type="checkbox" aria-label={`Bill for ${r.payee} on ${r.applicationNo}`} checked={on} disabled={blocked} onChange={() => setTicked((t) => (on ? t.filter((x) => x !== r.splitId) : [...t, r.splitId]))} />
                    </td>
                    <td className="font-semibold text-navy">{r.payee}</td>
                    <td>
                      {r.applicationNo}
                      <span className="block text-[11px] text-muted">{r.applicant}</span>
                    </td>
                    <td>{r.role ?? "—"}</td>
                    <td className="num">{formatAmount(r.amount)}</td>
                    <td className="num">{r.tds ? formatAmount(r.tds) : "—"}</td>
                    <td className="num font-semibold">{formatAmount(r.net)}</td>
                    <td>{r.status === "PAID" ? "Paid" : r.status === "PARTIAL" ? "Part paid" : "Pending"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {asking && (
        <Modal title="Record the bill received" subtitle={`From ${chosen[0]?.payee}`} onClose={() => setAsking(false)} maxWidth="max-w-sm">
          <form
            className="space-y-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              make.mutate({ number: String(f.get("number") ?? ""), invoiceDate: String(f.get("date") ?? "") });
            }}
          >
            {make.isError && <p className="rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(make.error as Error).message}</p>}
            <input name="number" required maxLength={60} placeholder="Number on their bill" className="field" />
            <input name="date" type="date" required defaultValue={todayIST()} className="field" aria-label="Bill date" />
            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <button type="button" className="btn-ghost" onClick={() => setAsking(false)}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={make.isPending}>
                {make.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Record bill
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
