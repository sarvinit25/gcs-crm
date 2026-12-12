import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/api";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pad = (n: number) => String(n).padStart(2, "0");
/** "2026-12-05" → "5 Dec 2026". */
export const dayLabel = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]!.slice(0, 3)} ${d.slice(0, 4)}`;

/** A calendar for choosing one or more follow-up days; each day shows how many leads are due on it. */
export function FollowUpDates({ value, onChange, open, onOpen }: { value: string[]; onChange: (days: string[]) => void; open: boolean; onOpen: (open: boolean) => void }) {
  const today = new Date();
  const [shown, setShown] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const month = `${shown.y}-${pad(shown.m + 1)}`;
  const counts = useQuery({ queryKey: ["leads", "follow-up-days", month], queryFn: () => api<Record<string, number>>(`/leads/follow-up-days?month=${month}`), enabled: open });
  const step = (by: number) => {
    const d = new Date(shown.y, shown.m + by, 1);
    setShown({ y: d.getFullYear(), m: d.getMonth() });
  };
  const blanks = (new Date(shown.y, shown.m, 1).getDay() + 6) % 7; // weeks start on Monday
  const length = new Date(shown.y, shown.m + 1, 0).getDate();
  // the old calling sheet's dates go back to 2017
  const years = Array.from({ length: today.getFullYear() + 5 - 2017 }, (_, i) => 2017 + i);
  const toggle = (day: string) => onChange(value.includes(day) ? value.filter((d) => d !== day) : [...value, day].sort().slice(0, 62));

  return (
    <div className="relative">
      <button type="button" onClick={() => onOpen(!open)} className={clsx("btn-ghost", value.length > 0 && "border-navy/40 bg-navy/5")}>
        <CalendarDays className="h-4 w-4" />
        Follow-up date{value.length > 0 && ` (${value.length})`}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => onOpen(false)} />
          <div role="dialog" aria-label="Choose follow-up dates" className="fixed inset-x-3 top-24 z-40 mx-auto max-w-[20rem] rounded-xl border border-line bg-white p-3 shadow-xl sm:absolute sm:inset-x-auto sm:top-full sm:left-0 sm:mt-2 sm:w-[20rem]">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => step(-1)} className="btn-ghost px-2" aria-label="Previous month"><ChevronLeft className="h-4 w-4" /></button>
              <select value={shown.m} onChange={(e) => setShown({ ...shown, m: Number(e.target.value) })} className="field min-w-0 flex-1" aria-label="Month">
                {MONTHS.map((name, i) => <option key={name} value={i}>{name}</option>)}
              </select>
              <select value={shown.y} onChange={(e) => setShown({ ...shown, y: Number(e.target.value) })} className="field w-24" aria-label="Year">
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
              <button type="button" onClick={() => step(1)} className="btn-ghost px-2" aria-label="Next month"><ChevronRight className="h-4 w-4" /></button>
            </div>
            <div className="mt-2 grid grid-cols-7 gap-1 text-center">
              {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => <span key={d} className="text-[11px] font-bold text-muted">{d}</span>)}
              {Array.from({ length: blanks }, (_, i) => <span key={`b${i}`} />)}
              {Array.from({ length }, (_, i) => {
                const day = `${month}-${pad(i + 1)}`;
                const on = value.includes(day);
                const n = counts.data?.[day];
                return (
                  <button key={day} type="button" aria-pressed={on} aria-label={`${dayLabel(day)}${n ? `, ${n} follow-ups` : ""}`} onClick={() => toggle(day)} className={clsx("flex h-11 flex-col items-center justify-center rounded-lg border text-[13px] font-semibold", on ? "border-navy bg-navy text-white" : "border-transparent text-navy hover:border-navy/40")}>
                    {i + 1}
                    <span className={clsx("text-[10px] leading-none font-normal", on ? "text-white/80" : "text-muted")}>{n ?? "\u00a0"}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[12px] text-muted">Tap one or more dates. The small number is the leads due that day.</p>
            <div className="mt-2 flex justify-between">
              <button type="button" onClick={() => onChange([])} disabled={!value.length} className="btn-ghost">Clear</button>
              <button type="button" onClick={() => onOpen(false)} className="btn-primary">Done</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
