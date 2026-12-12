import { shownDetails } from "../lib/invoice-details";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Printer } from "lucide-react";
import { api, tokenStore } from "../lib/api";
import { formatDate } from "../lib/format";
import { exact } from "../lib/exact";
import { todayIST } from "../lib/date";
import { Modal } from "./modal";
import { ask } from "./confirm";
import { InvoiceForm, type InvoiceFull, type Settings } from "./invoice-form";

type Detail = InvoiceFull & {
  status: string; payState: string; subtotal: number; cgst: number; sgst: number; igst: number; total: number; tds: number; net: number; paid: number; pending: number;
  payments: { id: string; amount: number; paidOn: string; mode: string | null; reference: string | null; note: string | null }[];
  company: Settings; words: string;
};

async function download(id: string) {
  const token = tokenStore.get();
  const res = await fetch(`/crm/api/invoices/${id}/excel`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error("Could not make the Excel file");
  const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "invoice.xlsx";
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** One invoice as it prints, with what can be done to it: issue, record payments, change, cancel, download. */
export function InvoiceView({ id, onClose }: { id: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["invoice", id], queryFn: () => api<Detail>(`/invoices/${id}`), refetchOnWindowFocus: false });
  const [editing, setEditing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState("");
  const inv = q.data;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["invoice", id] });
    void queryClient.invalidateQueries({ queryKey: ["invoices"] });
    // what an invoice bills is updated with it, so the commission screens are refreshed too
    for (const key of ["unbilled", "commissions", "commission-overview", "commission-report"]) void queryClient.invalidateQueries({ queryKey: [key] });
  };
  const run = useMutation({
    mutationFn: (job: () => Promise<unknown>) => job(),
    onSuccess: () => { setError(""); refresh(); },
    onError: (e) => setError((e as Error).message),
  });

  if (!inv) return <Modal title="Invoice" onClose={onClose} maxWidth="max-w-3xl"><p className="text-sm text-muted">{q.isError ? (q.error as Error).message : "Loading…"}</p></Modal>;
  if (editing) return <InvoiceForm direction={inv.direction as "RAISED" | "RECEIVED"} existing={inv} settings={inv.company} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); refresh(); }} />;

  const raised = inv.direction === "RAISED";
  const draft = inv.status === "DRAFT";
  const canEdit = inv.status !== "CANCELLED" && (raised ? draft : inv.payments.length === 0);
  const tone = inv.payState === "Paid" ? "text-emerald-700" : inv.payState === "Cancelled" ? "text-slate-500" : inv.payState === "Draft" ? "text-amber-700" : "text-red-700";

  return (
    <Modal title={raised ? `Invoice ${inv.number ?? "(draft)"}` : `Invoice received ${inv.number}`} subtitle={inv.partyName} onClose={onClose} maxWidth="max-w-3xl">
      <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
        <span className={`rounded-full bg-bg-light px-3 py-1 text-[12px] font-bold ${tone}`}>{inv.payState}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          {raised && draft && <button className="btn-primary" disabled={run.isPending} onClick={() => run.mutate(async () => { if (await ask("Issue this invoice? It gets the next number and can no longer be edited.")) await api(`/invoices/${id}/issue`, { method: "POST" }); })}>Issue invoice</button>}
          {canEdit && <button className="btn-ghost" onClick={() => setEditing(true)}>Change</button>}
          {inv.status === "ISSUED" && inv.pending > 0 && <button className="btn-ghost" onClick={() => setPaying(true)}>{raised ? "Record payment received" : "Record payment made"}</button>}
          <button className="btn-ghost" onClick={() => run.mutate(() => download(id))}><Download className="h-4 w-4" /> Excel</button>
          <button className="btn-ghost" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print / PDF</button>
          {draft && <button className="btn-ghost text-red-700" onClick={() => run.mutate(async () => { if (await ask("Delete this draft?")) { await api(`/invoices/${id}`, { method: "DELETE" }); refresh(); onClose(); } })}>Delete draft</button>}
          {inv.status === "ISSUED" && inv.payments.length === 0 && <button className="btn-ghost text-red-700" onClick={() => run.mutate(async () => { if (await ask("Cancel this invoice? The number stays used.")) await api(`/invoices/${id}/cancel`, { method: "POST", body: JSON.stringify({}) }); })}>Cancel invoice</button>}
        </div>
      </div>
      {error && <p className="mb-3 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700 print:hidden">{error}</p>}

      <div className="print-area rounded-lg border border-line bg-white p-5 text-[13px] text-navy">
        <div className="flex items-start justify-between gap-4 border-b-2 border-gold pb-3">
          <img src={`${import.meta.env.BASE_URL}brand/gcs-logo.png`} alt={inv.company.companyName} className="h-20 w-auto object-contain" />
          <div className="text-right">
            <p className="text-lg font-extrabold">{inv.company.companyName}</p>
            {inv.company.address && <p className="max-w-xs text-[12px] text-muted">{inv.company.address}</p>}
            {(inv.company.phone || inv.company.email) && <p className="text-[12px] text-muted">{[inv.company.phone, inv.company.email].filter(Boolean).join(" | ")}</p>}
            <p className="text-[12px]">GSTIN: <b>{inv.company.gstin}</b> &nbsp; PAN: <b>{inv.company.pan}</b></p>
          </div>
        </div>
        <p className="my-3 bg-navy py-1.5 text-center text-[13px] font-bold tracking-wide text-white">{raised ? (inv.reverseCharge ? "TAX INVOICE (REVERSE CHARGE)" : "TAX INVOICE") : "INVOICE RECEIVED"}</p>
        <div className="grid grid-cols-2 gap-4">
          <div className="rounded-md border border-line p-3">
            <p className="text-[11px] font-bold tracking-wide text-muted uppercase">{raised ? "Bill to" : "Invoice from"}</p>
            <p className="font-bold">{inv.partyName}</p>
            {inv.partyAddress && <p>{inv.partyAddress}</p>}
            {inv.partyGstin && <p>GSTIN: {inv.partyGstin}</p>}
            {inv.partyPan && <p>PAN: {inv.partyPan}</p>}
            {inv.partyStateCode && <p>State code: {inv.partyStateCode}</p>}
          </div>
          <div className="rounded-md border border-line p-3 text-right">
            <p>Invoice no.: <b>{inv.number ?? "(draft)"}</b></p>
            <p>Date: <b>{formatDate(inv.invoiceDate)}</b></p>
            {inv.dueDate && <p>Due: <b>{formatDate(inv.dueDate)}</b></p>}
            {inv.sacCode && <p>SAC: {inv.sacCode}</p>}
            <p>Reverse charge: {inv.reverseCharge ? "Yes" : "No"}</p>
          </div>
        </div>
        <table className="mt-3 w-full border-collapse text-[12px]">
          <thead>
            <tr className="bg-navy text-white"><th className="border border-line px-2 py-1.5 text-left">Sr.</th>{inv.lines.some((l) => l.billNo) && <th className="border border-line px-2 py-1.5 text-left">Bill no.</th>}<th className="border border-line px-2 py-1.5 text-left">Particulars</th><th className="border border-line px-2 py-1.5 text-right">Loan amount</th><th className="border border-line px-2 py-1.5 text-right">Rate %</th><th className="border border-line px-2 py-1.5 text-right">Amount (Rs.)</th></tr>
          </thead>
          <tbody>
            {inv.lines.map((l, i) => (
              <tr key={i}><td className="border border-line px-2 py-1.5">{i + 1}</td>{inv.lines.some((x) => x.billNo) && <td className="border border-line px-2 py-1.5">{l.billNo ?? ""}</td>}<td className="border border-line px-2 py-1.5">{l.description}{shownDetails(l.details).map((t) => <div key={t} className="text-[11px] whitespace-pre-line text-muted">{t}</div>)}</td><td className="border border-line px-2 py-1.5 text-right">{l.loanAmount ? exact(l.loanAmount) : ""}</td><td className="border border-line px-2 py-1.5 text-right">{l.ratePercent ?? ""}</td><td className="border border-line px-2 py-1.5 text-right">{exact(l.amount)}</td></tr>
            ))}
          </tbody>
        </table>
        <dl className="mt-3 ml-auto grid max-w-xs grid-cols-2 gap-x-4 gap-y-1 rounded-md bg-bg-light/70 p-3">
          <dt>Total before GST</dt><dd className="text-right">{exact(inv.subtotal)}</dd>
          {inv.cgst > 0 && (<><dt>CGST {inv.subtotal ? Math.round((inv.cgst / inv.subtotal) * 10000) / 100 : inv.gstRate / 2}%</dt><dd className="text-right">{exact(inv.cgst)}</dd><dt>SGST {inv.subtotal ? Math.round((inv.sgst / inv.subtotal) * 10000) / 100 : inv.gstRate / 2}%</dt><dd className="text-right">{exact(inv.sgst)}</dd></>)}
          {inv.igst > 0 && (<><dt>IGST {inv.gstRate}%</dt><dd className="text-right">{exact(inv.igst)}</dd></>)}
          <dt className="font-bold">Invoice total</dt><dd className="text-right font-bold">{exact(inv.total)}</dd>
          {inv.tds > 0 && (<><dt>Less TDS {inv.tdsRate}%</dt><dd className="text-right">−{exact(inv.tds)}</dd></>)}
          <dt className="font-bold">Amount payable</dt><dd className="text-right font-bold">{exact(inv.net)}</dd>
        </dl>
        <p className="mt-2 text-[12px] italic">{inv.words}</p>
        {raised && inv.company.bankDetails && <div className="mt-3 rounded-md border border-line p-3 text-[12px]"><p className="text-[11px] font-bold tracking-wide text-muted uppercase">Bank details</p><p className="whitespace-pre-line">{inv.company.bankDetails}</p></div>}
        {raised && <div className="mt-8 flex justify-end text-[12px]"><div className="w-56 border-t border-navy pt-1 text-center">For {inv.company.companyName}<br />Authorised signatory</div></div>}
        {inv.notes && <p className="mt-3 text-[12px] whitespace-pre-line">{inv.notes}</p>}
        <p className="mt-4 text-center text-[11px] text-muted">{inv.company.footer}</p>
      </div>

      <div className="mt-4 print:hidden">
        <h3 className="mb-1 text-sm font-bold text-navy">Payments</h3>
        {inv.payments.length === 0 ? <p className="text-[13px] text-muted">None recorded.</p> : (
          <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
            {inv.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span><b>{exact(p.amount)}</b> on {formatDate(p.paidOn)}{p.mode ? ` · ${p.mode}` : ""}{p.reference ? ` · ${p.reference}` : ""}{p.note ? ` · ${p.note}` : ""}</span>
                <button className="text-[12px] text-red-700 underline" onClick={() => run.mutate(async () => { if (await ask("Remove this payment?")) await api(`/invoices/${id}/payments/${p.id}`, { method: "DELETE" }); })}>Remove</button>
              </li>
            ))}
          </ul>
        )}
        {inv.status === "ISSUED" && <p className="mt-2 text-[13px] font-semibold text-navy">Paid {exact(inv.paid)} · Pending {exact(inv.pending)}</p>}
      </div>
      {paying && <PayForm id={id} left={inv.pending} raised={raised} onClose={() => setPaying(false)} onDone={() => { setPaying(false); refresh(); }} />}
    </Modal>
  );
}

