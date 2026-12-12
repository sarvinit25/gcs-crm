import { DETAILS } from "../lib/invoice-details";
import { Fragment, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { todayIST } from "../lib/date";
import { exact } from "../lib/exact";
import { lineAmount, sameState, totals } from "../lib/invoice-calc";
import { Modal } from "./modal";

export type Settings = { companyName: string; gstin: string; pan: string; stateCode: string; address: string; email: string; phone: string; sacCode: string; gstRate: number; cgstRate: number; sgstRate: number; tdsRate: number; prefix: string; nextNumber: number; bankDetails: string; footer: string };
type Party = { partyName: string; partyGstin: string | null; partyPan: string | null; partyStateCode: string | null; partyAddress: string | null; lenderId: string | null; partnerId: string | null };
type FormLine = { commissionId?: string | null; splitId?: string | null; billNo: string; description: string; loanAmount: string; ratePercent: string; amount: string; details: Record<string, string> };
export type InvoiceFull = {
  id: string; direction: string; number: string | null; invoiceDate: string; dueDate: string | null; partyName: string; partyGstin: string | null; partyPan: string | null; partyStateCode: string | null; partyAddress: string | null;
  sacCode: string | null; reverseCharge: boolean; gstRate: number; tdsRate: number; notes: string | null;
  lines: { commissionId?: string | null; splitId?: string | null; billNo?: string | null; details?: Record<string, string> | null; description: string; loanAmount: number | null; ratePercent: number | null; amount: number }[];
};

const blank = (): FormLine => ({ billNo: "", description: "", loanAmount: "", ratePercent: "", amount: "", details: {} });
const n = (v: string) => (v.trim() === "" ? null : Number(v));

/** One form for both directions: an invoice GCS raises (a draft until issued) or a bill someone sent GCS. */
export function InvoiceForm({ direction, existing, settings, onClose, onSaved }: { direction: "RAISED" | "RECEIVED"; existing?: InvoiceFull; settings: Settings; onClose: () => void; onSaved: (id: string) => void }) {
  const queryClient = useQueryClient();
  const received = direction === "RECEIVED";
  const parties = useQuery({ queryKey: ["invoice-parties", direction], queryFn: () => api<Party[]>(`/invoices/parties?direction=${direction}`), refetchOnWindowFocus: false });

  const [party, setParty] = useState({ name: existing?.partyName ?? "", gstin: existing?.partyGstin ?? "", pan: existing?.partyPan ?? "", state: existing?.partyStateCode ?? "", address: existing?.partyAddress ?? "", lenderId: "", partnerId: "" });
  const [number, setNumber] = useState(existing?.number ?? "");
  const [date, setDate] = useState(existing?.invoiceDate?.slice(0, 10) ?? todayIST());
  const [due, setDue] = useState(existing?.dueDate?.slice(0, 10) ?? "");
  const [sac, setSac] = useState(existing?.sacCode ?? settings.sacCode);
  const [reverse, setReverse] = useState(existing?.reverseCharge ?? false);
  const [gst, setGst] = useState(String(existing?.gstRate ?? settings.gstRate));
  const [tds, setTds] = useState(String(existing?.tdsRate ?? settings.tdsRate));
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [lines, setLines] = useState<FormLine[]>(existing?.lines.length ? existing.lines.map((l) => ({ commissionId: l.commissionId, splitId: l.splitId, details: l.details ?? {}, billNo: l.billNo ?? "", description: l.description, loanAmount: l.loanAmount ? String(l.loanAmount) : "", ratePercent: l.ratePercent ? String(l.ratePercent) : "", amount: l.loanAmount && l.ratePercent ? "" : String(l.amount) })) : [blank()]);

  const parsed = lines.map((l) => ({ commissionId: l.commissionId, splitId: l.splitId, details: l.details, billNo: l.billNo.trim(), description: l.description, loanAmount: n(l.loanAmount), ratePercent: n(l.ratePercent), amount: n(l.amount) }));
  const sums = totals({ lines: parsed, sameState: sameState(settings.stateCode || settings.gstin, party.state || party.gstin), gstRate: Number(gst) || 0, tdsRate: Number(tds) || 0, reverseCharge: reverse, cgstShare: settings.cgstRate + settings.sgstRate > 0 ? settings.cgstRate / (settings.cgstRate + settings.sgstRate) : 0.5 });
  const pickParty = (name: string) => {
    const known = parties.data?.find((p) => p.partyName.toLowerCase() === name.trim().toLowerCase());
    setParty((p) => (known ? { name: known.partyName, gstin: known.partyGstin ?? "", pan: known.partyPan ?? "", state: known.partyStateCode ?? "", address: known.partyAddress ?? "", lenderId: known.lenderId ?? "", partnerId: known.partnerId ?? "" } : { ...p, name }));
  };
  const [open, setOpen] = useState<number | null>(null);
  const setDetail = (i: number, key: string, value: string) => setLines((all) => all.map((l, k) => (k === i ? { ...l, details: { ...l.details, [key]: value } } : l)));
  const change = (i: number, patch: Partial<FormLine>) => setLines((all) => all.map((l, k) => (k === i ? { ...l, ...patch } : l)));

  const save = useMutation({
    mutationFn: () => {
      const body = {
        direction, number, invoiceDate: date, dueDate: due || null, partyName: party.name, partyGstin: party.gstin, partyPan: party.pan, partyStateCode: party.state || party.gstin.slice(0, 2), partyAddress: party.address,
        lenderId: party.lenderId || null, partnerId: party.partnerId || null, sacCode: sac, reverseCharge: reverse, gstRate: Number(gst) || 0, tdsRate: Number(tds) || 0, notes,
        lines: parsed.filter((l) => l.description.trim() || l.amount || (l.loanAmount && l.ratePercent)),
      };
      return existing ? api<{ id: string }>(`/invoices/${existing.id}`, { method: "PATCH", body: JSON.stringify(body) }) : api<{ id: string }>("/invoices", { method: "POST", body: JSON.stringify(body) });
    },
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["invoice", r.id] });
      onSaved(r.id);
    },
  });

  return (
    <Modal title={existing ? (received ? "Change this invoice" : "Change this draft") : received ? "Record an invoice received" : "New invoice"} subtitle={received ? "An invoice sent to GCS by a partner, freelancer or supplier. The same number may be used again" : "Saved as a draft. It gets its number when you issue it"} onClose={onClose} maxWidth="max-w-3xl">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-[12px] font-semibold text-muted sm:col-span-2">
            {received ? "Invoice from *" : "Bill to *"}
            <input className="field mt-1 w-full" required list="invoice-parties" value={party.name} onChange={(e) => pickParty(e.target.value)} placeholder={received ? "Partner, freelancer or supplier" : "Lender or company"} />
            <datalist id="invoice-parties">{(parties.data ?? []).map((p) => <option key={p.partyName} value={p.partyName} />)}</datalist>
          </label>
          <label className="text-[12px] font-semibold text-muted">GSTIN
            <input className="field mt-1 w-full" maxLength={15} value={party.gstin} onChange={(e) => setParty({ ...party, gstin: e.target.value.toUpperCase(), state: party.state || e.target.value.slice(0, 2) })} />
          </label>
          <label className="text-[12px] font-semibold text-muted">PAN
            <input className="field mt-1 w-full" maxLength={10} value={party.pan} onChange={(e) => setParty({ ...party, pan: e.target.value.toUpperCase() })} />
          </label>
          <label className="text-[12px] font-semibold text-muted">State code (the first two digits of the GSTIN)
            <input className="field mt-1 w-full" maxLength={2} value={party.state} onChange={(e) => setParty({ ...party, state: e.target.value })} />
          </label>
          <label className="text-[12px] font-semibold text-muted">Address
            <input className="field mt-1 w-full" value={party.address} onChange={(e) => setParty({ ...party, address: e.target.value })} />
          </label>
          {received && (
            <label className="text-[12px] font-semibold text-muted">Number on their invoice *
              <input className="field mt-1 w-full" required value={number} onChange={(e) => setNumber(e.target.value)} />
            </label>
          )}
          <label className="text-[12px] font-semibold text-muted">{received ? "Date on their invoice *" : "Invoice date *"}
            <input className="field mt-1 w-full" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="text-[12px] font-semibold text-muted">Due date
            <input className="field mt-1 w-full" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </label>
          <label className="text-[12px] font-semibold text-muted">SAC code
            <input className="field mt-1 w-full" value={sac} onChange={(e) => setSac(e.target.value)} />
          </label>
        </div>

        <div className="rounded-lg border border-line">
          <table className="w-full text-[13px]">
            <thead className="bg-bg-light/60 text-left text-[11px] tracking-wide text-muted uppercase">
              <tr><th className="px-2 py-2">Bill no.</th><th className="px-2 py-2">Particulars *</th><th className="px-2 py-2">Loan amount</th><th className="px-2 py-2">Rate %</th><th className="px-2 py-2">Amount</th><th /></tr>
            </thead>
            <tbody>
              {lines.map((l, i) => {
                const auto = Boolean(n(l.loanAmount) && n(l.ratePercent));
                return (
                  <Fragment key={i}>
                  <tr className="border-t border-line align-top">
                    <td className="px-2 py-1.5"><input className="field w-28" aria-label="Bill number" value={l.billNo} onChange={(e) => change(i, { billNo: e.target.value })} /></td>
                    <td className="px-2 py-1.5"><input className="field w-full" aria-label="Particulars" placeholder="Customer name and bank" value={l.description} onChange={(e) => change(i, { description: e.target.value })} /></td>
                    <td className="px-2 py-1.5"><input className="field w-32" aria-label="Loan amount" type="number" min={0} step="0.01" value={l.loanAmount} onChange={(e) => change(i, { loanAmount: e.target.value })} /></td>
                    <td className="px-2 py-1.5"><input className="field w-20" aria-label="Rate percent" type="number" min={0} step="0.0001" value={l.ratePercent} onChange={(e) => change(i, { ratePercent: e.target.value })} /></td>
                    <td className="px-2 py-1.5">
                      {auto ? <span className="block px-2 py-2 font-semibold text-navy">{exact(lineAmount(parsed[i]!))}</span> : <input className="field w-32" aria-label="Amount" type="number" min={0} step="0.01" value={l.amount} onChange={(e) => change(i, { amount: e.target.value })} />}
                    </td>
                    <td className="px-1 py-1.5 whitespace-nowrap">
                      <button type="button" className="px-1 text-[12px] font-semibold text-navy underline" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>{open === i ? "Hide" : "More"}</button>
                      {lines.length > 1 && <button type="button" aria-label="Remove line" className="p-2 text-muted hover:text-red-700" onClick={() => { setOpen(null); setLines((all) => all.filter((_, k) => k !== i)); }}><Trash2 className="inline h-4 w-4" /></button>}
                    </td>
                  </tr>
                  {open === i && (
                    <tr className="bg-bg-light/40">
                      <td colSpan={6} className="px-3 py-3">
                        <p className="mb-2 text-[12px] text-muted">All of this goes into the Disb MIS Excel. Tick a field to print it under the particulars on the invoice as well.</p>
                        <div className="grid gap-2 sm:grid-cols-3">
                          {DETAILS.map(([key, label, kind]) => (
                            <label key={key} className={`text-[12px] font-semibold text-muted ${kind === "area" ? "sm:col-span-3" : ""}`}>
                              <span className="flex items-center justify-between gap-2">{label}
                                <span className="flex items-center gap-1 font-normal"><input type="checkbox" aria-label={`Print ${label} on the invoice`} checked={(l.details.show ?? "").split(",").includes(key)} onChange={(e) => { const on = new Set((l.details.show ?? "").split(",").filter(Boolean)); if (e.target.checked) on.add(key); else on.delete(key); setDetail(i, "show", [...on].join(",")); }} /> print</span>
                              </span>
                              {kind === "area"
                                ? <textarea className="field mt-1 w-full" rows={3} maxLength={4000} value={l.details[key] ?? ""} onChange={(e) => setDetail(i, key, e.target.value)} />
                                : <input className="field mt-1 w-full" type={kind} step={kind === "number" ? "0.01" : undefined} maxLength={120} value={l.details[key] ?? ""} onChange={(e) => setDetail(i, key, e.target.value)} />}
                            </label>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          <div className="border-t border-line p-2">
            <button type="button" className="btn-ghost" onClick={() => setLines((all) => [...all, { ...blank(), billNo: all[all.length - 1]?.billNo ?? "" }])}><Plus className="h-4 w-4" /> Add a line</button>
            <span className="ml-2 text-[12px] text-muted">Lines under one bill can have the same bill number or different ones; a new line copies the one above. Give a loan amount and a rate, and the amount is worked out. Otherwise type the amount.</span>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-[12px] font-semibold text-muted">GST %
            <input className="field mt-1 w-full" type="number" min={0} max={100} step="0.01" value={gst} onChange={(e) => setGst(e.target.value)} />
          </label>
          <label className="text-[12px] font-semibold text-muted">TDS % {received ? "(GCS deducts)" : "(they deduct)"}
            <input className="field mt-1 w-full" type="number" min={0} max={100} step="0.01" value={tds} onChange={(e) => setTds(e.target.value)} />
          </label>
          <label className="flex items-end gap-2 pb-2 text-[12px] font-semibold text-muted">
            <input type="checkbox" checked={reverse} onChange={(e) => setReverse(e.target.checked)} /> Reverse charge
          </label>
        </div>

        <label className="block text-[12px] font-semibold text-muted">Notes
          <textarea className="field mt-1 w-full" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>

        <dl className="ml-auto grid max-w-xs grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
          <dt className="text-muted">Before GST</dt><dd className="text-right font-semibold">{exact(sums.subtotal)}</dd>
          {sums.cgst > 0 && (<><dt className="text-muted">CGST {Number(gst) / 2}%</dt><dd className="text-right">{exact(sums.cgst)}</dd><dt className="text-muted">SGST {Number(gst) / 2}%</dt><dd className="text-right">{exact(sums.sgst)}</dd></>)}
          {sums.igst > 0 && (<><dt className="text-muted">IGST {gst}%</dt><dd className="text-right">{exact(sums.igst)}</dd></>)}
          <dt className="text-muted">Invoice total</dt><dd className="text-right font-semibold">{exact(sums.total)}</dd>
          {sums.tds > 0 && (<><dt className="text-muted">Less TDS {tds}%</dt><dd className="text-right">−{exact(sums.tds)}</dd></>)}
          <dt className="font-bold text-navy">{received ? "GCS pays" : "Amount payable"}</dt><dd className="text-right font-bold text-navy">{exact(sums.net)}</dd>
        </dl>

        {save.isError && <p className="rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(save.error as Error).message}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={save.isPending}>{save.isPending ? "Saving…" : existing ? "Save changes" : received ? "Record invoice" : "Save draft"}</button>
        </div>
      </form>
    </Modal>
  );
}
