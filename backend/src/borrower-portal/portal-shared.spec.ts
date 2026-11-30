import { BorrowerPortalService } from "./borrower-portal.service";

const file = (portalShared: string[]) => ({
  seq: 1, createdAt: new Date(), status: "REJECTED", portalShared, rejectionReason: "Income too low", bankLoginAt: new Date(), bankReferenceNo: "B1",
  loanProduct: { name: "Home Loan" }, lender: { name: "A Bank" }, owner: null, requestedAmount: 10, tenureMonths: 12,
  sanction: { technicalStatus: "APPROVED", financialStatus: "REJECTED", legalStatus: "PENDING", sanctionedAmount: 5, interestRate: 9, tenureMonths: 12, validTill: null },
  disbursements: [{ type: "FULL", amount: 5, disbursedAt: new Date() }],
});
const view = (shared: string[]) => new BorrowerPortalService({ application: { findUnique: async () => file(shared) } } as never, { applicationNo: () => "GCS-1", get: () => "x" } as never).me("a");

describe("what the customer sees", () => {
  it("shows only the stage and the basics until staff share more", async () => {
    const v = await view([]);
    expect(v).toMatchObject({ status: "REJECTED", lender: null, bankLogin: null, sanction: null, disbursements: [], disbursedTotal: 0, rejectionReason: null });
  });
  it("shows exactly the parts shared", async () => {
    const v = await view(["rejectionReason", "sanctionStatus"]);
    expect(v.rejectionReason).toBe("Income too low");
    expect(v.sanction).toMatchObject({ financialStatus: "REJECTED", sanctionedAmount: null, interestRate: null });
    expect(v.lender).toBeNull();
  });
});
