import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ChevronDown, Keyboard, Loader2, PhoneOutgoing, Trash2, Upload } from "lucide-react";
import clsx from "clsx";
import { api, tokenStore } from "../lib/api";
import { formatDateTime } from "../lib/format";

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
  RECENT: { label: "Still waiting", tone: "bg-amber-50 text-amber-700" },
};

const STATUS_TONE: Record<string, string> = { SENT: "bg-sky-50 text-sky-700", CONNECTED: "bg-emerald-50 text-emerald-700", NO_ANSWER: "bg-amber-50 text-amber-700", BUSY: "bg-amber-50 text-amber-700", FAILED: "bg-red-50 text-red-700", REJECTED: "bg-red-50 text-red-700", QUEUED: "bg-slate-100 text-slate-600" };
const STATUS_LABEL: Record<string, string> = { SENT: "Waiting to be called", CONNECTED: "Spoke", NO_ANSWER: "No answer", BUSY: "Busy", FAILED: "Failed", REJECTED: "Not accepted", QUEUED: "Queued" };

/**
 * Numbers typed in, one person a line. Each line may be just a number, or a number with a name, a city, a loan and an amount in any
 * order, split by commas, tabs or dashes: "Bhumi, 9326073629, Car Loan" or "9326073629 Bhumi". The word that is a number of ten or more
 * digits is the phone; a plain number after it is the amount; the rest are the name, then the city, then the loan.
 */
const LOAN_WORD = /\b(loan|loans|lap|mortgage|overdraft|finance|od|cc)\b|against property/i;

export function parseTyped(text: string): { name?: string; phone: string; city?: string; product?: string; amount?: number }[] {
  const out: { name?: string; phone: string; city?: string; product?: string; amount?: number }[] = [];
  for (const line of text.split(/\r?\n/)) {
    // 8,00,000 and 800,000 are one amount, not three words
    const raw = line.trim().replace(/\b\d{1,2}(?:,\d{2})+,\d{3}\b|\b\d{1,3}(?:,\d{3})+\b/g, (m) => m.replace(/,/g, ""));
    if (!raw) continue;
    const parts = raw.split(/\s*[,;\t|]\s*|\s+-\s+/).map((p) => p.trim()).filter(Boolean);
    const loose = parts.length === 1 && /\s/.test(parts[0]!) ? parts[0]!.split(/\s+/) : parts;
    const pi = loose.findIndex((p) => (p.replace(/\D/g, "").length >= 10 && /^[+\d\s()-]+$/.test(p)));
    if (pi < 0) {
      out.push({ phone: raw });
      continue;
    }
    const rest = loose.filter((_, i) => i !== pi);
    const ai = rest.findIndex((p) => /^\d[\d,]*$/.test(p) && Number(p.replace(/,/g, "")) >= 1000);
    const amount = ai >= 0 ? Number(rest[ai]!.replace(/,/g, "")) : undefined;
    const words = rest.filter((_, i) => i !== ai);
    // a word that names a loan is the loan, wherever it is typed ("9326073629, Bhumi, car loan"); the others are the name, then the city
    const pj = words.findIndex((w, i) => i > 0 && LOAN_WORD.test(w));
    const product = pj >= 0 ? words[pj] : undefined;
    const plain = words.filter((_, i) => i !== pj);
    const city = plain[1];
    out.push({ phone: loose[pi]!, ...(plain[0] && { name: plain[0] }), ...(city && { city }), ...(product ? { product } : plain[2] ? { product: plain[2] } : {}), ...(amount && { amount }) });
  }
  return out;
}

async function upload(file: File): Promise<Preview> {
  const body = new FormData();
  body.append("file", file);
  const res = await fetch("/crm/api/outbound-calls/preview", { method: "POST", headers: { Authorization: `Bearer ${tokenStore.get()}` }, body });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((Array.isArray(data?.message) ? data.message.join(", ") : data?.message) ?? "Could not read the file");
  return data as Preview;
}