function PayForm({ id, left, raised, onClose, onDone }: { id: string; left: number; raised: boolean; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState(String(left));
  const [paidOn, setPaidOn] = useState(todayIST());
  const [mode, setMode] = useState("");
  const [reference, setReference] = useState("");
  const save = useMutation({
    mutationFn: () => api(`/invoices/${id}/payments`, { method: "POST", body: JSON.stringify({ amount: Number(amount), paidOn, mode, reference }) }),
    onSuccess: onDone,
  });
  return (
    <Modal title={raised ? "Payment received" : "Payment made"} subtitle={`Pending ${exact(left)}`} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <label className="block text-[12px] font-semibold text-muted">Amount *
          <input className="field mt-1 w-full" type="number" min={0.01} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="block text-[12px] font-semibold text-muted">Date *
          <input className="field mt-1 w-full" type="date" required value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
        </label>
        <label className="block text-[12px] font-semibold text-muted">How it was paid
          <input className="field mt-1 w-full" placeholder="NEFT, UPI, cheque…" value={mode} onChange={(e) => setMode(e.target.value)} />
        </label>
        <label className="block text-[12px] font-semibold text-muted">UTR or reference
          <input className="field mt-1 w-full" value={reference} onChange={(e) => setReference(e.target.value)} />
        </label>
        {save.isError && <p className="rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(save.error as Error).message}</p>}
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={save.isPending}>Save</button></div>
      </form>
    </Modal>
  );
}
