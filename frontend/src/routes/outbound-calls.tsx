import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ChevronDown, Loader2, PhoneOutgoing, Trash2, Upload } from "lucide-react";
import clsx from "clsx";
import { api, tokenStore } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { PageHeader } from "../components/app-shell";

type Verdict = "READY" | "INVALID" | "DUPLICATE" | "DO_NOT_CALL" | "RECENT";
type Row = { name?: string; phone: string; city?: string; product?: string; amount?: number; digits: string | null; verdict: Verdict; why: string; alreadyALead: boolean };
type Preview = { rows: Row[]; ready: number; invalid: number; duplicate: number; doNotCall: number; recent: number };
type Batch = { id: string; name: string; createdAt: string; total: number; sent: number; note: string | null; waiting: number; connected: number; noAnswer: number; busy: number; failed: number; leads: number };
type Contact = { id: string; phone: string; name: string | null; city: string | null; status: string; attempts: number; lastAttemptAt: string | null; leadId: string | null };

const VERDICT: Record<Verdict, { label: string; tone: string }> = {
  READY: { label: "Ready", tone: "bg-emerald-50 text-emerald-700" },
  INVALID: { label: "Not a mobile", tone: "bg-red-50 text-red-700" },
  DUPLICATE: { label: "Repeated", tone: "bg-slate-100 text-slate-600" },
  DO_NOT_CALL: { label: "Do not call", tone: "bg-red-50 text-red-700" },
  RECENT: { label: "Sent recently", tone: "bg-amber-50 text-amber-700" },
};

const STATUS_TONE: Record<string, string> = { SENT: "bg-sky-50 text-sky-700", CONNECTED: "bg-emerald-50 text-emerald-700", NO_ANSWER: "bg-amber-50 text-amber-700", BUSY: "bg-amber-50 text-amber-700", FAILED: "bg-red-50 text-red-700", REJECTED: "bg-red-50 text-red-700", QUEUED: "bg-slate-100 text-slate-600" };
const STATUS_LABEL: Record<string, string> = { SENT: "Waiting to be called", CONNECTED: "Spoke", NO_ANSWER: "No answer", BUSY: "Busy", FAILED: "Failed", REJECTED: "Not accepted", QUEUED: "Queued" };

async function upload(file: File): Promise<Preview> {
  const body = new FormData();
  body.append("file", file);
  const res = await fetch("/crm/api/outbound-calls/preview", { method: "POST", headers: { Authorization: `Bearer ${tokenStore.get()}` }, body });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((Array.isArray(data?.message) ? data.message.join(", ") : data?.message) ?? "Could not read the file");
  return data as Preview;
}

