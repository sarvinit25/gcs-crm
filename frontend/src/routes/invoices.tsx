import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus, Search } from "lucide-react";
import clsx from "clsx";
import { api, tokenStore } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDate } from "../lib/format";
import { exact } from "../lib/exact";
import { PageHeader } from "../components/app-shell";
import { TableSkeleton } from "../components/skeleton";
import { InvoiceForm, type Settings } from "../components/invoice-form";
import { InvoiceView } from "../components/invoice-view";

type Row = { id: string; number: string | null; status: string; payState: string; invoiceDate: string; partyName: string; total: number; tds: number; net: number; paid: number; pending: number };
type Result = { items: Row[]; summary: { count: number; billed: number; tds: number; net: number; paid: number; pending: number } };
type Tab = "RAISED" | "RECEIVED" | "SETTINGS";

const TONE: Record<string, string> = { Paid: "bg-emerald-50 text-emerald-700", "Part paid": "bg-amber-50 text-amber-700", Pending: "bg-red-50 text-red-700", Draft: "bg-slate-100 text-slate-600", Cancelled: "bg-slate-100 text-slate-500 line-through" };

/** Invoices GCS raises (to lenders and others) and bills received (from partners, freelancers and suppliers), with what is paid and pending. */
export function InvoicesPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>("RAISED");
  const [search, setSearch] = useState("");
  const [month, setMonth] = useState("");
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const settings = useQuery({ queryKey: ["invoice-settings"], queryFn: () => api<Settings>("/invoices/settings"), refetchOnWindowFocus: false });
  const list = useQuery({ queryKey: ["invoices", tab, search, month], enabled: tab !== "SETTINGS", queryFn: () => api<Result>(`/invoices?direction=${tab}&search=${encodeURIComponent(search)}&month=${month}`) });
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
    <>
      <PageHeader title="Invoices" subtitle="Invoices we raise, invoices we receive, and what is paid and pending" actions={tab !== "SETTINGS" ? <button className="btn-primary" onClick={() => setCreating(true)} disabled={!settings.data}><Plus className="h-4 w-4" /> {raised ? "New invoice" : "Record an invoice"}</button> : undefined} />
      <div className="space-y-3 px-4 py-4 lg:px-6">
        <div role="tablist" className="inline-flex rounded-lg border border-line bg-white p-1">
          {([["RAISED", "Invoices we raise"], ["RECEIVED", "Invoices we receive"], ...(user?.role === "ADMIN" ? [["SETTINGS", "Invoice settings"]] : [])] as [Tab, string][]).map(([v, label]) => (
            <button key={v} role="tab" aria-selected={tab === v} onClick={() => setTab(v)} className={clsx("rounded-md px-3 py-1.5 text-[13px] font-semibold transition", tab === v ? "bg-navy text-white" : "text-muted hover:text-navy")}>{label}</button>
          ))}
        </div>

        {tab === "SETTINGS" ? (
          settings.data ? <SettingsForm initial={settings.data} /> : <p className="text-sm text-muted">Loading…</p>
        ) : (
          <>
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
          </>
        )}
      </div>
      {creating && settings.data && <InvoiceForm direction={tab === "RECEIVED" ? "RECEIVED" : "RAISED"} settings={settings.data} onClose={() => setCreating(false)} onSaved={(id) => { setCreating(false); setOpen(id); }} />}
      {open && <InvoiceView id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function SettingsForm({ initial }: { initial: Settings }) {
  const queryClient = useQueryClient();
  const [v, setV] = useState({ ...initial });
  const save = useMutation({
    mutationFn: () => api<Settings>("/invoices/settings", { method: "PUT", body: JSON.stringify(v) }),
    onSuccess: (data) => { queryClient.setQueryData(["invoice-settings"], data); setV(data); },
  });
  const text = (key: keyof Settings, label: string, hint?: string, wide = false) => (
    <label className={clsx("text-[12px] font-semibold text-muted", wide && "sm:col-span-2")}>
      {label}
      <input className="field mt-1 w-full" value={String(v[key])} onChange={(e) => setV({ ...v, [key]: e.target.value })} />
      {hint && <span className="font-normal">{hint}</span>}
    </label>
  );
  const number = (key: keyof Settings, label: string, hint?: string) => (
    <label className="text-[12px] font-semibold text-muted">
      {label}
      <input className="field mt-1 w-full" type="number" min={0} step="any" value={String(v[key])} onChange={(e) => setV({ ...v, [key]: Number(e.target.value) })} />
      {hint && <span className="font-normal">{hint}</span>}
    </label>
  );
  return (
    <form className="card grid max-w-3xl gap-3 p-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <p className="text-[13px] text-muted sm:col-span-2">These go on every invoice. Confirm the tax rates with your accountant.</p>
      {text("companyName", "Company name", undefined, true)}
      {text("gstin", "GSTIN")}
      {text("pan", "PAN")}
      {text("stateCode", "State code", "27 is Maharashtra. Same-state parties get CGST and SGST; others get IGST.")}
      {text("sacCode", "SAC code")}
      {text("address", "Address", undefined, true)}
      {text("phone", "Phone")}
      {text("email", "Email")}
      {number("cgstRate", "CGST %", "Charged with SGST when the party is in the same state.")}
      {number("sgstRate", "SGST %")}
      {number("gstRate", "IGST %", "Charged instead of CGST and SGST when the party is in another state. This is the total GST rate on an invoice.")}
      {number("tdsRate", "TDS rate %", "The usual rate; it can be changed on each invoice.")}
      {text("prefix", "Invoice number starts with", "For example GCS-")}
      {number("nextNumber", "Next invoice number", "The next invoice issued gets this number.")}
      <label className="text-[12px] font-semibold text-muted sm:col-span-2">Bank details shown on invoices
        <textarea className="field mt-1 w-full" rows={3} value={v.bankDetails} onChange={(e) => setV({ ...v, bankDetails: e.target.value })} placeholder="Account name, number, IFSC and branch" />
      </label>
      {text("footer", "Footer line", undefined, true)}
      {save.isError && <p className="rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700 sm:col-span-2">{(save.error as Error).message}</p>}
      <div className="sm:col-span-2"><button className="btn-primary" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save settings"}</button>{save.isSuccess && <span className="ml-3 text-[12px] font-semibold text-emerald-700">Saved</span>}</div>
    </form>
  );
}
