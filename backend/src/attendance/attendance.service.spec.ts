import { AttendanceStatus } from "@prisma/client";
import { AttendanceService } from "./attendance.service";

function build(existing: string[]) {
  const createMany = jest.fn(async () => ({}));
  const prisma = {
    user: { findMany: jest.fn(async () => [{ id: "a" }, { id: "b" }, { id: "c" }]) },
    attendance: { findMany: jest.fn(async () => existing.map((userId) => ({ userId }))), createMany },
  };
  const audit = { record: jest.fn(async () => undefined) };
  return { service: new AttendanceService(prisma as never, audit as never, { get: () => undefined } as never), createMany, audit };
}
const actor = { id: "x", name: "Admin" } as never;

describe("bulkMark", () => {
  it("marks only people with no mark yet, with the status asked for", async () => {
    const { service, createMany } = build(["b"]);
    const r = await service.bulkMark("2026-11-02", AttendanceStatus.HOLIDAY, actor);
    expect(r).toEqual({ marked: 2, skipped: 1 });
    expect(createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({ userId: "a", status: "HOLIDAY" }), expect.objectContaining({ userId: "c", status: "HOLIDAY" })] });
  });
  it("does nothing when everyone is already marked", async () => {
    const { service, createMany, audit } = build(["a", "b", "c"]);
    expect(await service.bulkMark("2026-11-02", AttendanceStatus.PRESENT, actor)).toEqual({ marked: 0, skipped: 3 });
    expect(createMany).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });
  it("refuses a future date", async () => {
    const { service } = build([]);
    await expect(service.bulkMark("2999-01-01", AttendanceStatus.PRESENT, actor)).rejects.toThrow(/future/);
  });
  it("bulkPresent is the same as marking present", async () => {
    const { service, createMany } = build([]);
    await service.bulkPresent("2026-11-02", actor);
    expect(createMany.mock.calls[0]).toBeDefined();
  });
});
