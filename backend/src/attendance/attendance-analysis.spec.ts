import { analyseDay, hhmm, istTimeToDate, type Rules } from "./attendance-analysis";

const rules: Rules = { workStart: "10:00", workEnd: "18:30", graceMinutes: 10, fullDayHours: 8 };
// 10:25 IST is 04:55 UTC
const at = (ymd: string, t: string) => istTimeToDate(ymd, t);

describe("istTimeToDate", () => {
  it("turns an India clock time into the right moment", () => {
    expect(istTimeToDate("2026-12-03", "10:25").toISOString()).toBe("2026-12-03T04:55:00.000Z");
    expect(istTimeToDate("2026-12-03", "00:10").toISOString()).toBe("2026-12-02T18:40:00.000Z");
  });
});

describe("analyseDay", () => {
  it("is on time within the grace, late after it", () => {
    expect(analyseDay({ status: "PRESENT", checkInAt: at("2026-12-03", "10:10") }, rules).lateMin).toBe(0);
    expect(analyseDay({ status: "PRESENT", checkInAt: at("2026-12-03", "10:25") }, rules).lateMin).toBe(15);
  });
  it("works out hours, early leaving and short days", () => {
    const a = analyseDay({ status: "PRESENT", checkInAt: at("2026-12-03", "10:00"), checkOutAt: at("2026-12-03", "17:30") }, rules);
    expect(a.workedMin).toBe(450);
    expect(a.earlyOutMin).toBe(60);
    expect(a.short).toBe(true);
    const full = analyseDay({ status: "PRESENT", checkInAt: at("2026-12-03", "09:30"), checkOutAt: at("2026-12-03", "18:45") }, rules);
    expect(full.short).toBe(false);
    expect(full.earlyOutMin).toBe(0);
  });
  it("ignores times on days that are not worked and a check-out before the check-in", () => {
    expect(analyseDay({ status: "LEAVE", checkInAt: at("2026-12-03", "12:00") }, rules).lateMin).toBe(0);
    expect(analyseDay({ status: "PRESENT", checkInAt: at("2026-12-03", "12:00"), checkOutAt: at("2026-12-03", "11:00") }, rules).workedMin).toBeNull();
  });
  it("formats minutes as a clock time", () => {
    expect(hhmm(605)).toBe("10:05");
  });
});