function BatchRow({ b, onDeleted }: { b: Batch; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const remove = useMutation({ mutationFn: () => api(`/outbound-calls/batches/${b.id}`, { method: "DELETE" }), onSuccess: onDeleted });
  const contacts = useQuery({ queryKey: ["outbound-contacts", b.id], queryFn: () => api<Contact[]>(`/outbound-calls/batches/${b.id}`), enabled: open, refetchInterval: open ? 15_000 : false });
  const chip = (n: number, label: string, tone: string) => (n ? <span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-bold", tone)}>{n} {label}</span> : null);
  return (
    <div className="border-b border-line/70 last:border-0">
      <div className="flex items-center">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? `Hide ${b.name}` : `Show ${b.name}`} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left hover:bg-bg-light/70">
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
      <button
        onClick={() => {
          if (window.confirm(`Delete the list "${b.name}" (${b.total} numbers) from the CRM? Leads it made stay. A call already queued with the dialler is not recalled: pause the campaign in Sarvam to stop it.`)) remove.mutate();
        }}
        disabled={remove.isPending}
        aria-label={`Delete ${b.name}`}
        title="Delete this list"
        className="mr-3 shrink-0 rounded-md p-2 text-muted hover:bg-red-50 hover:text-red-600"
      >
        {remove.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
      </button>
      </div>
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

/** The outbound half of the Telecaller page: upload a list, check it, send it to the dialler, and follow each list. */
export function OutboundPanel() {
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  // rows the admin has unticked: ready people are all ticked to start with
  const [off, setOff] = useState<Set<number>>(new Set());
  const [name, setName] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [dncPhone, setDncPhone] = useState("");
  const [mode, setMode] = useState<"file" | "type">("file");
  const [typed, setTyped] = useState("");
  const [listsOpen, setListsOpen] = useState(true);

  const status = useQuery({ queryKey: ["outbound-status"], queryFn: () => api<{ configured: boolean }>("/outbound-calls/status") });
  const batches = useQuery({ queryKey: ["outbound-batches"], queryFn: () => api<Batch[]>("/outbound-calls/batches"), refetchInterval: 20_000 });
  const dnc = useQuery({ queryKey: ["outbound-dnc"], queryFn: () => api<{ phone: string; reason: string | null; source: string }[]>("/outbound-calls/do-not-call") });

  const check = useMutation({
    mutationFn: () => api<Preview>("/outbound-calls/preview-rows", { method: "POST", body: JSON.stringify({ rows: parseTyped(typed) }) }),
    onSuccess: (p) => { setPreview(p); setOff(new Set()); setConfirmed(false); },
  });
  const read = useMutation({ mutationFn: upload, onSuccess: (p) => { setPreview(p); setOff(new Set()); setConfirmed(false); } });
  const send = useMutation({
    mutationFn: () => api<{ queued: number; sent: number; problem: string | null }>("/outbound-calls/batches", { method: "POST", body: JSON.stringify({ name, confirmed, rows: preview!.rows.filter((r, i) => r.verdict !== "READY" || !off.has(i)).map((r) => ({ name: r.name, phone: r.phone, city: r.city, product: r.product, amount: r.amount })) }) }),
    onSuccess: () => {
      setPreview(null);
      setOff(new Set());
      setName("");
      setConfirmed(false);
      void queryClient.invalidateQueries({ queryKey: ["outbound-batches"] });
    },
  });
  const addDnc = useMutation({ mutationFn: () => api("/outbound-calls/do-not-call", { method: "POST", body: JSON.stringify({ phone: dncPhone }) }), onSuccess: () => { setDncPhone(""); void queryClient.invalidateQueries({ queryKey: ["outbound-dnc"] }); } });
  const removeDnc = useMutation({ mutationFn: (phone: string) => api(`/outbound-calls/do-not-call/${phone}`, { method: "DELETE" }), onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["outbound-dnc"] }) });
  const selected = preview ? preview.rows.filter((r, i) => r.verdict === "READY" && !off.has(i)).length : 0;
  const error = (read.error ?? check.error ?? send.error ?? addDnc.error) as Error | null;

  return (
    <>
      <div className="space-y-5 px-6 py-5">
        {status.data && !status.data.configured && (
          <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-[13px] text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>The dialler is not connected yet. Lists can be checked here, but they cannot be sent until the Sarvam campaign is set up on the server (see <code>docs/OUTBOUND.md</code>).</p>
          </div>
        )}

        <section className="card p-5">
          <h2 className="text-sm font-bold text-navy">1. Add the numbers</h2>
          <div role="tablist" aria-label="How to add numbers" className="mt-2 inline-flex rounded-lg border border-line bg-white p-1">
            {([["file", "Upload a file", Upload], ["type", "Type them in", Keyboard]] as const).map(([v, label, Icon]) => (
              <button key={v} role="tab" aria-selected={mode === v} onClick={() => setMode(v)} className={clsx("inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-semibold transition", mode === v ? "bg-navy text-white" : "text-muted hover:text-navy")}>
                <Icon className="h-4 w-4" /> {label}
              </button>
            ))}
          </div>
          {mode === "file" ? (
            <>
              <p className="mt-2 text-[12px] text-muted">A CSV or Excel file with a <b>phone</b> column. Optional columns: name, city, product (the loan they may want) and amount. Up to 2,000 numbers.</p>
              <input ref={input} type="file" accept=".csv,.xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) read.mutate(f); e.target.value = ""; }} />
              <button onClick={() => input.current?.click()} disabled={read.isPending} className="btn-primary mt-3">
                {read.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Choose a file
              </button>
            </>
          ) : (
            <>
              <p className="mt-2 text-[12px] text-muted">One person a line. Just a number is enough, or add a name, city, loan and amount, split by commas. For example: <code>Bhumi, 9326073629, Pune, Car Loan, 800000</code> or <code>9326073629</code>.</p>
              <textarea value={typed} onChange={(e) => setTyped(e.target.value)} rows={5} placeholder={"Bhumi, 9326073629, Car Loan\n8828001700"} className="field mt-2 w-full max-w-2xl font-mono text-[13px]" aria-label="Numbers to call" />
              <div>
                <button onClick={() => check.mutate()} disabled={!parseTyped(typed).length || check.isPending} className="btn-primary mt-2">
                  {check.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Keyboard className="h-4 w-4" />} Check {parseTyped(typed).length || ""} {parseTyped(typed).length === 1 ? "number" : "numbers"}
                </button>
              </div>
            </>
          )}
          {error && <p className="mt-2 text-[12px] text-red-600">{error.message}</p>}
        </section>

        {preview && (
          <section className="card p-5">
            <h2 className="text-sm font-bold text-navy">2. Check the list <span className="font-normal text-muted">(untick anyone you do not want called)</span></h2>
            <div className="mt-2 flex flex-wrap gap-2 text-[12px]">
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-bold text-emerald-700">{selected} of {preview.ready} ready to call</span>
              {preview.invalid > 0 && <span className="rounded-full bg-red-50 px-2.5 py-1 font-bold text-red-700">{preview.invalid} not a mobile number</span>}
              {preview.duplicate > 0 && <span className="rounded-full bg-slate-100 px-2.5 py-1 font-bold text-slate-600">{preview.duplicate} repeated</span>}
              {preview.doNotCall > 0 && <span className="rounded-full bg-red-50 px-2.5 py-1 font-bold text-red-700">{preview.doNotCall} on the do-not-call list</span>}
              {preview.recent > 0 && <span className="rounded-full bg-amber-50 px-2.5 py-1 font-bold text-amber-700">{preview.recent} still waiting from an earlier list</span>}
            </div>
            <div className="mt-3 max-h-72 overflow-auto rounded-lg border border-line">
              <table className="w-full text-left text-[12px]">
                <thead className="sticky top-0 bg-bg-light text-[11px] tracking-wide text-muted uppercase">
                  <tr>
                    <th className="w-9 px-3 py-1.5">
                      <input type="checkbox" aria-label="Call everyone who is ready" checked={selected === preview.ready && preview.ready > 0} ref={(el) => { if (el) el.indeterminate = selected > 0 && selected < preview.ready; }} disabled={preview.ready === 0} onChange={(e) => setOff(e.target.checked ? new Set() : new Set(preview.rows.flatMap((r, i) => (r.verdict === "READY" ? [i] : []))))} />
                    </th>
                    <th className="px-3 py-1.5 font-bold">Name</th>
                    <th className="px-3 py-1.5 font-bold">Number</th>
                    <th className="px-3 py-1.5 font-bold">City · loan</th>
                    <th className="px-3 py-1.5 font-bold">Check</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((r, i) => (
                    <tr key={i} className={clsx("border-b border-line/60 last:border-0", r.verdict === "READY" && off.has(i) && "opacity-50")}>
                      <td className="px-3 py-1.5">
                        <input type="checkbox" aria-label={`Call ${r.name || r.digits || r.phone}`} disabled={r.verdict !== "READY"} checked={r.verdict === "READY" && !off.has(i)} onChange={(e) => setOff((prev) => { const next = new Set(prev); if (e.target.checked) next.delete(i); else next.add(i); return next; })} />
                      </td>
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
            <button onClick={() => send.mutate()} disabled={!confirmed || !name.trim() || !selected || send.isPending || status.data?.configured === false} className="btn-primary mt-3">
              {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PhoneOutgoing className="h-4 w-4" />} Send {selected} {selected === 1 ? "number" : "numbers"} to be called
            </button>
          </section>
        )}

        <section className="card overflow-hidden">
          <button onClick={() => setListsOpen(!listsOpen)} aria-expanded={listsOpen} className="flex w-full items-center justify-between border-b border-line px-4 py-3 text-left text-sm font-bold text-navy hover:bg-bg-light/70">
            <span>Lists sent {batches.data ? <span className="font-normal text-muted">({batches.data.length})</span> : null}</span>
            <ChevronDown className={clsx("h-4 w-4 text-muted transition", listsOpen && "rotate-180")} />
          </button>
          {listsOpen && (batches.isPending ? <p className="p-4 text-[13px] text-muted">Loading…</p> : !batches.data?.length ? <p className="p-4 text-[13px] text-muted">Nothing sent yet.</p> : batches.data.map((b) => <BatchRow key={b.id} b={b} onDeleted={() => void queryClient.invalidateQueries({ queryKey: ["outbound-batches"] })} />))}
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