function BatchRow({ b }: { b: Batch }) {
  const [open, setOpen] = useState(false);
  const contacts = useQuery({ queryKey: ["outbound-contacts", b.id], queryFn: () => api<Contact[]>(`/outbound-calls/batches/${b.id}`), enabled: open, refetchInterval: open ? 15_000 : false });
  const chip = (n: number, label: string, tone: string) => (n ? <span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-bold", tone)}>{n} {label}</span> : null);
  return (
    <div className="border-b border-line/70 last:border-0">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-bg-light/70">
        <ChevronDown className={clsx("h-4 w-4 shrink-0 text-muted transition", open && "rotate-180")} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-navy">{b.name}</p>
          <p className="text-[12px] text-muted">{formatDateTime(b.createdAt)} · {b.sent} of {b.total} sent to the dialler</p>
          {b.note && <p className="text-[12px] text-red-600">{b.note}</p>}
        </div>
        <div className="flex flex-wrap justify-end gap-1.5">
          {chip(b.waiting, "waiting", STATUS_TONE.SENT!)}
          {chip(b.connected, "spoke", STATUS_TONE.CONNECTED!)}
          {chip(b.noAnswer + b.busy, "no answer", STATUS_TONE.NO_ANSWER!)}
          {chip(b.failed, "failed", STATUS_TONE.FAILED!)}
          {chip(b.leads, "leads", "bg-navy/10 text-navy")}
        </div>
      </button>
      {open && (
        <div className="bg-bg-light/50 px-4 pb-3">
          {contacts.isPending ? (
            <p className="py-3 text-[12px] text-muted"><Loader2 className="mr-1 inline h-3.5 w-3.5 animate-spin" />Loading…</p>
          ) : (
            <table className="w-full text-left text-[12px]">
              <tbody>
                {contacts.data?.map((c) => (
                  <tr key={c.id} className="border-t border-line/60">
                    <td className="py-1.5 pr-3 font-semibold text-navy">{c.name ?? "—"}</td>
                    <td className="py-1.5 pr-3 text-muted">{c.phone}</td>
                    <td className="py-1.5 pr-3"><span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-bold", STATUS_TONE[c.status])}>{STATUS_LABEL[c.status] ?? c.status}</span>{c.attempts > 1 && <span className="ml-1 text-muted">({c.attempts} tries)</span>}</td>
                    <td className="py-1.5 text-right">{c.leadId && <a href={`/crm/leads/${c.leadId}`} className="font-semibold text-navy underline">Lead</a>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

export function OutboundCallsPage() {
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [name, setName] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [dncPhone, setDncPhone] = useState("");

  const status = useQuery({ queryKey: ["outbound-status"], queryFn: () => api<{ configured: boolean }>("/outbound-calls/status") });
  const batches = useQuery({ queryKey: ["outbound-batches"], queryFn: () => api<Batch[]>("/outbound-calls/batches"), refetchInterval: 20_000 });
  const dnc = useQuery({ queryKey: ["outbound-dnc"], queryFn: () => api<{ phone: string; reason: string | null; source: string }[]>("/outbound-calls/do-not-call") });

  const read = useMutation({ mutationFn: upload, onSuccess: (p) => { setPreview(p); setConfirmed(false); } });
  const send = useMutation({
    mutationFn: () => api<{ queued: number; sent: number; problem: string | null }>("/outbound-calls/batches", { method: "POST", body: JSON.stringify({ name, confirmed, rows: preview!.rows.map((r) => ({ name: r.name, phone: r.phone, city: r.city, product: r.product, amount: r.amount })) }) }),
    onSuccess: () => {
      setPreview(null);
      setName("");
      setConfirmed(false);
      void queryClient.invalidateQueries({ queryKey: ["outbound-batches"] });
    },
  });
  const addDnc = useMutation({ mutationFn: () => api("/outbound-calls/do-not-call", { method: "POST", body: JSON.stringify({ phone: dncPhone }) }), onSuccess: () => { setDncPhone(""); void queryClient.invalidateQueries({ queryKey: ["outbound-dnc"] }); } });
  const removeDnc = useMutation({ mutationFn: (phone: string) => api(`/outbound-calls/do-not-call/${phone}`, { method: "DELETE" }), onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["outbound-dnc"] }) });
  const error = (read.error ?? send.error ?? addDnc.error) as Error | null;

  return (
    <>
      <PageHeader title="Outbound calls" subtitle="Upload a list of numbers: the AI phone agent calls them, talks about our loans and notes what each person needs" />
      <div className="space-y-5 px-6 py-5">
        {status.data && !status.data.configured && (
          <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-[13px] text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>The dialler is not connected yet. Lists can be checked here, but they cannot be sent until the Sarvam campaign is set up on the server (see <code>docs/OUTBOUND.md</code>).</p>
          </div>
        )}

        <section className="card p-5">
          <h2 className="text-sm font-bold text-navy">1. Upload a list</h2>
          <p className="mt-0.5 text-[12px] text-muted">A CSV or Excel file with a <b>phone</b> column. Optional columns: name, city, product (the loan they may want) and amount. Up to 2,000 numbers.</p>
          <input ref={input} type="file" accept=".csv,.xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) read.mutate(f); e.target.value = ""; }} />
          <button onClick={() => input.current?.click()} disabled={read.isPending} className="btn-primary mt-3">
            {read.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Choose a file
          </button>
          {error && <p className="mt-2 text-[12px] text-red-600">{error.message}</p>}
        </section>

        {preview && (
          <section className="card p-5">
            <h2 className="text-sm font-bold text-navy">2. Check the list</h2>
            <div className="mt-2 flex flex-wrap gap-2 text-[12px]">
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-bold text-emerald-700">{preview.ready} ready to call</span>
              {preview.invalid > 0 && <span className="rounded-full bg-red-50 px-2.5 py-1 font-bold text-red-700">{preview.invalid} not a mobile number</span>}
              {preview.duplicate > 0 && <span className="rounded-full bg-slate-100 px-2.5 py-1 font-bold text-slate-600">{preview.duplicate} repeated</span>}
              {preview.doNotCall > 0 && <span className="rounded-full bg-red-50 px-2.5 py-1 font-bold text-red-700">{preview.doNotCall} on the do-not-call list</span>}
              {preview.recent > 0 && <span className="rounded-full bg-amber-50 px-2.5 py-1 font-bold text-amber-700">{preview.recent} sent in the last few days</span>}
            </div>
            <div className="mt-3 max-h-72 overflow-auto rounded-lg border border-line">
              <table className="w-full text-left text-[12px]">
                <tbody>
                  {preview.rows.map((r, i) => (
                    <tr key={i} className="border-b border-line/60 last:border-0">
                      <td className="px-3 py-1.5 font-semibold text-navy">{r.name || "—"}</td>
                      <td className="px-3 py-1.5 text-muted">{r.digits ?? r.phone}</td>
                      <td className="px-3 py-1.5 text-muted">{[r.city, r.product].filter(Boolean).join(" · ")}</td>
                      <td className="px-3 py-1.5"><span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-bold", VERDICT[r.verdict].tone)} title={r.why}>{VERDICT[r.verdict].label}</span>{r.alreadyALead && <span className="ml-1 text-[11px] text-muted">already a lead</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h2 className="mt-5 text-sm font-bold text-navy">3. Send to the dialler</h2>
            <label className="mt-2 block text-[11px] font-bold tracking-wide text-muted uppercase">
              Name this list
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Home loan enquiries, December" className="field mt-1 w-full max-w-sm font-normal normal-case" />
            </label>
            <label className="mt-3 flex max-w-2xl items-start gap-2 text-[13px] text-ink">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1" />
              <span>These people may be called: they asked to hear from us, or they are not on the national do-not-call register. Calls go out only in the hours set on the campaign.</span>
            </label>
            <button onClick={() => send.mutate()} disabled={!confirmed || !name.trim() || !preview.ready || send.isPending || status.data?.configured === false} className="btn-primary mt-3">
              {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PhoneOutgoing className="h-4 w-4" />} Send {preview.ready} numbers to be called
            </button>
          </section>
        )}

        <section className="card overflow-hidden">
          <h2 className="border-b border-line px-4 py-3 text-sm font-bold text-navy">Lists sent</h2>
          {batches.isPending ? <p className="p-4 text-[13px] text-muted">Loading…</p> : !batches.data?.length ? <p className="p-4 text-[13px] text-muted">Nothing sent yet.</p> : batches.data.map((b) => <BatchRow key={b.id} b={b} />)}
        </section>

        <section className="card p-5">
          <h2 className="text-sm font-bold text-navy">Never call these numbers</h2>
          <p className="mt-0.5 text-[12px] text-muted">A person who says "do not call" on a call is added here automatically. Add the numbers from the national do-not-call register, or anyone who asks.</p>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (dncPhone.trim()) addDnc.mutate(); }}>
            <input value={dncPhone} onChange={(e) => setDncPhone(e.target.value)} inputMode="tel" placeholder="Mobile number" className="field w-52" />
            <button type="submit" disabled={!dncPhone.trim() || addDnc.isPending} className="btn-ghost">Add</button>
          </form>
          <ul className="mt-3 flex flex-wrap gap-2">
            {dnc.data?.length === 0 && <li className="text-[12px] text-muted">The list is empty.</li>}
            {dnc.data?.map((d) => (
              <li key={d.phone} className="inline-flex items-center gap-1.5 rounded-full bg-bg-light px-2.5 py-1 text-[12px]" title={d.reason ?? d.source}>
                {d.phone}
                <button onClick={() => removeDnc.mutate(d.phone)} aria-label={`Remove ${d.phone}`} className="text-muted hover:text-red-600"><Trash2 className="h-3 w-3" /></button>
              </li>
            ))}
          </ul>
        </section>
        {send.isSuccess && <p className="flex items-center gap-1.5 text-[13px] font-semibold text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Sent: {send.data.sent} of {send.data.queued} numbers.{send.data.problem ? ` ${send.data.problem}` : ""}</p>}
      </div>
    </>
  );
}
