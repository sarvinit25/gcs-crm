import { BadRequestException } from "@nestjs/common";
import { TimeCorrectionService } from "./time-correction.service";

const staff = { id: "u1", name: "Asha", role: "ADVISOR" } as never;
const admin = { id: "a1", name: "Super Admin", role: "ADMIN" } as never;
const inDays = (n: number) => new Date(Date.now() + 330 * 60_000 + n * 86_400_000).toISOString().slice(0, 10);

function build(opts: { waiting?: unknown; row?: unknown } = {}) {
  const timeCorrectionRequest = {
    findFirst: jest.fn(async () => opts.waiting ?? null),
    create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "C1", ...data })),
    findUnique: jest.fn(async () => opts.row ?? null),
    update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "C1", ...data })),
  };
  const attendance = { setTimes: jest.fn() };
  const audit = { record: jest.fn() };
  return { svc: new TimeCorrectionService({ timeCorrectionRequest } as never, audit as never, attendance as never), timeCorrectionRequest, attendance };
}

describe("asking for a time correction", () => {
  it("sends a request for today that waits for the Super Admin", async () => {
    const { svc, timeCorrectionRequest } = build();
    await svc.request(staff, { from: "10:00", to: "18:30", reason: "Tapped check out by mistake" });
    expect(timeCorrectionRequest.create).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: "u1", fromTime: "10:00", toTime: "18:30" }) });
  });
  it("refuses a To time that is not after From, a future day, an old day and a second request for the same day", async () => {
    await expect(build().svc.request(staff, { from: "18:00", to: "10:00", reason: "mistake" })).rejects.toThrow(BadRequestException);
    await expect(build().svc.request(staff, { date: inDays(1), from: "10:00", to: "18:00", reason: "mistake" })).rejects.toThrow(/future/);
    await expect(build().svc.request(staff, { date: inDays(-10), from: "10:00", to: "18:00", reason: "mistake" })).rejects.toThrow(/days back/);
    await expect(build({ waiting: { id: "x" } }).svc.request(staff, { from: "10:00", to: "18:00", reason: "mistake" })).rejects.toThrow(/already/);
  });
});

describe("deciding on a time correction", () => {
  const row = { id: "C1", userId: "u1", date: new Date("2026-12-04"), fromTime: "10:00", toTime: "18:30", status: "PENDING", user: { id: "u1", name: "Asha" } };
  it("approving sets the In and Out times on that day", async () => {
    const { svc, attendance, timeCorrectionRequest } = build({ row });
    await svc.decide(admin, "C1", "APPROVE", "ok");
    expect(attendance.setTimes).toHaveBeenCalledWith({ userId: "u1", date: "2026-12-04", checkIn: "10:00", checkOut: "18:30" }, admin, undefined);
    expect(timeCorrectionRequest.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "APPROVED" }) }));
  });
  it("rejecting changes no times", async () => {
    const { svc, attendance } = build({ row });
    await svc.decide(admin, "C1", "REJECT", undefined);
    expect(attendance.setTimes).not.toHaveBeenCalled();
  });
  it("cannot decide twice", async () => {
    await expect(build({ row: { ...row, status: "APPROVED" } }).svc.decide(admin, "C1", "APPROVE", undefined)).rejects.toThrow(/already/);
  });
});
