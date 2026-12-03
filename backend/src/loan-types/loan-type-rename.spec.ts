import { LoanTypesService } from "./loan-types.service";

describe("renaming a loan type", () => {
  it("carries the new name to the loans leads asked for and their answer lines", async () => {
    const calls: Record<string, unknown[]> = { req: [], ans: [] };
    const prisma = {
      loanProduct: {
        findUnique: jest.fn().mockResolvedValue({ id: "p", name: "Car Loan", minAmount: null, maxAmount: null }),
        update: jest.fn().mockResolvedValue({ id: "p", name: "Used Car Loan" }),
      },
      leadRequirement: {
        findMany: jest.fn().mockResolvedValue([{ id: "r1", leadId: "l1" }]),
        update: jest.fn((a: unknown) => { calls.req.push(a); return Promise.resolve({}); }),
      },
      leadAnswer: { updateMany: jest.fn((a: unknown) => { calls.ans.push(a); return Promise.resolve({ count: 1 }); }) },
    };
    const svc = new LoanTypesService(prisma as never, { record: jest.fn() } as never);
    await svc.update("p", { name: "Used Car Loan" } as never, { id: "x", name: "Admin" } as never);
    expect(calls.req[0]).toMatchObject({ data: { productName: "Used Car Loan" } });
    expect(calls.ans[0]).toMatchObject({ where: { leadId: "l1" }, data: { label: "Loan wanted: Used Car Loan" } });
  });
});
