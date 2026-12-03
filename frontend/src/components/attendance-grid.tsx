import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Download, Loader2, Search, X } from "lucide-react";
import clsx from "clsx";
import { formatTimeIST, isFutureDay, todayIST } from "../lib/date";
import { clock, hours, TimesEditor, type SaveTimes } from "./attendance-timings";

export type Status = "PRESENT" | "ABSENT" | "LEAVE" | "HALF_DAY" | "HOLIDAY";

export type StaffMonth = {
  id: string;
  name: string;
  designation: string | null;
  days: { date: string; status: Status; note: string | null; checkInAt?: string | null; checkOutAt?: string | null; workedMin: number | null; lateMin: number; earlyOutMin: number; short: boolean }[];
  timing: { lateDays: number; earlyOutDays: number; shortDays: number; totalMin: number; avgInMin: number | null; avgOutMin: number | null; noCheckOutDays: number };
  /** Leave days up to the monthly allowance are paid; the rest are cut from the pay. */
  paidLeaveUsed: number;
  unpaidLeave: number;
  present: number;
  halfDays: number;
  leave: number;
  absent: number;
  worked: number;
};

export type MonthData = { month: number; year: number; firstYear: number; daysInMonth: number; paidLeavesPerMonth: number; rules: { workStart: string; workEnd: string; graceMinutes: number; fullDayHours: number }; staff: StaffMonth[] };

export const STATUSES: { status: Status; label: string; letter: string; cell: string; dot: string; tile: string }[] = [
  { status: "PRESENT", label: "Present", letter: "P", cell: "bg-emerald-100 text-emerald-800", dot: "bg-emerald-500", tile: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  { status: "HALF_DAY", label: "Half day", letter: "H", cell: "bg-sky-100 text-sky-800", dot: "bg-sky-500", tile: "bg-sky-50 text-sky-700 ring-sky-200" },
  { status: "LEAVE", label: "On leave", letter: "L", cell: "bg-amber-100 text-amber-800", dot: "bg-amber-500", tile: "bg-amber-50 text-amber-700 ring-amber-200" },
  { status: "ABSENT", label: "Absent", letter: "A", cell: "bg-red-100 text-red-800", dot: "bg-red-500", tile: "bg-red-50 text-red-700 ring-red-200" },
  { status: "HOLIDAY", label: "Holiday / week off", letter: "—", cell: "bg-slate-200 text-slate-600", dot: "bg-slate-400", tile: "bg-slate-100 text-slate-600 ring-slate-200" },
];
const BY_STATUS = Object.fromEntries(STATUSES.map((s) => [s.status, s])) as Record<Status, (typeof STATUSES)[number]>;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const weekdayOf = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay();
const prettyDay = (ymd: string) => `${WEEKDAYS[weekdayOf(ymd)]} ${Number(ymd.slice(8, 10))} ${MONTHS_SHORT[Number(ymd.slice(5, 7)) - 1]}`;
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
const timeOf = (iso?: string | null) => (iso ? formatTimeIST(new Date(iso)) : null);

/** Share of marked working days the person was in (a half day counts as half). Holidays are not working days. */
function attendancePercent(s: StaffMonth) {
  const working = s.days.filter((d) => d.status !== "HOLIDAY").length;
  if (!working) return null;
  return Math.round(((s.present + s.halfDays * 0.5) / working) * 100);
}

type Pop = { kind: "cell"; userId: string; date: string; rect: DOMRect } | { kind: "day"; date: string; rect: DOMRect };

/** A small panel that sits under whatever was clicked, closes on Escape or a click outside. */
function Popover({ rect, onClose, children, label }: { rect: DOMRect; onClose: () => void; children: React.ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  // The latest onClose, read at the time of the event. It is a new function on every render, so it must not be a dependency of the effect below:
  // that would re-run it on every keystroke in the note box and pull the focus back to the first button.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && closeRef.current();
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    ref.current?.querySelector<HTMLElement>("button, input")?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, []);
  const width = 320;
  const left = Math.max(8, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 8));
  const below = rect.bottom + 8 + 430 < window.innerHeight;
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      style={{ position: "fixed", left, width, ...(below ? { top: rect.bottom + 8 } : { bottom: window.innerHeight - rect.top + 8 }) }}
      className="z-50 rounded-xl border border-line bg-white p-3 shadow-xl"
    >
      {children}
    </div>
  );
}

