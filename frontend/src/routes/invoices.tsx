import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { PageHeader } from "../components/app-shell";
import { type Settings } from "../components/invoice-form";
import { InvoiceTab } from "../components/invoice-tab";

type Tab = "RAISED" | "RECEIVED" | "SETTINGS";

/** Invoices GCS raises (to lenders and others) and bills received (from partners, freelancers and suppliers), with what is paid and pending. */
export function InvoicesPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>("RAISED");
  const settings = useQuery({ queryKey: ["invoice-settings"], queryFn: () => api<Settings>("/invoices/settings"), refetchOnWindowFocus: false });
  return (
    <>
      <PageHeader title="Invoices" subtitle="Invoices we raise, invoices we receive, and what is paid and pending" />
      <div className="space-y-3 px-4 py-4 lg:px-6">
        <div role="tablist" className="inline-flex rounded-lg border border-line bg-white p-1">
          {([["RAISED", "Invoices we raise"], ["RECEIVED", "Invoices we receive"], ...(user?.role === "ADMIN" ? [["SETTINGS", "Invoice settings"]] : [])] as [Tab, string][]).map(([v, label]) => (
            <button key={v} role="tab" aria-selected={tab === v} onClick={() => setTab(v)} className={clsx("rounded-md px-3 py-1.5 text-[13px] font-semibold transition", tab === v ? "bg-navy text-white" : "text-muted hover:text-navy")}>{label}</button>
          ))}
        </div>
        {tab === "SETTINGS" ? (
          settings.data ? <SettingsForm initial={settings.data} /> : <p className="text-sm text-muted">Loading…</p>
        ) : (
          <InvoiceTab key={tab} direction={tab} />
        )}
      </div>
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
