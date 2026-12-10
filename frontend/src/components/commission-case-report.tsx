import { Fragment, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import clsx from "clsx";
import { api, qs, tokenStore } from "../lib/api";
import { formatAmount, formatDate } from "../lib/format";
import { COMMISSION_STATUS_LABEL, type CaseReport } from "../lib/types";
import { TableSkeleton } from "./skeleton";
import { STATUS_STYLE } from "./commission-block";

/** One line per case with the whole commission cycle: disbursal, commission, GST, TDS, what came in, who is paid, and what GCS keeps. */
export function CaseReportTab({ filters }: { filters: Record<string, string | undefined> }) {
  const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["commission-report", filters], queryFn: () => api<CaseReport>(`/commissions/report${qs(filters)}`) });
  const download = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/crm/api/commissions/report/export${qs(filters)}`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } });
      if (!res.ok) throw new Error("Could not make the Excel file");
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "Commission-case-report.xlsx";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
  });
  if (q.isError) return <p className="card p-4 text-[13px] font-medium text-red-700">{(q.error as Error).message}</p>;
  if (!q.data) return <div className="card">{q.isPending && <TableSkeleton />}</div>;
  const { rows, totals: t } = q.data;
  const boxes: [string, number, string?][] = [
    ["Commission receivable", t.commissionReceivable],
    ["Commission received", t.commissionReceived, `TDS held by payers ${formatAmount(t.tdsDeductedByPayers)}`],
    ["Pending commission", t.commissionPending],
    ["GST receivable", t.gstReceivable, "not GCS income"],
    ["GST received", t.gstReceived],
    ["Pending GST", t.gstPending],
    ["Payable to agents / Sub-DSAs", t.agentsPayable, `TDS to deposit ${formatAmount(t.agentTdsHeld)}`],
    ["Paid to agents", t.agentsPaid],
    ["Pending to agents (after TDS)", t.agentsPending],
    ["Net commission income kept by GCS", t.netIncome, "commission less agents; no GST, no TDS"],
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {boxes.map(([label, value, note], i) => (
          <div key={label} className={clsx("rounded-lg border p-3", i === boxes.length - 1 ? "border-navy bg-navy text-white" : "border-line bg-white")}>
            <p className={clsx("text-[11px] font-bold tracking-wide uppercase", i === boxes.length - 1 ? "text-white/70" : "text-muted")}>{label}</p>
            <p className="mt-1 text-[17px] font-bold tabular-nums">{formatAmount(value)}</p>
            {note && <p className={clsx("text-[11px]", i === boxes.length - 1 ? "text-white/70" : "text-muted")}>{note}</p>}
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between">
        <p className="text-[12px] text-muted">{rows.length} case{rows.length === 1 ? "" : "s"}. Click a row for the agent payments and the GST steps. Rates, GST and TDS are edited on the Ledger tab.</p>
        <button type="button" className="btn-primary" disabled={download.isPending || rows.length === 0} onClick={() => download.mutate()}>
          <Download className="h-4 w-4" /> Download Excel
        </button>
      </div>
      {download.isError && <p className="text-[13px] font-medium text-red-700">{(download.error as Error).message}</p>}

      <div className="card overflow-x-auto">
        <table className="data-table clickable">
          <thead>
            <tr>
              <th>Application</th>
              <th>Lender / payer</th>
              <th>Sanctioned</th>
              <th>Disbursed</th>
              <th>Bank rate</th>
              <th>GCS rate</th>
              <th>Commission</th>
              <th>GST</th>
              <th>TDS</th>
              <th>Received</th>
              <th>Pending</th>
              <th>GST pending</th>
              <th>Agents pending</th>
              <th>GCS keeps</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={15} className="py-8 text-center text-muted">No commissions recorded for these dates.</td>
              </tr>
            )}
            {rows.map((r) => (
              <Fragment key={r.commissionId}>
                <tr onClick={() => setOpen(open === r.commissionId ? null : r.commissionId)}>
                  <td className="font-semibold text-navy">
                    {r.applicationNo}
                    <span className="block text-[11px] font-normal text-muted">{r.applicant}</span>
                    {r.invoice && <span className="block text-[11px] font-normal text-muted">Invoice {r.invoice.number ?? "draft"} · {r.invoice.payState}</span>}
                  </td>
                  <td>
                    {r.lender}
                    <span className="block text-[11px] text-muted">{r.corporateDsa ? `via ${r.corporateDsa}` : "Direct bank"}</span>
                  </td>
                  <td className="tabular-nums">{r.sanctioned == null ? "—" : formatAmount(r.sanctioned)}</td>
                  <td className="tabular-nums">
                    {formatAmount(r.disbursed)}
                    <span className="block text-[11px] text-muted">{r.disbursementStatus} · {formatDate(r.disbursedAt)}</span>
                  </td>
                  <td className="tabular-nums">{r.bankRate == null ? "—" : `${r.bankRate}%`}</td>
                  <td className="tabular-nums">{r.gcsRate}%</td>
                  <td className="tabular-nums">{formatAmount(r.gcsAmount)}</td>
                  <td className="tabular-nums">{formatAmount(r.gst)}</td>
                  <td className="tabular-nums">{formatAmount(r.tdsDeducted || r.tdsExpected)}</td>
                  <td className="tabular-nums">{formatAmount(r.commissionReceived)}</td>
                  <td className="tabular-nums">{formatAmount(r.commissionPending)}</td>
                  <td className="tabular-nums">{formatAmount(r.gstPending)}</td>
                  <td className="tabular-nums">{formatAmount(r.agentPending)}</td>
                  <td className="font-semibold tabular-nums">{formatAmount(r.retained)}</td>
                  <td>
                    <span className={clsx("rounded-full px-2 py-0.5 text-[10px] font-bold", STATUS_STYLE[r.status])}>{COMMISSION_STATUS_LABEL[r.status]}</span>
                  </td>
                </tr>
                {open === r.commissionId && (
                  <tr>
                    <td colSpan={15} className="bg-bg-light text-[12px] text-muted">
                      <p>
                        Taxable value {formatAmount(r.taxable)} · TDS {r.tdsRate}% {formatAmount(r.tdsExpected)} · net commission {formatAmount(r.netCommission)} · invoice total with GST {formatAmount(r.invoiceTotal)}
                      </p>
                      <p>
                        Cash received {formatAmount(r.cashReceived)}
                        {r.commissionReceivedAt && ` on ${formatDate(r.commissionReceivedAt)}`} · GST {r.gstRate}%: paid on portal {r.gstPortalPaidAt ? formatDate(r.gstPortalPaidAt) : "—"}, B2B invoice {r.b2bInvoiceAt ? formatDate(r.b2bInvoiceAt) : "—"}, received {formatAmount(r.gstReceived)}
                        {r.gstReceivedAt && ` on ${formatDate(r.gstReceivedAt)}`}
                      </p>
                      {r.agents.length === 0 ? (
                        <p>No agent, freelancer or Sub-DSA on this case.</p>
                      ) : (
                        <ul className="mt-1 space-y-0.5">
                          {r.agents.map((a, i) => (
                            <li key={i}>
                              <span className="font-semibold text-navy">{a.name}</span>
                              {a.role && ` (${a.role})`} · {a.rate}% = {formatAmount(a.amount)} · TDS {formatAmount(a.tds)} · net {formatAmount(a.net)} · paid {formatAmount(a.paid)} · pending {formatAmount(a.pending)} · {a.status === "PAID" ? "Fully paid" : a.status === "PARTIAL" ? "Partially paid" : "Pending"}
                              {a.paidAt && ` on ${formatDate(a.paidAt)}`}
                              {a.remarks && ` · ${a.remarks}`}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
