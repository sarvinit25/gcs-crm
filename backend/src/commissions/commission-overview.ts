// Where the commission money stands: what is not yet recorded, what each lender still owes, and who GCS still has to pay.
// Pure, worked out from the disbursed payouts, so it can be tested without a database.
import { round2 } from "../common/loan-math";

type Money = unknown;
type Status = "PENDING" | "CLAIMED" | "PARTIAL" | "PAID";
type Party = { id: string; name: string } | null;

export type OverviewRow = {
  id: string;
  amount: Money;
  disbursedAt: Date;
  application: {
    id: string;
    applicationNo: string;
    applicant: string | null;
    loan: string | null;
    lender: { id: string; name: string } | null;
  };
  /** The rate GCS expects, and where that figure comes from. */
  expected: { rate: number; from: "sanction" | "lender terms" | "lender default" } | null;
  commission: {
    id: string;
    status: Status;
    grossAmount: Money;
    receivedAmount: Money;
    claimedAt: Date | null;
    extras: { amount: Money; status: Status }[];
    splits: {
      id: string;
      amount: Money;
      tdsAmount?: Money;
      sharePercent: Money;
      status: Status;
      stakeholderRole: string | null;
      payments?: { amount: Money }[];
      user: Party;
      sourcingPartner: (NonNullable<Party> & { bankName?: string | null; accountNumber?: string | null; ifsc?: string | null }) | null;
    }[];
  } | null;
};

const DAY = 86_400_000;
const num = (v: Money) => Number(v ?? 0);
const days = (since: Date, now: Date) => Math.max(0, Math.floor((now.getTime() - since.getTime()) / DAY));

/** What has actually arrived: the amounts recorded, or the whole figure where it was marked received by hand. */
export const receivedOf = (c: { status: Status; grossAmount: Money; receivedAmount: Money }) =>
  c.receivedAmount == null ? (c.status === "PAID" ? num(c.grossAmount) : 0) : num(c.receivedAmount);

/** What has been paid to a person: the part payments recorded, or the whole share where it was marked paid. */
export const paidOf = (s: { status: Status; amount: Money; tdsAmount?: Money; payments?: { amount: Money }[] }) => {
  // A person is paid their share less any TDS GCS holds back.
  const payable = num(s.amount) - num(s.tdsAmount);
  return s.status === "PAID" ? payable : Math.min(payable, (s.payments ?? []).reduce((t, p) => t + num(p.amount), 0));
};

