import { Prisma } from "@prisma/client";
import { blockingLinks, KEEP, REVIEW, WIPE } from "./classify";

const models = Prisma.dmmf.datamodel.models;

describe("the go-live clean-up lists", () => {
  it("decide about every table, once", () => {
    const all = [...KEEP, ...WIPE, ...REVIEW];
    expect(new Set(all).size).toBe(all.length);
    expect(models.map((m) => m.name).filter((n) => !all.includes(n))).toEqual([]);
    expect(all.filter((n) => !models.some((m) => m.name === n))).toEqual([]);
  });

  it("never clear a table that a kept table depends on", () => {
    expect(blockingLinks(models as never, WIPE)).toEqual([]);
  });

  it("keep the people who log in and the lenders", () => {
    for (const k of ["User", "Lender", "LoanProduct", "Setting", "SourcingPartner"]) expect(KEEP).toContain(k);
    for (const w of ["Lead", "Application", "Commission", "Invoice", "Attendance"]) expect(WIPE).toContain(w);
  });
});
