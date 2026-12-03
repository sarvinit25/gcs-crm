import { payrollFigures, type DayStatus } from "./payroll-calc";

const marks = (o: Record<string, DayStatus>) => new Map(Object.entries(o));

describe("payrollFigures", () => {
  it("pays everything when every working day is present", () => {
    const m = new Map<string, DayStatus>();
    for (let d = 1; d <= 30; d++) m.set(`2026-11-${String(d).padStart(2, "0")}`, "PRESENT");
    const f = payrollFigures(30000, 2026, 11, m, "2026-11-30");
    expect(f.unpaidDays).toBe(0);
    expect(f.lossOfPay).toBe(0);
    expect(f.payableDays).toBe(30);
  });

  it("cuts a day's pay for each absence, half for a half day, and for unmarked past working days", () => {
    // November 2026: 1st is a Sunday. 30,000 / 30 = 1,000 a day.
    const f = payrollFigures(30000, 2026, 11, marks({ "2026-11-02": "ABSENT", "2026-11-03": "HALF_DAY", "2026-11-04": "LEAVE", "2026-11-05": "HOLIDAY" }), "2026-11-06");
    expect(f.absent).toBe(1);
    expect(f.halfDays).toBe(1);
    expect(f.unmarked).toBe(1); // the 6th; the 1st is a Sunday
    expect(f.unpaidDays).toBe(2.5);
    expect(f.lossOfPay).toBe(2500);
  });

  it("pays leave up to the allowance and cuts the rest", () => {
    const m = marks({ "2026-11-02": "LEAVE", "2026-11-03": "LEAVE", "2026-11-04": "LEAVE", "2026-11-05": "LEAVE" });
    const f = payrollFigures(30000, 2026, 11, m, "2026-11-05", 2);
    expect(f.leave).toBe(4);
    expect(f.paidLeave).toBe(2);
    expect(f.unpaidLeave).toBe(2);
    expect(f.lossOfPay).toBe(2000);
    expect(payrollFigures(30000, 2026, 11, m, "2026-11-05", 4).lossOfPay).toBe(0);
  });

  it("does not count days that have not happened yet, or Sundays", () => {
    const f = payrollFigures(31000, 2026, 12, marks({}), "2026-12-02");
    expect(f.unmarked).toBe(2); // 1 and 2 Dec, both weekdays
    expect(f.lossOfPay).toBe(2000);
  });

  it("never cuts more than the salary", () => {
    const m = new Map<string, DayStatus>();
    for (let d = 1; d <= 30; d++) m.set(`2026-11-${String(d).padStart(2, "0")}`, "ABSENT");
    expect(payrollFigures(1000, 2026, 11, m, "2026-11-30").lossOfPay).toBe(1000);
  });
});
