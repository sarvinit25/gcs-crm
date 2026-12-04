import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, Send, X } from "lucide-react";
import clsx from "clsx";
import { api } from "../lib/api";
import { formatDate, formatDateTime } from "../lib/format";
import { istTime } from "../lib/date";
import { Modal } from "./modal";

type Status = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
type Correction = { id: string; date: string; fromTime: string; toTime: string; reason: string; status: Status; decisionNote: string | null; decidedAt: string | null; decidedBy?: { name: string } | null; createdAt: string };
type QueueItem = Correction & { user: { id: string; name: string; designation: string | null } };

const TONE: Record<Status, string> = { PENDING: "bg-amber-50 text-amber-700", APPROVED: "bg-emerald-50 text-emerald-700", REJECTED: "bg-red-50 text-red-700", CANCELLED: "bg-slate-100 text-slate-600" };
const LABEL: Record<Status, string> = { PENDING: "Waiting", APPROVED: "Approved", REJECTED: "Not approved", CANCELLED: "Taken back" };
const Chip = ({ status }: { status: Status }) => <span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-bold", TONE[status])}>{LABEL[status]}</span>;

const REFRESH = ["correction-mine", "correction-queue", "correction-count", "attendance", "attendance-today"];

/** "Request correction" on the Today's action card: ask the Super Admin to set the day's In and Out times right (From = In, To = Out). */
export function CorrectionRequestButton({ date, checkInAt, checkOutAt }: { date: string; checkInAt: string | null; checkOutAt: string | null }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const waiting = useQuery({ queryKey: ["correction-mine"], queryFn: () => api<Correction[]>("/attendance/corrections/mine") });
  const hasWaiting = Boolean(waiting.data?.some((c) => c.status === "PENDING" && c.date.slice(0, 10) === date));

  const send = useMutation({
    mutationFn: () => api("/attendance/corrections", { method: "POST", body: JSON.stringify({ date, from, to, reason: reason.trim() }) }),
    onSuccess: () => {
      for (const k of REFRESH) void queryClient.invalidateQueries({ queryKey: [k] });
      setOpen(false);
    },
  });
  const show = () => {
    setFrom(istTime(checkInAt) ?? "");
    setTo(istTime(checkOutAt) ?? "");
    setReason("");
    send.reset();
    setOpen(true);
  };
  const bad = !from || !to || to <= from || reason.trim().length < 3;

  return (
    <>
      {hasWaiting ? (
        <span className="rounded-full bg-amber-50 px-3 py-1.5 text-[12px] font-bold text-amber-700">Correction waiting for the Super Admin</span>
      ) : (
        <button onClick={show} className="btn-ghost">Request correction</button>
      )}
      {open && (
        <Modal title="Request a time correction" subtitle="Tapped Check out by mistake? Tell the Super Admin the right times. Nothing changes until it is approved." onClose={() => setOpen(false)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!bad) send.mutate();
            }}
          >
            <p className="text-[12px] text-muted">Day: <b className="text-navy">{formatDate(date)}</b></p>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-[11px] font-bold tracking-wide text-muted uppercase">
                From (In)
                <input type="time" required value={from} onChange={(e) => setFrom(e.target.value)} className="field mt-1 w-full" />
              </label>
              <label className="text-[11px] font-bold tracking-wide text-muted uppercase">
                To (Out)
                <input type="time" required value={to} onChange={(e) => setTo(e.target.value)} className="field mt-1 w-full" />
              </label>
            </div>
            {from && to && to <= from && <p className="text-[12px] text-red-600">“To” must be after “From”.</p>}
            <label className="block text-[11px] font-bold tracking-wide text-muted uppercase">
              Why
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={300} placeholder="For example: tapped Check out by mistake at lunch" className="field mt-1 w-full resize-none font-normal normal-case" />
            </label>
            {send.isError && <p className="text-[12px] text-red-600">{(send.error as Error).message}</p>}
            <div className="flex justify-end gap-2 border-t border-line pt-3">
              <button type="button" onClick={() => setOpen(false)} className="btn-ghost">Cancel</button>
              <button type="submit" disabled={bad || send.isPending} className="btn-primary">
                {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send request
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

const when = (c: { date: string; fromTime: string; toTime: string }) => `${formatDate(c.date.slice(0, 10))}: In ${c.fromTime}, Out ${c.toTime}`;

function Decision({ item, onDone }: { item: QueueItem; onDone: () => void }) {
  const [note, setNote] = useState("");
  const decide = useMutation({
    mutationFn: (decision: "APPROVE" | "REJECT") => api(`/attendance/correction-requests/${item.id}`, { method: "PATCH", body: JSON.stringify({ decision, ...(note.trim() && { note: note.trim() }) }) }),
    onSuccess: onDone,
  });
  return (
    <li className="rounded-xl border border-line bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[14px] font-bold text-navy">{item.user.name} <span className="font-normal text-muted">{item.user.designation ? `· ${item.user.designation}` : ""}</span></p>
          <p className="text-[13px] font-semibold text-ink">{when(item)}</p>
        </div>
        <p className="text-[11px] text-muted">Asked {formatDateTime(item.createdAt)}</p>
      </div>
      <p className="mt-2 text-[13px] whitespace-pre-wrap text-ink">{item.reason}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="A word to them (optional)" className="field min-w-[12rem] flex-1" aria-label={`Note for ${item.user.name}`} />
        <button onClick={() => decide.mutate("APPROVE")} disabled={decide.isPending} className="btn-primary">
          {decide.isPending && decide.variables === "APPROVE" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Approve
        </button>
        <button onClick={() => decide.mutate("REJECT")} disabled={decide.isPending} className="btn-ghost">
          {decide.isPending && decide.variables === "REJECT" ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />} Do not approve
        </button>
      </div>
      {decide.isError && <p className="mt-2 text-[12px] text-red-600">{(decide.error as Error).message}</p>}
    </li>
  );
}

/** For the Super Admin: the time corrections waiting, then the recent decisions. Approving sets that day's In and Out times. */
export function CorrectionQueue() {
  const queryClient = useQueryClient();
  const queue = useQuery({ queryKey: ["correction-queue"], queryFn: () => api<{ pending: QueueItem[]; recent: QueueItem[] }>("/attendance/correction-requests"), refetchInterval: 60_000 });
  const done = () => {
    for (const k of REFRESH) void queryClient.invalidateQueries({ queryKey: [k] });
  };
  return (
    <section className="card p-5">
      <h2 className="flex items-center gap-2 text-sm font-bold text-navy">
        Time corrections waiting for you
        {queue.data ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">{queue.data.pending.length}</span> : null}
      </h2>
      <p className="mt-0.5 text-[12px] text-muted">Approving sets that person’s In and Out times on that day. The change is written to the audit trail.</p>
      {queue.isPending ? (
        <p className="mt-3 text-[13px] text-muted"><Loader2 className="mr-1 inline h-3.5 w-3.5 animate-spin" />Loading…</p>
      ) : !queue.data?.pending.length ? (
        <p className="mt-3 text-[13px] text-muted">Nothing is waiting.</p>
      ) : (
        <ul className="mt-3 space-y-3">{queue.data.pending.map((p) => <Decision key={p.id} item={p} onDone={done} />)}</ul>
      )}
      {!!queue.data?.recent.length && (
        <ul className="mt-4 divide-y divide-line/70 rounded-lg border border-line">
          {queue.data.recent.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[13px]">
              <span><b className="text-navy">{r.user.name}</b> · {when(r)}{r.decisionNote ? <span className="text-muted"> · “{r.decisionNote}”</span> : null}</span>
              <span className="flex items-center gap-2"><Chip status={r.status} /><span className="text-[11px] text-muted">{r.decidedBy?.name} · {r.decidedAt ? formatDate(r.decidedAt) : ""}</span></span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Your own correction requests, with Take back for one that is still waiting. */
export function MyCorrections() {
  const queryClient = useQueryClient();
  const mine = useQuery({ queryKey: ["correction-mine"], queryFn: () => api<Correction[]>("/attendance/corrections/mine") });
  const takeBack = useMutation({
    mutationFn: (id: string) => api(`/attendance/corrections/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      for (const k of REFRESH) void queryClient.invalidateQueries({ queryKey: [k] });
    },
  });
  if (!mine.data?.length) return null;
  return (
    <section className="card overflow-hidden">
      <h2 className="border-b border-line px-4 py-3 text-sm font-bold text-navy">My time correction requests</h2>
      <ul className="divide-y divide-line/70">
        {mine.data.map((c) => (
          <li key={c.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-navy">{when(c)}</p>
              <p className="text-[12px] text-ink">{c.reason}</p>
              {c.decisionNote && <p className="text-[12px] text-muted">{c.decidedBy?.name ?? "Super Admin"}: “{c.decisionNote}”</p>}
            </div>
            <div className="flex items-center gap-2">
              <Chip status={c.status} />
              {c.status === "PENDING" && <button onClick={() => takeBack.mutate(c.id)} disabled={takeBack.isPending} className="text-[12px] font-semibold text-muted underline hover:text-navy">Take back</button>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