export function AttendanceGrid({
  data,
  onMark,
  onTimes,
  onBulk,
  busy,
}: {
  data: MonthData;
  onMark: (body: { userId: string; date: string; status: Status; note?: string }) => void;
  onTimes: SaveTimes;
  onBulk: (body: { date: string; status: Status }) => void;
  busy: boolean;
}) {
  const today = todayIST();
  const { month, year } = data;
  const ymd = (day: number) => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const days = useMemo(() => Array.from({ length: data.daysInMonth }, (_, i) => i + 1), [data.daysInMonth]);
  const isThisMonth = today.startsWith(`${year}-${String(month).padStart(2, "0")}`);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Status | "UNMARKED" | null>(null);
  const [pop, setPop] = useState<Pop | null>(null);
  const [note, setNote] = useState("");
  const tableRef = useRef<HTMLTableElement>(null);

  // open on today's column rather than the start of the month
  useEffect(() => {
    if (!isThisMonth) return;
    const box = tableRef.current?.parentElement;
    const col = tableRef.current?.querySelector<HTMLElement>("[data-today]");
    if (box && col) box.scrollLeft = Math.max(0, col.offsetLeft - box.clientWidth + 330);
  }, [isThisMonth, data.month, data.year]);

  const markOf = (s: StaffMonth, date: string) => s.days.find((d) => d.date === date);

  // today's headcount by status, from the month already loaded
  const counts = useMemo(() => {
    const c: Record<string, number> = { UNMARKED: 0 };
    for (const s of data.staff) {
      const m = s.days.find((d) => d.date === today);
      c[m ? m.status : "UNMARKED"] = (c[m ? m.status : "UNMARKED"] ?? 0) + 1;
    }
    return c;
  }, [data.staff, today]);

  const visible = data.staff.filter((s) => {
    if (search.trim() && !`${s.name} ${s.designation ?? ""}`.toLowerCase().includes(search.trim().toLowerCase())) return false;
    if (!filter || !isThisMonth) return true;
    const m = markOf(s, today);
    return filter === "UNMARKED" ? !m : m?.status === filter;
  });

  const perDay = (date: string) => data.staff.filter((s) => { const m = markOf(s, date); return m?.status === "PRESENT" || m?.status === "HALF_DAY"; }).length;

  const exportCsv = () => {
    const head = ["Name", "Designation", ...days.map((d) => `${WEEKDAYS[weekdayOf(ymd(d))]} ${d}`), "Present", "Half days", "Leave", "Paid leave", "Unpaid leave", "Absent", "Worked days", "Hours worked", "Late days", "Left early", "Usually in", "Usually out"];
    const rows = data.staff.map((s) => [s.name, s.designation ?? "", ...days.map((d) => BY_STATUS[markOf(s, ymd(d))?.status as Status]?.letter ?? ""), s.present, s.halfDays, s.leave, s.paidLeaveUsed, s.unpaidLeave, s.absent, s.worked, hours(s.timing.totalMin), s.timing.lateDays, s.timing.earlyOutDays, clock(s.timing.avgInMin), clock(s.timing.avgOutMin)]);
    const csv = [head, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `attendance-${year}-${String(month).padStart(2, "0")}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // arrow keys move between cells
  const onGridKey = (e: React.KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (!el.dataset.r) return;
    const r = Number(el.dataset.r);
    const c = Number(el.dataset.c);
    const [dr, dc] = e.key === "ArrowDown" ? [1, 0] : e.key === "ArrowUp" ? [-1, 0] : e.key === "ArrowRight" ? [0, 1] : e.key === "ArrowLeft" ? [0, -1] : [0, 0];
    if (!dr && !dc) return;
    e.preventDefault();
    tableRef.current?.querySelector<HTMLElement>(`[data-r="${r + dr}"][data-c="${c + dc}"]`)?.focus();
  };

  const openCell = (e: React.MouseEvent<HTMLButtonElement>, s: StaffMonth, date: string) => {
    setNote(markOf(s, date)?.note ?? "");
    setPop({ kind: "cell", userId: s.id, date, rect: e.currentTarget.getBoundingClientRect() });
  };

  const popStaff = pop?.kind === "cell" ? data.staff.find((s) => s.id === pop.userId) : undefined;
  const popMark = pop?.kind === "cell" && popStaff ? markOf(popStaff, pop.date) : undefined;

  return (
    <div>
      {isThisMonth && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6" role="group" aria-label="Today's headcount, click to filter">
          {STATUSES.map((t) => (
            <button
              key={t.status}
              onClick={() => setFilter(filter === t.status ? null : t.status)}
              aria-pressed={filter === t.status}
              className={clsx("rounded-xl px-4 py-3 text-left ring-1 transition hover:shadow-sm focus-visible:outline-2 focus-visible:outline-navy", t.tile, filter === t.status ? "ring-2 ring-navy" : "ring-transparent")}
            >
              <p className="text-2xl font-bold">{counts[t.status] ?? 0}</p>
              <p className="text-[11px] font-bold tracking-wide uppercase">{t.label.split(" /")[0]} today</p>
            </button>
          ))}
          <button
            onClick={() => setFilter(filter === "UNMARKED" ? null : "UNMARKED")}
            aria-pressed={filter === "UNMARKED"}
            className={clsx("rounded-xl bg-bg-light px-4 py-3 text-left text-muted ring-1 transition hover:shadow-sm focus-visible:outline-2 focus-visible:outline-navy", filter === "UNMARKED" ? "ring-2 ring-navy" : "ring-line")}
          >
            <p className="text-2xl font-bold">{counts.UNMARKED ?? 0}</p>
            <p className="text-[11px] font-bold tracking-wide uppercase">Not marked</p>
          </button>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="relative">
          <span className="sr-only">Find a staff member</span>
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find staff" className="field w-52 pl-8" />
        </label>
        {filter && isThisMonth && (
          <button onClick={() => setFilter(null)} className="inline-flex items-center gap-1 rounded-full bg-navy px-3 py-1 text-[12px] font-semibold text-white">
            Showing {filter === "UNMARKED" ? "not marked" : BY_STATUS[filter].label.split(" /")[0].toLowerCase()} today <X className="h-3 w-3" />
          </button>
        )}
        <ul className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted" aria-label="Legend">
          {STATUSES.map((s) => (
            <li key={s.status} className="flex items-center gap-1.5">
              <span className={clsx("grid h-5 w-5 place-items-center rounded text-[10px] font-bold", s.cell)}>{s.letter}</span>
              {s.label}
            </li>
          ))}
        </ul>
        <button onClick={exportCsv} className="btn-ghost" title="Download this month as a spreadsheet">
          <Download className="h-4 w-4" /> CSV
        </button>
      </div>

      <div className="card overflow-x-auto" onKeyDown={onGridKey}>
        <table ref={tableRef} className="text-left text-[12px]">
          <thead className="border-b border-line bg-bg-light/60">
            <tr>
              <th className="sticky left-0 z-10 min-w-[210px] bg-bg-light px-3 py-2 text-[11px] font-bold tracking-wide text-muted uppercase">Staff</th>
              {days.map((d) => {
                const date = ymd(d);
                const wd = weekdayOf(date);
                const isToday = date === today;
                return (
                  <th key={d} data-today={isToday ? "" : undefined} className={clsx("w-9 px-0 py-1 text-center", wd === 0 && "bg-slate-100", isToday && "bg-gold-pale")}>
                    <button
                      onClick={(e) => setPop({ kind: "day", date, rect: e.currentTarget.getBoundingClientRect() })}
                      aria-label={`${WEEKDAYS_LONG[wd]} ${d}: mark everyone`}
                      title={`${WEEKDAYS_LONG[wd]} ${d}: mark everyone`}
                      className="mx-auto block w-9 rounded py-0.5 hover:bg-white/70 focus-visible:outline-2 focus-visible:outline-navy"
                    >
                      <span className={clsx("block text-[9px] font-bold tracking-wide uppercase", wd === 0 ? "text-red-500" : "text-muted")}>{WEEKDAYS[wd]}</span>
                      <span className={clsx("block text-[12px] font-bold", isToday ? "text-navy" : "text-ink")}>{d}</span>
                    </button>
                  </th>
                );
              })}
              <th className="px-3 py-2 text-[11px] font-bold tracking-wide text-muted uppercase">Month</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((s, r) => {
              const pct = attendancePercent(s);
              return (
                <tr key={s.id} className="border-b border-line/70 last:border-0">
                  <td className="sticky left-0 z-10 bg-white px-3 py-2 whitespace-nowrap">
                    <div className="flex items-center gap-2.5">
                      <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-navy/10 text-[11px] font-bold text-navy">{initials(s.name)}</span>
                      <div className="min-w-0">
                        <p className="font-semibold text-navy">{s.name}</p>
                        <p className="text-[11px] text-muted">{s.designation ?? "—"}</p>
                      </div>
                    </div>
                  </td>
                  {days.map((d, c) => {
                    const date = ymd(d);
                    const entry = markOf(s, date);
                    const future = isFutureDay(date);
                    const wd = weekdayOf(date);
                    const spec = entry ? BY_STATUS[entry.status] : null;
                    return (
                      <td key={d} className={clsx("p-0.5 text-center", wd === 0 && "bg-slate-50", date === today && "bg-gold-pale/50")}>
                        <button
                          data-r={r}
                          data-c={c}
                          disabled={future || busy}
                          onClick={(e) => openCell(e, s, date)}
                          aria-label={`${s.name}, ${prettyDay(date)}: ${spec ? spec.label : "not marked"}${entry?.note ? `, note: ${entry.note}` : ""}`}
                          title={[entry?.note, entry?.checkInAt && `In ${timeOf(entry.checkInAt)}${entry.checkOutAt ? ` · Out ${timeOf(entry.checkOutAt)}` : " · not out"}`, entry && entry.lateMin > 0 && `${entry.lateMin} min late`, entry && entry.earlyOutMin > 0 && `${entry.earlyOutMin} min early`].filter(Boolean).join(" · ") || undefined}
                          className={clsx(
                            "relative h-7 w-8 rounded text-[10px] font-bold transition focus-visible:outline-2 focus-visible:outline-navy",
                            spec ? spec.cell : "bg-bg-light text-muted/50 hover:bg-slate-200",
                            future && "cursor-not-allowed opacity-30",
                          )}
                        >
                          {spec ? spec.letter : "·"}
                          {entry?.note && <span aria-hidden className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-navy/60" />}
                        </button>
                      </td>
                    );
                  })}
                  <td className="px-3 py-2 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-navy">{s.worked}</span>
                      <span className="text-[11px] text-muted">P{s.present} H{s.halfDays} L{s.leave} A{s.absent}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted" title="Hours between check-in and check-out, and how often the person was late">
                      {hours(s.timing.totalMin)}
                      {s.timing.lateDays > 0 && <span className="ml-1.5 font-semibold text-amber-700">{s.timing.lateDays} late</span>}
                      {s.unpaidLeave > 0 && <span className="ml-1.5 font-semibold text-red-700" title={`Only ${data.paidLeavesPerMonth} leaves a month are paid`}>{s.unpaidLeave} unpaid leave</span>}
                    </p>
                    {pct !== null && (
                      <div className="mt-1 flex items-center gap-1.5" title={`${pct}% of working days`}>
                        <span className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200">
                          <span className={clsx("block h-full rounded-full", pct >= 85 ? "bg-emerald-500" : pct >= 65 ? "bg-amber-500" : "bg-red-500")} style={{ width: `${pct}%` }} />
                        </span>
                        <span className="text-[11px] font-semibold text-muted">{pct}%</span>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
            {!visible.length && (
              <tr>
                <td colSpan={days.length + 2} className="px-4 py-10 text-center text-[13px] text-muted">No staff match.</td>
              </tr>
            )}
          </tbody>
          <tfoot className="border-t border-line bg-bg-light/60">
            <tr>
              <th className="sticky left-0 z-10 bg-bg-light px-3 py-2 text-[11px] font-bold tracking-wide text-muted uppercase">In office</th>
              {days.map((d) => (
                <td key={d} className={clsx("px-0 py-2 text-center text-[11px] font-bold", weekdayOf(ymd(d)) === 0 ? "text-slate-400" : "text-navy")}>
                  {isFutureDay(ymd(d)) ? "" : perDay(ymd(d))}
                </td>
              ))}
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="mt-3 text-[12px] text-muted">
        Click a day to mark one person, or a date at the top to mark everyone who has no mark yet. Arrow keys move around the grid. A dot in a cell means it has a note. Future dates cannot be marked.
      </p>

      {pop?.kind === "cell" && popStaff && (
        <Popover rect={pop.rect} onClose={() => setPop(null)} label={`Mark ${popStaff.name}, ${prettyDay(pop.date)}`}>
          <p className="text-[13px] font-bold text-navy">{popStaff.name}</p>
          <p className="mb-2 text-[12px] text-muted">{prettyDay(pop.date)}</p>
          {!popMark || popMark.status === "PRESENT" || popMark.status === "HALF_DAY" || popMark.checkInAt ? (
            <div className="mb-2 rounded-md bg-bg-light px-2 py-1.5">
              <p className="text-[12px] text-muted">
                {popMark?.workedMin != null ? `${hours(popMark.workedMin)} worked` : popMark?.checkInAt ? "Not checked out yet" : "No times logged"}
                {popMark && popMark.lateMin > 0 && <span className="ml-1.5 font-semibold text-amber-700">{popMark.lateMin} min late</span>}
                {popMark && popMark.earlyOutMin > 0 && <span className="ml-1.5 font-semibold text-amber-700">{popMark.earlyOutMin} min early</span>}
              </p>
              <TimesEditor key={`${pop.userId}-${pop.date}-${popMark?.checkInAt}-${popMark?.checkOutAt}`} compact userId={pop.userId} date={pop.date} checkInAt={popMark?.checkInAt} checkOutAt={popMark?.checkOutAt} busy={busy} onSave={onTimes} />
            </div>
          ) : null}
          <div className="grid grid-cols-1 gap-1">
            {STATUSES.map((st) => (
              <button
                key={st.status}
                onClick={() => {
                  onMark({ userId: pop.userId, date: pop.date, status: st.status, note: note.trim() || undefined });
                  setPop(null);
                }}
                className={clsx("flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] font-semibold hover:bg-bg-light focus-visible:outline-2 focus-visible:outline-navy", popMark?.status === st.status && "bg-bg-light")}
              >
                <span className={clsx("grid h-6 w-6 place-items-center rounded text-[11px] font-bold", st.cell)}>{st.letter}</span>
                {st.label}
                {popMark?.status === st.status && <Check className="ml-auto h-4 w-4 text-navy" />}
              </button>
            ))}
          </div>
          <label className="mt-2 block text-[11px] font-bold tracking-wide text-muted uppercase">
            Note (optional)
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. client visit, sick" className="field mt-1 w-full normal-case" />
          </label>
        </Popover>
      )}

      {pop?.kind === "day" && (
        <Popover rect={pop.rect} onClose={() => setPop(null)} label={`Mark everyone, ${prettyDay(pop.date)}`}>
          <p className="text-[13px] font-bold text-navy">{prettyDay(pop.date)}</p>
          <p className="mb-2 text-[12px] text-muted">{isFutureDay(pop.date) ? "A future day cannot be marked." : "Marks everyone who has no mark yet. Marks already set are kept."}</p>
          <div className="grid grid-cols-1 gap-1">
            {STATUSES.map((st) => (
              <button
                key={st.status}
                disabled={isFutureDay(pop.date) || busy}
                onClick={() => {
                  onBulk({ date: pop.date, status: st.status });
                  setPop(null);
                }}
                className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] font-semibold hover:bg-bg-light focus-visible:outline-2 focus-visible:outline-navy disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span className={clsx("grid h-6 w-6 place-items-center rounded text-[11px] font-bold", st.cell)}>{st.letter}</span>
                Everyone {st.label.split(" /")[0].toLowerCase()}
              </button>
            ))}
          </div>
          {busy && <Loader2 className="mt-2 h-4 w-4 animate-spin text-muted" />}
        </Popover>
      )}
    </div>
  );
}
