export type Rules = { workStart: string; workEnd: string; graceMinutes: number; fullDayHours: number };

export type DayAnalysis = {
  /** Minutes after midnight, India time, of the check-in and the check-out. */
  inMin: number | null;
  outMin: number | null;
  /** Minutes between check-in and check-out; null until both exist. */
  workedMin: number | null;
  /** Minutes past the start time plus the grace; 0 when on time. */
  lateMin: number;
  /** Minutes before the end of the workday that the person left; 0 when they stayed to the end. */
  earlyOutMin: number;
  /** Checked out, but with fewer hours than a full day. */
  short: boolean;
};

export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h! * 60 + m!;
};

/** Minutes after midnight, India time. */
export const istMinuteOfDay = (d: Date) => {
  const s = new Date(d.getTime() + 330 * 60_000);
  return s.getUTCHours() * 60 + s.getUTCMinutes();
};

/** "09:05" for minutes after midnight. */
export const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** The moment a clock time on an India date is, as a Date. */
export function istTimeToDate(ymd: string, time: string): Date {
  const [y, mo, d] = ymd.slice(0, 10).split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  return new Date(Date.UTC(y!, mo! - 1, d!, h!, mi!) - 330 * 60_000);
}

/** What the times on one day say: whether the person was late, left early, how long they worked. */
export function analyseDay(rec: { status: string; checkInAt?: Date | null; checkOutAt?: Date | null }, rules: Rules): DayAnalysis {
  const counted = rec.status === "PRESENT" || rec.status === "HALF_DAY";
  const inMin = rec.checkInAt ? istMinuteOfDay(rec.checkInAt) : null;
  const outMin = rec.checkOutAt ? istMinuteOfDay(rec.checkOutAt) : null;
  const worked = rec.checkInAt && rec.checkOutAt && rec.checkOutAt > rec.checkInAt ? Math.round((rec.checkOutAt.getTime() - rec.checkInAt.getTime()) / 60_000) : null;
  return {
    inMin,
    outMin,
    workedMin: worked,
    lateMin: counted && inMin !== null ? Math.max(0, inMin - (toMinutes(rules.workStart) + rules.graceMinutes)) : 0,
    earlyOutMin: rec.status === "PRESENT" && outMin !== null ? Math.max(0, toMinutes(rules.workEnd) - outMin) : 0,
    short: rec.status === "PRESENT" && worked !== null && worked < rules.fullDayHours * 60,
  };
}
