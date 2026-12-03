export type DayStatus = "PRESENT" | "ABSENT" | "LEAVE" | "HALF_DAY" | "HOLIDAY";

export type PayrollFigures = {
  daysInMonth: number;
  present: number;
  halfDays: number;
  /** All leave days in the month; the first few (the paid-leave allowance) are paid, the rest cut. */
  leave: number;
  paidLeave: number;
  unpaidLeave: number;
  holidays: number;
  sundays: number;
  absent: number;
  /** Past working days nobody marked. They are cut like an absence, and shown so they can be fixed first. */
  unmarked: number;
  unpaidDays: number;
  payableDays: number;
  perDay: number;
  lossOfPay: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * One month's pay from attendance. Pay is cut for absent days, half of a day for a half day, and for past working days nobody marked.
 * Sundays and holidays are paid, and so are days that have not happened yet. Leave is paid up to `paidLeaves` days in the month and cut after that.
 * The day rate is salary / days in the month.
 * @param marks date (YYYY-MM-DD) to status; @param today the India date, so later days are not counted against anyone.
 */
export function payrollFigures(salary: number, year: number, month: number, marks: Map<string, DayStatus>, today: string, paidLeaves = 2): PayrollFigures {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const f = { present: 0, halfDays: 0, leave: 0, holidays: 0, sundays: 0, absent: 0, unmarked: 0 };
  for (let d = 1; d <= daysInMonth; d++) {
    const date = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const sunday = new Date(`${date}T00:00:00Z`).getUTCDay() === 0;
    const mark = marks.get(date);
    if (mark === "PRESENT") f.present++;
    else if (mark === "HALF_DAY") f.halfDays++;
    else if (mark === "LEAVE") f.leave++;
    else if (mark === "HOLIDAY") f.holidays++;
    else if (mark === "ABSENT") f.absent++;
    else if (sunday) f.sundays++;
    else if (date <= today) f.unmarked++;
  }
  const unpaidLeave = Math.max(0, f.leave - paidLeaves);
  const unpaidDays = f.absent + f.unmarked + f.halfDays * 0.5 + unpaidLeave;
  const perDay = daysInMonth > 0 ? salary / daysInMonth : 0;
  return { daysInMonth, ...f, paidLeave: f.leave - unpaidLeave, unpaidLeave, unpaidDays, payableDays: daysInMonth - unpaidDays, perDay: r2(perDay), lossOfPay: Math.min(r2(salary), r2(perDay * unpaidDays)) };
}
