import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Plus, Search } from "lucide-react";
import clsx from "clsx";
import { api, tokenStore } from "../lib/api";
import { formatDate } from "../lib/format";
import { exact } from "../lib/exact";
import { TableSkeleton } from "./skeleton";
import { InvoiceForm, type Settings } from "./invoice-form";
import { InvoiceView } from "./invoice-view";

type Row = { id: string; number: string | null; status: string; payState: string; invoiceDate: string; partyName: string; total: number; tds: number; net: number; paid: number; pending: number };
type Result = { items: Row[]; summary: { count: number; billed: number; tds: number; net: number; paid: number; pending: number } };

const TONE: Record<string, string> = { Paid: "bg-emerald-50 text-emerald-700", "Part paid": "bg-amber-50 text-amber-700", Pending: "bg-red-50 text-red-700", Draft: "bg-slate-100 text-slate-600", Cancelled: "bg-slate-100 text-slate-500 line-through" };

/** The invoices we raise, or the bills we receive, with what is paid and pending. Used on the Invoices page and inside Commissions. */
export function InvoiceTab({ direction, openId }: { direction: "RAISED" | "RECEIVED"; openId?: string | null }) {
  const [search, setSearch] = useState("");
  const [month, setMonth] = useState("");
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<string | null>(openId ?? null);
  const tab = direction;
  const settings = useQuery({ queryKey: ["invoice-settings"], queryFn: () => api<Settings>("/invoices/settings"), refetchOnWindowFocus: false });
  const list = useQuery({ queryKey: ["invoices", tab, search, month], queryFn: () => api<Result>(`/invoices?direction=${tab}&search=${encodeURIComponent(search)}&month=${month}`) });
  const raised = tab === "RAISED";
  const [exporting, setExporting] = useState(false);
  const exportMis = async () => {
    setExporting(true);
    try {
      const token = tokenStore.get();
      const res = await fetch(`/crm/api/invoices/mis?direction=${tab}&search=${encodeURIComponent(search)}&month=${month}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url; a.download = `Disb MIS - ${month || "all"}.xlsx`; a.click();
      URL.revokeObjectURL(url);
    } finally { setExporting(false); }
  };
  const s = list.data?.summary;
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button className="btn-primary" onClick={() => setCreating(true)} disabled={!settings.data}><Plus className="h-4 w-4" /> {raised ? "New invoice" : "Record an invoice"}</button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([[raised ? "Billed" : "Invoiced to us", s?.billed], ["TDS", s?.tds], [raised ? "Received" : "Paid out", s?.paid], [raised ? "Still to receive" : "Still to pay", s?.pending]] as [string, number | undefined][]).map(([label, v]) => (
          <div key={label} className="card p-4"><p className="text-[11px] font-bold tracking-wide text-muted uppercase">{label}</p><p className="mt-1 text-xl font-extrabold text-navy">{v === undefined ? "—" : exact(v)}</p></div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted/60" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, number or GSTIN" className="field w-64 pl-9" />
        </div>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="field w-44" aria-label="Month" />
        {month && <button className="btn-ghost" onClick={() => setMonth("")}>All months</button>}
        <button className="btn-ghost" disabled={exporting} onClick={exportMis}><Download className="h-4 w-4" /> {exporting ? "Preparing…" : "Download MIS (Excel)"}</button>
      </div>
      <div className="card overflow-x-auto">
        {list.isPending ? <TableSkeleton /> : list.isError ? <p className="py-12 text-center text-sm text-red-600">{(list.error as Error).message}</p> : !list.data.items.length ? <p className="py-12 text-center text-sm text-muted">{raised ? "No invoices yet. Press New invoice." : "No invoices received yet."}</p> : (
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-line bg-bg-light/60 text-[11px] tracking-wide text-muted uppercase">
              <tr>{["Number", "Date", raised ? "Billed to" : "Invoice from", "Total", "TDS", raised ? "To receive" : "To pay", "Paid", "Pending", "Status"].map((h) => <th key={h} className="px-3 py-2.5 font-bold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {list.data.items.map((r) => (
                <tr key={r.id} className="cursor-pointer border-b border-line hover:bg-bg-light/50" onClick={() => setOpen(r.id)}>
                  <td className="px-3 py-2.5 font-semibold text-navy">{r.number ?? "Draft"}</td>
                  <td className="px-3 py-2.5">{formatDate(r.invoiceDate)}</td>
                  <td className="px-3 py-2.5">{r.partyName}</td>
                  <td className="px-3 py-2.5">{exact(r.total)}</td>
                  <td className="px-3 py-2.5">{r.tds ? exact(r.tds) : "—"}</td>
                  <td className="px-3 py-2.5">{exact(r.net)}</td>
                  <td className="px-3 py-2.5">{exact(r.paid)}</td>
                  <td className="px-3 py-2.5 font-semibold">{exact(r.pending)}</td>
                  <td className="px-3 py-2.5"><span className={clsx("rounded-full px-2.5 py-1 text-[11px] font-bold", TONE[r.payState])}>{r.payState}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {creating && settings.data && <InvoiceForm direction={tab === "RECEIVED" ? "RECEIVED" : "RAISED"} settings={settings.data} onClose={() => setCreating(false)} onSaved={(id) => { setCreating(false); setOpen(id); }} />}
      {open && <InvoiceView id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
