import { daysLeft, INACTIVE_DAYS, removalDate } from "./lender-retention";
import { LenderRetentionService } from "./lender-retention.service";

const now = new Date("2026-12-20T10:00:00Z");

describe("days left for a switched-off lender", () => {
  it("counts down from 15 and never goes below zero", () => {
    expect(INACTIVE_DAYS).toBe(15);
    expect(daysLeft(now, now)).toBe(15);
    expect(daysLeft(new Date("2026-12-19T10:00:00Z"), now)).toBe(14);
    expect(daysLeft(new Date("2026-12-06T10:00:00Z"), now)).toBe(1);
    expect(daysLeft(new Date("2026-12-05T11:00:00Z"), now)).toBe(0);
    // 8 pm UTC on the 5th is already the 6th in India, so it goes on the 21st there.
    expect(daysLeft(new Date("2026-12-05T20:00:00Z"), now)).toBe(1);
    expect(daysLeft(new Date("2026-12-21T00:00:00Z"), now)).toBe(15);
    expect(daysLeft(new Date("2026-01-01T00:00:00Z"), now)).toBe(0);
    expect(removalDate(new Date("2026-12-05T10:00:00Z"))).toEqual(now);
  });
});

describe("LenderRetentionService", () => {
  const counts = { policies: 2, contacts: 1, codes: 0, branches: 0 };
  const setup = (records: { files?: string[]; outcomes?: string[]; flyers?: string[] } = {}, changed = 1) => {
    const prisma = {
      lender: {
        updateMany: jest.fn().mockResolvedValue({ count: changed }),
        deleteMany: jest.fn().mockResolvedValue({ count: changed }),
        findMany: jest.fn().mockResolvedValue([{ id: "a", name: "Old duplicate", _count: counts }, { id: "b", name: "Has a file", _count: counts }]),
      },
      application: { findMany: jest.fn().mockResolvedValue((records.files ?? []).map((lenderId) => ({ lenderId }))) },
      caseOutcome: { findMany: jest.fn().mockResolvedValue((records.outcomes ?? []).map((lenderId) => ({ lenderId }))) },
      lenderOffer: { findMany: jest.fn().mockResolvedValue((records.flyers ?? []).map((appliedLenderId) => ({ appliedLenderId }))) },
    };
    const audit = { record: jest.fn() };
    return { prisma, audit, service: new LenderRetentionService(prisma as never, audit as never) };
  };

  it("only looks at lenders that have been inactive for the full 15 days", async () => {
    const { prisma, service } = setup();
    await service.tick(now);
    expect(prisma.lender.findMany.mock.calls[0][0].where).toEqual({ active: false, hiddenAt: null, inactiveSince: { lte: new Date("2026-12-05T10:00:00Z") } });
  });

  it("deletes a lender nothing refers to, and only hides one with records", async () => {
    const { prisma, audit, service } = setup({ files: ["b"] });
    expect(await service.tick(now)).toEqual({ deleted: 1, hidden: 1 });
    expect(prisma.lender.deleteMany).toHaveBeenCalledTimes(1);
    expect(prisma.lender.deleteMany).toHaveBeenCalledWith({ where: { id: "a", active: false, hiddenAt: null, applications: { none: {} } } });
    expect(prisma.lender.updateMany).toHaveBeenCalledWith({ where: { id: "b", active: false, hiddenAt: null }, data: { hiddenAt: now, isPublic: false } });
    expect(audit.record).toHaveBeenCalledTimes(2);
  });

  it("keeps a lender that only a case outcome or a flyer refers to", async () => {
    const { prisma, service } = setup({ outcomes: ["a"], flyers: ["b"] });
    expect(await service.tick(now)).toEqual({ deleted: 0, hidden: 2 });
    expect(prisma.lender.deleteMany).not.toHaveBeenCalled();
  });

  it("records nothing when the lender was switched back on in the meantime", async () => {
    const { audit, service } = setup({}, 0);
    expect(await service.tick(now)).toEqual({ deleted: 0, hidden: 0 });
    expect(audit.record).not.toHaveBeenCalled();
  });
});
