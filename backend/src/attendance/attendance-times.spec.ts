import { AttendanceService } from "./attendance.service";
import { istTimeToDate } from "./attendance-analysis";

const SETTINGS: Record<string, unknown> = {
  "attendance.workStart": "10:00",
  "attendance.workEnd": "18:30",
  "attendance.graceMinutes": 10,
  "attendance.fullDayHours": 8,
  "attendance.halfDayCutoff": "12:00",
  "attendance.paidLeavesPerMonth": 2,
};

function build(before: Record<string, unknown> | null) {
  let saved: Record<string, unknown> | null = null;
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue({ id: "u", name: "Asha" }) },
    attendance: {
      findUnique: jest.fn().mockResolvedValue(before),
      upsert: jest.fn(({ update }: { update: Record<string, unknown> }) => { saved = update; return Promise.resolve({ id: "r", status: "PRESENT", ...update }); }),
    },
  };
  const audit = { record: jest.fn() };
  const svc = new AttendanceService(prisma as never, audit as never, { get: (k: string) => SETTINGS[k] } as never);
  return { svc, audit, saved: () => saved };
}
const actor = { id: "x", name: "Admin" } as never;
const D = "2026-11-03";

describe("setTimes", () => {
  it("clears a check-out entered by mistake, so the person can check out again, and records it", async () => {
    const { svc, audit, saved } = build({ id: "r", status: "PRESENT", note: null, checkInAt: istTimeToDate(D, "10:00"), checkOutAt: istTimeToDate(D, "11:05") });
    await svc.setTimes({ userId: "u", date: D, checkOut: null }, actor);
    expect(saved()).toMatchObject({ checkOutAt: null });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ changes: { checkOut: { from: "11:05", to: null } } }));
  });

  it("changes the check-out time and keeps the check-in", async () => {
    const { svc, saved } = build({ id: "r", status: "PRESENT", note: null, checkInAt: istTimeToDate(D, "10:00"), checkOutAt: istTimeToDate(D, "11:05") });
    await svc.setTimes({ userId: "u", date: D, checkOut: "18:40" }, actor);
    expect((saved() as { checkOutAt: Date }).checkOutAt.toISOString()).toBe(istTimeToDate(D, "18:40").toISOString());
    expect((saved() as { checkInAt: Date }).checkInAt.toISOString()).toBe(istTimeToDate(D, "10:00").toISOString());
  });

  it("makes a late check-in a half day, and an on-time one present", async () => {
    const late = build({ id: "r", status: "PRESENT", note: null, checkInAt: istTimeToDate(D, "10:00"), checkOutAt: null });
    await late.svc.setTimes({ userId: "u", date: D, checkIn: "12:30" }, actor);
    expect(late.saved()).toMatchObject({ status: "HALF_DAY" });
    const onTime = build(null);
    await onTime.svc.setTimes({ userId: "u", date: D, checkIn: "09:50" }, actor);
    expect(onTime.saved()).toMatchObject({ status: "PRESENT" });
  });

  it("refuses a check-out before the check-in, a check-out with no check-in, and a future date", async () => {
    const { svc } = build({ id: "r", status: "PRESENT", note: null, checkInAt: istTimeToDate(D, "10:00"), checkOutAt: null });
    await expect(svc.setTimes({ userId: "u", date: D, checkOut: "09:00" }, actor)).rejects.toThrow(/after the check-in/);
    await expect(build(null).svc.setTimes({ userId: "u", date: D, checkOut: "18:00" }, actor)).rejects.toThrow(/check-in time before/);
    await expect(svc.setTimes({ userId: "u", date: "2999-01-01", checkIn: "10:00" }, actor)).rejects.toThrow(/future/);
  });
});
