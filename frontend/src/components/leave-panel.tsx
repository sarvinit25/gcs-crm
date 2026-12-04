import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck, Check, Loader2, X } from "lucide-react";
import clsx from "clsx";
import { api } from "../lib/api";
import { formatDate, formatDateTime } from "../lib/format";
import { todayIST } from "../lib/date";
import { DatePicker } from "./date-picker";
import { CorrectionQueue, MyCorrections } from "./time-correction";

type Status = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
type Leave = { id: string; fromDate: string; toDate: string; reason: string; status: Status; decisionNote: string | null; decidedAt: string | null; decidedBy?: { name: string } | null; daysMarked: number; createdAt: string };
type QueueItem = Leave & { user: { id: string; name: string; designation: string | null } };

const TONE: Record<Status, string> = {
  PENDING: "bg-amber-50 text-amber-700",
  APPROVED: "bg-emerald-50 text-emerald-700",
  REJECTED: "bg-red-50 text-red-700",
  CANCELLED: "bg-slate-100 text-slate-600",
};
const LABEL: Record<Status, string> = { PENDING: "Waiting", APPROVED: "Approved", REJECTED: "Not approved", CANCELLED: "Taken back" };

/** Calendar days from one date to another, Sundays left out (the week off), dates as YYYY-MM-DD. */
export function leaveDayCount(from: string, to: string): number {
  if (!from || !to || to < from) return 0;
  let n = 0;
  for (let t = new Date(`${from}T00:00:00Z`).getTime(); t <= new Date(`${to}T00:00:00Z`).getTime(); t += 86_400_000) if (new Date(t).getUTCDay() !== 0) n++;
  return n;
}

const range = (l: { fromDate: string; toDate: string }) => {
  const a = l.fromDate.slice(0, 10);
  const b = l.toDate.slice(0, 10);
  return a === b ? formatDate(a) : `${formatDate(a)} to ${formatDate(b)}`;
};

function Chip({ status }: { status: Status }) {
  return <span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-bold", TONE[status])}>{LABEL[status]}</span>;
}

