import { formatDate } from "./format";

/** A switched-off lender's 15 days in the Inactive list: what is left of them, and what happens at the end. */
export type Retention = { daysLeft: number; removesOn: string; hasRecords: boolean };

export function retentionBadge(r: Retention) {
  return {
    days: r.daysLeft <= 0 ? "Due today" : `${r.daysLeft} ${r.daysLeft === 1 ? "day" : "days"} left`,
    note: `${r.hasRecords ? "Hides" : "Deletes"} ${r.daysLeft <= 0 ? "today" : `on ${formatDate(r.removesOn)}`}`,
    tone: r.daysLeft <= 3 ? "bg-red-100 text-red-700" : r.daysLeft <= 7 ? "bg-amber-100 text-amber-800" : "bg-sky-50 text-sky-800",
  };
}

export type LenderRow = {
  id: string;
  name: string;
  shortName: string | null;
  type: "BANK" | "NBFC";
  logoUrl: string | null;
  isPublic: boolean;
  active: boolean;
  retention: Retention | null;
  sortOrder: number;
  brokerCode: string | null;
  defaultCommission: string | null;
  applicationCount: number;
  contactCount: number;
  codeCount: number;
  branchCount: number;
  policyCount: number;
  activePolicyCount: number;
  relationshipManager: { name: string; phone: string | null; email: string | null } | null;
};

export const percent = (v: string | number | null | undefined) =>
  v === null || v === undefined || v === "" ? "—" : `${Number(v)}%`;
