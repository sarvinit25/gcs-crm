import { BadRequestException, NotFoundException } from "@nestjs/common";
import { daysBetween, leaveDays, LeaveService } from "./leave.service";

const staff = { id: "u1", name: "Asha", role: "ADVISOR" } as never;
const admin = { id: "a1", name: "Super Admin", role: "ADMIN" } as never;

/** A date this many days from today in India (the way the service reads "today"). */
const inDays = (n: number) => new Date(Date.now() + 330 * 60_000 + n * 86_400_000).toISOString().slice(0, 10);

function build(opts: { clash?: unknown; row?: unknown; marks?: Record<string, { status: string; checkInAt?: Date | null }> } = {}) {
  const attendance = { findUnique: jest.fn(async ({ where }: { where: { userId_date: { date: Date } } }) => opts.marks?.[where.userId_date.date.toISOString().slice(0, 10)] ?? null), upsert: jest.fn() };
  const leaveRequest = {
    findFirst: jest.fn(async () => opts.clash ?? null),
    create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "L1", ...data })),
    findUnique: jest.fn(async () => opts.row ?? null),
    update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "L1", ...data })),
    findMany: jest.fn(async () => []),
    count: jest.fn(async () => 2),
  };
  const audit = { record: jest.fn() };
  return { svc: new LeaveService({ attendance, leaveRequest } as never, audit as never), attendance, leaveRequest, audit };
}

describe("working out the days of a leave", () => {
  it("lists every day, and leaves Sundays out of the leave", () => {
    expect(daysBetween("2026-12-04", "2026-12-07")).toEqual(["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"]);
    expect(leaveDays("2026-12-04", "2026-12-07")).toEqual(["2026-12-04", "2026-12-05", "2026-12-07"]); // the 6th is a Sunday
  });
});

describe("asking for leave", () => {
  it("saves a request that waits for the Super Admin", async () => {
    const { svc, leaveRequest } = build();
    const r = await svc.request(staff, { from: `${inDays(3)}T00:00:00.000Z`, to: inDays(4), reason: "Family function" });
    expect(r).toMatchObject({ userId: "u1", reason: "Family function" });
    expect(leaveRequest.create).toHaveBeenCalledTimes(1);
  });
  it("refuses a last day before the first, too far back or too far ahead, all Sundays, or an overlap", async () => {
    const { svc } = build();
    await expect(svc.request(staff, { from: inDays(5), to: inDays(4), reason: "x y z" })).rejects.toThrow(/before the first/);
    await expect(svc.request(staff, { from: inDays(-30), to: inDays(-29), reason: "x y z" })).rejects.toThrow(/days back/);
    await expect(svc.request(staff, { from: inDays(200), to: inDays(201), reason: "x y z" })).rejects.toThrow(/four months/);
    await expect(build({ clash: { fromDate: new Date(inDays(3)), toDate: new Date(inDays(4)), status: "PENDING" } }).svc.request(staff, { from: inDays(3), to: inDays(4), reason: "x y z" })).rejects.toThrow(/already have a request waiting/);
    const sunday = Array.from({ length: 8 }, (_, i) => inDays(i + 1)).find((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 0)!;
    await expect(svc.request(staff, { from: sunday, to: sunday, reason: "x y z" })).rejects.toThrow(/Sundays/);
  });
  it("lets a person take back only their own request that is still waiting", async () => {
    const waiting = build();
    waiting.leaveRequest.findFirst.mockResolvedValue({ id: "L1", status: "PENDING" });
    await waiting.svc.cancel(staff, "L1");
    expect(waiting.leaveRequest.update).toHaveBeenCalledWith({ where: { id: "L1" }, data: { status: "CANCELLED" } });
    const done = build();
    done.leaveRequest.findFirst.mockResolvedValue({ id: "L1", status: "APPROVED" });
    await expect(done.svc.cancel(staff, "L1")).rejects.toBeInstanceOf(BadRequestException);
    const none = build();
    await expect(none.svc.cancel(staff, "nope")).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe("the Super Admin deciding", () => {
  const row = { id: "L1", userId: "u1", status: "PENDING", reason: "Wedding", fromDate: new Date("2026-12-04"), toDate: new Date("2026-12-08"), user: { id: "u1", name: "Asha" } };

  it("approving marks each day as leave, skipping the Sunday", async () => {
    const { svc, attendance, leaveRequest } = build({ row });
    const r = await svc.decide(admin, "L1", "APPROVE", "Enjoy", "1.1.1.1");
    expect(r).toMatchObject({ status: "APPROVED", marked: 4, skipped: 0 });
    expect(attendance.upsert.mock.calls.map((c) => (c[0] as { create: { date: Date } }).create.date.toISOString().slice(0, 10))).toEqual(["2026-12-04", "2026-12-05", "2026-12-07", "2026-12-08"]);
    expect(attendance.upsert.mock.calls[0]![0]).toMatchObject({ create: { status: "LEAVE", note: "Leave approved: Wedding" } });
    expect(leaveRequest.update).toHaveBeenCalledWith({ where: { id: "L1" }, data: expect.objectContaining({ status: "APPROVED", decidedById: "a1", decisionNote: "Enjoy", daysMarked: 4 }) });
  });
  it("leaves alone a day the person already worked, or that is a holiday", async () => {
    const { svc, attendance } = build({ row, marks: { "2026-12-04": { status: "PRESENT", checkInAt: new Date() }, "2026-12-05": { status: "HOLIDAY" } } });
    const r = await svc.decide(admin, "L1", "APPROVE", undefined);
    expect(r).toMatchObject({ marked: 2, skipped: 2 });
    expect(attendance.upsert).toHaveBeenCalledTimes(2);
  });
  it("rejecting marks nothing and keeps the reason", async () => {
    const { svc, attendance, leaveRequest, audit } = build({ row });
    const r = await svc.decide(admin, "L1", "REJECT", "Month end rush");
    expect(r).toMatchObject({ status: "REJECTED", marked: 0 });
    expect(attendance.upsert).not.toHaveBeenCalled();
    expect(leaveRequest.update).toHaveBeenCalledWith({ where: { id: "L1" }, data: expect.objectContaining({ status: "REJECTED", decisionNote: "Month end rush", daysMarked: 0 }) });
    expect(audit.record).toHaveBeenCalled();
  });
  it("cannot decide twice, or on a request that is not there", async () => {
    await expect(build({ row: { ...row, status: "APPROVED" } }).svc.decide(admin, "L1", "APPROVE", undefined)).rejects.toThrow(/already approved/);
    await expect(build().svc.decide(admin, "nope", "APPROVE", undefined)).rejects.toBeInstanceOf(NotFoundException);
  });
});