/** One request the Super Admin has to decide on: approve (the days are marked as leave) or not, with a word to the employee. */
function Decision({ item, onDone }: { item: QueueItem; onDone: () => void }) {
  const [note, setNote] = useState("");
  const decide = useMutation({
    mutationFn: (decision: "APPROVE" | "REJECT") => api(`/attendance/leave-requests/${item.id}`, { method: "PATCH", body: JSON.stringify({ decision, ...(note.trim() && { note: note.trim() }) }) }),
    onSuccess: onDone,
  });
  const days = leaveDayCount(item.fromDate.slice(0, 10), item.toDate.slice(0, 10));
  return (
    <li className="rounded-xl border border-line bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[14px] font-bold text-navy">{item.user.name} <span className="font-normal text-muted">{item.user.designation ? `· ${item.user.designation}` : ""}</span></p>
          <p className="text-[13px] font-semibold text-ink">{range(item)} <span className="font-normal text-muted">· {days} {days === 1 ? "day" : "days"}</span></p>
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

/** Leave: anyone can ask; the Super Admin sees what is waiting and decides. Approving marks the days as leave in the attendance grid. */
export function LeavePanel({ isAdmin }: { isAdmin: boolean }) {
  const queryClient = useQueryClient();
  const today = todayIST();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const earliest = new Date(new Date(`${today}T00:00:00Z`).getTime() - 7 * 86_400_000).toISOString().slice(0, 10);

  const mine = useQuery({ queryKey: ["leave-mine"], queryFn: () => api<Leave[]>("/attendance/leave/mine") });
  const queue = useQuery({ queryKey: ["leave-queue"], queryFn: () => api<{ pending: QueueItem[]; recent: QueueItem[] }>("/attendance/leave-requests"), enabled: isAdmin, refetchInterval: 60_000 });
  const balance = useQuery({ queryKey: ["leave-balance"], queryFn: () => api<{ allowance: number; used: number; left: number; unpaid: number }>("/attendance/me/leave-balance") });
  const refresh = () => {
    for (const k of ["leave-mine", "leave-queue", "leave-count", "leave-balance", "attendance"]) void queryClient.invalidateQueries({ queryKey: [k] });
  };

  const ask = useMutation({
    mutationFn: () => api("/attendance/leave", { method: "POST", body: JSON.stringify({ from, to: to || from, reason: reason.trim() }) }),
    onSuccess: () => {
      setFrom("");
      setTo("");
      setReason("");
      refresh();
    },
  });
  const takeBack = useMutation({ mutationFn: (id: string) => api(`/attendance/leave/${id}`, { method: "DELETE" }), onSuccess: refresh });
  const days = leaveDayCount(from, to || from);
  const error = (ask.error ?? takeBack.error) as Error | null;

  return (
    <div className="space-y-5">
      {balance.data && (
        <section className="card flex flex-wrap items-center gap-x-6 gap-y-1 px-5 py-4">
          <div>
            <p className="text-2xl font-bold text-navy">{balance.data.left} <span className="text-sm font-semibold text-muted">of {balance.data.allowance} paid leaves left this month</span></p>
            <p className="text-[12px] text-muted">
              {balance.data.used} taken so far.{" "}
              {balance.data.unpaid > 0 ? <span className="font-semibold text-red-700">{balance.data.unpaid} {balance.data.unpaid === 1 ? "day" : "days"} beyond the paid leaves will be cut from pay.</span> : "Leave beyond the paid ones in a month is cut from pay."}
            </p>
          </div>
        </section>
      )}
      {isAdmin && (
        <section className="card p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-navy">
            <CalendarCheck className="h-4 w-4" /> Waiting for your approval
            {queue.data ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">{queue.data.pending.length}</span> : null}
          </h2>
          <p className="mt-0.5 text-[12px] text-muted">Approving marks each day as leave in the attendance grid (Sundays are skipped, and a day the person already worked or that is a holiday is left alone).</p>
          {queue.isPending ? (
            <p className="mt-3 text-[13px] text-muted"><Loader2 className="mr-1 inline h-3.5 w-3.5 animate-spin" />Loading…</p>
          ) : !queue.data?.pending.length ? (
            <p className="mt-3 text-[13px] text-muted">Nothing is waiting.</p>
          ) : (
            <ul className="mt-3 space-y-3">{queue.data.pending.map((p) => <Decision key={p.id} item={p} onDone={refresh} />)}</ul>
          )}
          {!!queue.data?.recent.length && (
            <>
              <h3 className="mt-5 text-[12px] font-bold tracking-wide text-muted uppercase">Recent decisions</h3>
              <ul className="mt-2 divide-y divide-line/70 rounded-lg border border-line">
                {queue.data.recent.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[13px]">
                    <span><b className="text-navy">{r.user.name}</b> · {range(r)}{r.decisionNote ? <span className="text-muted"> · “{r.decisionNote}”</span> : null}</span>
                    <span className="flex items-center gap-2"><Chip status={r.status} /><span className="text-[11px] text-muted">{r.decidedBy?.name} · {r.decidedAt ? formatDate(r.decidedAt) : ""}</span></span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {isAdmin && <CorrectionQueue />}

      <section className="card p-5">
        <h2 className="text-sm font-bold text-navy">Ask for leave</h2>
        <p className="mt-0.5 text-[12px] text-muted">Your request goes to the Super Admin. When it is approved, those days show as leave in the attendance. Sundays are not counted.</p>
        <form
          className="mt-3 grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (from && reason.trim().length >= 3) ask.mutate();
          }}
        >
          <label className="text-[11px] font-bold tracking-wide text-muted uppercase">
            First day
            <DatePicker value={from} onChange={(v) => { setFrom(v); if (to && v > to) setTo(v); }} min={earliest} className="mt-1 w-full normal-case" placeholder="Pick a date" />
          </label>
          <label className="text-[11px] font-bold tracking-wide text-muted uppercase">
            Last day <span className="font-normal normal-case">(same day if it is one day)</span>
            <DatePicker value={to} onChange={setTo} min={from || earliest} className="mt-1 w-full normal-case" placeholder="Pick a date" />
          </label>
          <label className="text-[11px] font-bold tracking-wide text-muted uppercase sm:col-span-2">
            Reason
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={300} placeholder="For example: sister's wedding, medical, personal work" className="field mt-1 w-full resize-none font-normal normal-case" />
          </label>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button type="submit" disabled={!from || reason.trim().length < 3 || ask.isPending || days === 0} className="btn-primary">
              {ask.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarCheck className="h-4 w-4" />} Send request
            </button>
            {from && <span className="text-[12px] text-muted">{days === 0 ? "Those days are all Sundays." : `${days} ${days === 1 ? "day" : "days"} of leave`}</span>}
          </div>
        </form>
        {error && <p className="mt-2 text-[12px] text-red-600">{error.message}</p>}
      </section>

      <section className="card overflow-hidden">
        <h2 className="border-b border-line px-4 py-3 text-sm font-bold text-navy">My requests</h2>
        {mine.isPending ? (
          <p className="p-4 text-[13px] text-muted">Loading…</p>
        ) : !mine.data?.length ? (
          <p className="p-4 text-[13px] text-muted">You have not asked for leave yet.</p>
        ) : (
          <ul className="divide-y divide-line/70">
            {mine.data.map((l) => (
              <li key={l.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-navy">{range(l)}</p>
                  <p className="text-[12px] text-ink">{l.reason}</p>
                  {l.decisionNote && <p className="text-[12px] text-muted">{l.decidedBy?.name ?? "Super Admin"}: “{l.decisionNote}”</p>}
                  {l.status === "APPROVED" && <p className="text-[11px] text-muted">{l.daysMarked} {l.daysMarked === 1 ? "day" : "days"} marked as leave</p>}
                </div>
                <div className="flex items-center gap-2">
                  <Chip status={l.status} />
                  {l.status === "PENDING" && (
                    <button onClick={() => takeBack.mutate(l.id)} disabled={takeBack.isPending} className="text-[12px] font-semibold text-muted underline hover:text-navy">Take back</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <MyCorrections />
    </div>
  );
}
