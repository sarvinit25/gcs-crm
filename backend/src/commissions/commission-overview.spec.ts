import { commissionOverview, type OverviewRow } from "./commission-overview";

const now = new Date("2026-11-30T00:00:00Z");
const app = (n: string) => ({ id: n, applicationNo: n, applicant: "A", loan: "Home Loan", lender: { id: "hdfc", name: "HDFC" } });
const partner = { id: "p1", name: "Partner One", bankName: "SBI", accountNumber: "123456789012", ifsc: "SBIN0000001" };

const rows: OverviewRow[] = [
  { id: "d1", amount: "1000000", disbursedAt: new Date("2026-11-20"), application: app("A1"), expected: { rate: 0.5, from: "sanction" }, commission: null },
  {
    id: "d2", amount: "2000000", disbursedAt: new Date("2026-11-01"), application: app("A2"), expected: null,
    commission: {
      id: "c2", status: "PARTIAL", grossAmount: "20000", receivedAmount: "5000", claimedAt: new Date("2026-11-10"),
      extras: [{ amount: "1000", status: "PENDING" }],
      splits: [{ id: "s1", amount: "4000", sharePercent: "20", status: "PENDING", stakeholderRole: "RO", user: null, sourcingPartner: partner }],
    },
  },
  {
    id: "d3", amount: "500000", disbursedAt: new Date("2026-10-01"), application: app("A3"), expected: null,
    commission: {
      id: "c3", status: "PAID", grossAmount: "5000", receivedAmount: null, claimedAt: null, extras: [],
      splits: [
        { id: "s2", amount: "1000", sharePercent: "20", status: "PENDING", stakeholderRole: null, user: null, sourcingPartner: partner },
        { id: "s3", amount: "500", sharePercent: "10", status: "PAID", stakeholderRole: null, user: { id: "u1", name: "Staff" }, sourcingPartner: null },
      ],
    },
  },
];

describe("the commission overview", () => {
  const o = commissionOverview(rows, now);
  it("adds up what is earned, owed and still to be recorded", () => {
    expect(o.totals).toMatchObject({ disbursed: 3500000, commission: 25000, received: 10000, outstanding: 15000, unrecordedCount: 1, unrecordedExpected: 5000, extras: 1000, extrasDue: 1000, payouts: 5500, payoutsPaid: 500, payoutsDue: 5000, net: 20500 });
    expect(o.unrecorded[0]).toMatchObject({ disbursementId: "d1", expected: 5000, days: 10 });
  });
  it("shows each lender's balance and how old the oldest claim is", () => {
    expect(o.lenders).toEqual([expect.objectContaining({ name: "HDFC", cases: 3, outstanding: 15000, unrecorded: 1, oldestClaimDays: 20 })]);
  });
  it("groups payouts by person, marks what the lender has funded, and masks the account", () => {
    const p = o.payees[0]!;
    expect(p).toMatchObject({ name: "Partner One", due: 5000, ready: 1000, paid: 0, bank: "SBI · A/c ••••9012 · SBIN0000001" });
    expect(JSON.stringify(o)).not.toContain("123456789012");
    expect(o.payees[1]).toMatchObject({ name: "Staff", kind: "staff", paid: 500, due: 0 });
  });
});