export function commissionOverview(rows: OverviewRow[], now = new Date()) {
  const totals = {
    disbursed: 0,
    cases: rows.length,
    commission: 0,
    received: 0,
    outstanding: 0,
    unrecordedCount: 0,
    unrecordedExpected: 0,
    extras: 0,
    extrasDue: 0,
    payouts: 0,
    payoutsPaid: 0,
    payoutsDue: 0,
    payoutTds: 0,
    net: 0,
  };
  const unrecorded = [];
  type Lender = { id: string | null; name: string; cases: number; disbursed: number; commission: number; received: number; outstanding: number; unrecorded: number; oldestClaimDays: number | null };
  const lenders = new Map<string, Lender>();
  type Line = {
    splitId: string;
    commissionId: string;
    applicationId: string;
    applicationNo: string;
    applicant: string | null;
    role: string | null;
    sharePercent: number;
    amount: number;
    status: Status;
    /** The lender has paid GCS for this case in full. */
    funded: boolean;
  };
  type Payee = { key: string; name: string; kind: "staff" | "partner"; partnerId: string | null; bank: string | null; due: number; ready: number; paid: number; lines: Line[] };
  const payees = new Map<string, Payee>();

  for (const row of rows) {
    const { application: app, commission: c } = row;
    const disbursed = num(row.amount);
    const key = app.lender?.id ?? "none";
    const lender = lenders.get(key) ?? { id: app.lender?.id ?? null, name: app.lender?.name ?? "No lender on the file", cases: 0, disbursed: 0, commission: 0, received: 0, outstanding: 0, unrecorded: 0, oldestClaimDays: null };
    lenders.set(key, lender);
    lender.cases += 1;
    lender.disbursed += disbursed;
    totals.disbursed += disbursed;

    if (!c) {
      const expected = row.expected ? round2((disbursed * row.expected.rate) / 100) : null;
      totals.unrecordedCount += 1;
      totals.unrecordedExpected += expected ?? 0;
      lender.unrecorded += 1;
      unrecorded.push({
        disbursementId: row.id,
        amount: disbursed,
        disbursedAt: row.disbursedAt,
        days: days(row.disbursedAt, now),
        ...app,
        rate: row.expected?.rate ?? null,
        rateFrom: row.expected?.from ?? null,
        expected,
      });
      continue;
    }

    const gross = num(c.grossAmount);
    const received = receivedOf(c);
    const outstanding = c.status === "PAID" ? 0 : Math.max(0, gross - received);
    totals.commission += gross;
    totals.received += received;
    totals.outstanding += outstanding;
    lender.commission += gross;
    lender.received += received;
    lender.outstanding += outstanding;
    if (outstanding > 0 && c.claimedAt) lender.oldestClaimDays = Math.max(lender.oldestClaimDays ?? 0, days(c.claimedAt, now));

    for (const e of c.extras) {
      totals.extras += num(e.amount);
      if (e.status !== "PAID") totals.extrasDue += num(e.amount);
    }

    for (const s of c.splits) {
      // What GCS must transfer: the share less TDS it holds back to deposit.
      const amount = num(s.amount) - num(s.tdsAmount);
      const paid = s.status === "PAID";
      totals.payouts += num(s.amount);
      totals.payoutTds += num(s.tdsAmount);
      const already = paidOf(s);
      totals.payoutsPaid += already;
      totals.payoutsDue += amount - already;
      const person = s.sourcingPartner ?? s.user;
      const kind = s.sourcingPartner ? "partner" : "staff";
      const id = `${kind}:${person?.id ?? "unknown"}`;
      const partner = s.sourcingPartner;
      const payee = payees.get(id) ?? {
        key: id,
        name: person?.name ?? "Not named",
        kind,
        partnerId: partner?.id ?? null,
        // only the last four digits: the full account stays on the partner's own page
        bank: partner?.accountNumber ? [partner.bankName, `A/c ••••${partner.accountNumber.slice(-4)}`, partner.ifsc].filter(Boolean).join(" · ") : null,
        due: 0,
        ready: 0,
        paid: 0,
        lines: [],
      };
      payees.set(id, payee);
      const funded = c.status === "PAID";
      payee.paid += already;
      payee.due += amount - already;
      // With part payments, each person's share of what has arrived is ready to pay.
      if (!paid) {
        const covered = funded ? amount : gross > 0 ? (amount * Math.min(received, gross)) / gross : 0;
        payee.ready += Math.max(0, covered - already);
      }
      payee.lines.push({ splitId: s.id, commissionId: c.id, applicationId: app.id, applicationNo: app.applicationNo, applicant: app.applicant, role: s.stakeholderRole, sharePercent: num(s.sharePercent), amount, status: s.status, funded });
    }
  }

  totals.net = totals.commission + totals.extras - totals.payouts;
  for (const k of Object.keys(totals) as (keyof typeof totals)[]) totals[k] = round2(totals[k]);
  const tidy = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "number" ? round2(v) : v])) as T;

  return {
    totals,
    unrecorded: unrecorded.sort((a, b) => a.disbursedAt.getTime() - b.disbursedAt.getTime()),
    lenders: [...lenders.values()].map(tidy).sort((a, b) => b.outstanding - a.outstanding || b.disbursed - a.disbursed),
    payees: [...payees.values()].map(tidy).sort((a, b) => b.due - a.due || a.name.localeCompare(b.name)),
  };
}
