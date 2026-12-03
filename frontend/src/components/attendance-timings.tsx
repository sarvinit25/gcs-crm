import { useMemo, useState } from "react";
import { Loader2, Undo2 } from "lucide-react";
import clsx from "clsx";
import { formatDate } from "../lib/format";
import { istTime } from "../lib/date";
import type { MonthData, Status } from "./attendance-grid";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const hours = (min: number | null | undefined) => (min == null ? "—" : `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, "0")}m`);
export const clock = (min: number | null | undefined) => (min == null ? "—" : `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`);

export type SaveTimes = (body: { userId: string; date: string; checkIn?: string | null; checkOut?: string | null; note?: string }) => void;

/** Check-in and check-out for one day, editable: fix a time, or clear a check-out entered by mistake so the person can check out again. */
export function TimesEditor({ userId, date, checkInAt, checkOutAt, busy, onSave, compact }: { userId: string; date: string; checkInAt?: string | null; checkOutAt?: string | null; busy: boolean; onSave: SaveTimes; compact?: boolean }) {
  const [inT, setIn] = useState(istTime(checkInAt));
  const [outT, setOut] = useState(istTime(checkOutAt));
  const dirty = inT !== istTime(checkInAt) || outT !== istTime(checkOutAt);
  const send = () => onSave({ userId, date, checkIn: inT || null, checkOut: outT || null });
  return (
    <div className={clsx("flex flex-wrap items-center gap-1.5", compact && "mt-1")}>
      <label className="text-[11px] font-bold tracking-wide text-muted uppercase">In <input type="time" value={inT} onChange={(e) => setIn(e.target.value)} className="field ml-1 w-[7.2rem]" /></label>
      <label className="text-[11px] font-bold tracking-wide text-muted uppercase">Out <input type="time" value={outT} onChange={(e) => setOut(e.target.value)} className="field ml-1 w-[7.2rem]" /></label>
      <button onClick={send} disabled={!dirty || busy} className="btn-ghost">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save times"}</button>
      {checkOutAt && (
        <button onClick={() => onSave({ userId, date, checkOut: null })} disabled={busy} className="inline-flex items-center gap-1 text-[12px] font-semibold text-muted hover:text-navy" title="Remove the check-out so the person can check out again">
          <Undo2 className="h-3.5 w-3.5" /> Undo check-out
        </button>
      )}
    </div>
  );
}

/** One person's month, day by day: when they came, when they left, how long, whether late or early, with the analysis for the month on top. */
export function AttendanceTimings({ data, busy, onTimes }: { data: MonthData; busy: boolean; onTimes: SaveTimes }) {
  const [userId, setUserId] = useState(data.staff[0]?.id ?? "");
  const [editing, setEditing] = useState<string | null>(null);
  const person = data.staff.find((s) => s.id === userId) ?? data.staff[0];
  const days = useMemo(() => [...(person?.days ?? [])].sort((a, b) => b.date.localeCompare(a.date)), [person]);
  if (!person) return <p className="card px-4 py-8 text-center text-sm text-muted">No staff.</p>;
  const t = person.timing;
  const tile = (label: string, value: string, tone = "bg-white") => (
    <div className={clsx("rounded-xl px-4 py-3 ring-1 ring-line", tone)}>
      <p className="text-lg font-bold text-navy">{value}</p>
      <p className="text-[11px] font-bold tracking-wide text-muted uppercase">{label}</p>
    </div>
  );
  const stLabel: Record<Status, string> = { PRESENT: "Present", HALF_DAY: "Half day", LEAVE: "Leave", ABSENT: "Absent", HOLIDAY: "Holiday" };
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select value={person.id} onChange={(e) => setUserId(e.target.value)} className="field w-64" aria-label="Staff member">
          {data.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <p className="text-[12px] text-muted">Rules: starts {data.rules.workStart} (grace {data.rules.graceMinutes} min), ends {data.rules.workEnd}, full day {data.rules.fullDayHours} h. Change them in the Settings tab.</p>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {tile("Hours worked", hours(t.totalMin))}
        {tile("Usually in", clock(t.avgInMin))}
        {tile("Usually out", clock(t.avgOutMin))}
        {tile("Late days", String(t.lateDays), t.lateDays ? "bg-amber-50" : "bg-white")}
        {tile("Left early", String(t.earlyOutDays), t.earlyOutDays ? "bg-amber-50" : "bg-white")}
        {tile("No check-out", String(t.noCheckOutDays), t.noCheckOutDays ? "bg-red-50" : "bg-white")}
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-line bg-bg-light/60 text-[11px] tracking-wide text-muted uppercase">
            <tr>
              <th className="px-4 py-2.5 font-bold">Day</th>
              <th className="px-4 py-2.5 font-bold">Status</th>
              <th className="px-4 py-2.5 font-bold">In</th>
              <th className="px-4 py-2.5 font-bold">Out</th>
              <th className="px-4 py-2.5 font-bold">Hours</th>
              <th className="px-4 py-2.5 font-bold">Notes</th>
              <th className="px-4 py-2.5 font-bold"></th>
            </tr>
          </thead>
          <tbody>
            {days.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-muted">Nothing marked this month.</td></tr>}
            {days.map((d) => (
              <tr key={d.date} className="border-b border-line/70 align-top last:border-0">
                <td className="px-4 py-3 font-semibold text-navy">{WEEKDAYS[new Date(`${d.date}T00:00:00Z`).getUTCDay()]} {formatDate(d.date)}</td>
                <td className="px-4 py-3">{stLabel[d.status]}</td>
                <td className="px-4 py-3">
                  {istTime(d.checkInAt) || "—"}
                  {d.lateMin > 0 && <span className="ml-1.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold text-amber-700">{d.lateMin} min late</span>}
                </td>
                <td className="px-4 py-3">
                  {istTime(d.checkOutAt) || (d.checkInAt ? <span className="font-semibold text-red-700">not out</span> : "—")}
                  {d.earlyOutMin > 0 && <span className="ml-1.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold text-amber-700">{d.earlyOutMin} min early</span>}
                </td>
                <td className="px-4 py-3">
                  {hours(d.workedMin)}
                  {d.short && <span className="ml-1.5 rounded-full bg-red-50 px-1.5 py-0.5 text-[11px] font-bold text-red-700">short day</span>}
                </td>
                <td className="px-4 py-3 text-[12px] text-muted">{d.note ?? ""}</td>
                <td className="px-4 py-3">
                  {editing === d.date ? (
                    <div>
                      <TimesEditor userId={person.id} date={d.date} checkInAt={d.checkInAt} checkOutAt={d.checkOutAt} busy={busy} onSave={onTimes} />
                      <button onClick={() => setEditing(null)} className="mt-1 text-[12px] font-semibold text-muted hover:text-navy">Close</button>
                    </div>
                  ) : (
                    <button onClick={() => setEditing(d.date)} className="text-[12px] font-semibold text-navy hover:text-gold-dark">Edit times</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[12px] text-muted">Every change to a time is kept in the audit trail with who made it, the old time and the new one. A late check-in becomes a half day; correcting it to an on-time check-in makes it a present day again.</p>
    </div>
  );
}
