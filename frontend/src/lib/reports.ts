/** Shapes the Reports hub and detailed-report endpoints return. */

export type MonthPoint = { month: string; label: string; count: number; amount: number };
export type StageRow = { key: string; label: string; count: number; amount: number };
export type Tile = { label: string; value: number; kind: "count" | "amount" };
export type LoanTypeRow = { name: string; count: number; amount: number; percent: number };

export type ReportCard = { kind: string; title: string; blurb: string };

export type Hub = {
  range: { from: string | null; to: string | null; label: string };
  kpis: {
    leads: { total: number; thisMonth: number };
    activeFiles: { total: number; loggedIn: number };
    sanctioned: { count: number; amount: number; thisMonth: number };
    disbursed: { count: number; amount: number; thisMonth: number; thisMonthAmount: number };
    commission: { total: number; pending: number; thisMonth: number } | null;
    /** This month against last month, in percent; null when there is nothing to compare with. */
    change: { leads: number | null; sanctioned: number | null; disbursed: number | null; commission: number | null };
  };
  /** Why files were turned down, where lenders' reasons were recorded. */
  rejectionReasons: { reason: string; count: number }[];
  /** Records behind each detailed report, for the report buttons. */
  counts: Record<string, number>;
  trends: { month: string; label: string; leads: number; files: number; sanctions: number; disbursals: number }[];
  pipeline: { total: number; stages: { key: string; label: string; count: number }[] };
  lenders: { lender: string; sanctions: number; rejected: number; approvalRate: number | null; sanctionedAmount: number; disbursedAmount: number }[];
  funnel: { key: string; label: string; count: number; ofPrevious: number | null; ofFirst: number | null }[];
  loanTypes: { name: string; count: number; amount: number }[];
  lostReasons: { reason: string; count: number }[];
  lenderBook: { lenders: { banks: number; nbfcs: number }; policies: { total: number; byProduct: { name: string; count: number }[] }; offers: { draft: number; applied: number; discarded: number } } | null;
  commission: { due: number; claimed: number; received: number; total: number } | null;
  reports: ReportCard[];
};

export type Detail = {
  kind: string;
  title: string;
  blurb: string;
  stageTitle: string;
  amountLabel: string;
  rangeLabel: string;
  tiles: Tile[];
  total: { count: number; amount: number };
  stages: StageRow[];
  trend: MonthPoint[];
  loanTypes: LoanTypeRow[];
};

export type ReportTemplate = { id: string; type: string; name: string; columns: string[]; updatedAt: string };

/** What the filter bar can narrow a detailed report by. Empty strings mean "any". */
export type DetailFilters = { from: string; to: string; lenderId: string; channel: string; partnerId: string };
export const NO_FILTERS: DetailFilters = { from: "", to: "", lenderId: "", channel: "", partnerId: "" };

export const filtersActive = (f: DetailFilters) => Object.values(f).some(Boolean);

/** Each report on the hub, its icon name and the register its Export button draws from. */
export const EXPORT_TYPE: Record<string, string> = {
  leads: "leads",
  callbacks: "leads",
  files: "applications",
  "login-files": "applications",
  sanctions: "sanctions",
  disbursals: "disbursements",
  rejects: "applications",
  commissions: "commissions",
};

/** Filters a report's own Export adds so the file matches the report ("rejects" exports rejected files). */
export const EXPORT_EXTRA: Record<string, Record<string, string>> = {
  callbacks: { hasFollowUp: "true" },
  "login-files": { loggedIn: "true", dateBy: "login" },
  rejects: { status: "REJECTED", dateBy: "updated" },
};

/** How each of the eight detailed reports is named and described on its card. The server's own title and blurb are the fallback for any other. */
export const REPORT_CARD_TEXT: Record<string, { title: string; blurb: string }> = {
  leads: { title: "Leads Report", blurb: "Lead pipeline and conversion analysis" },
  callbacks: { title: "Callbacks Report", blurb: "Callback status and follow-up tracking" },
  files: { title: "Applications Report", blurb: "Loan applications and stage-wise analysis" },
  "login-files": { title: "Login Applications Report", blurb: "Applications logged in with lenders" },
  sanctions: { title: "Sanctions Report", blurb: "Approved sanctions and amounts" },
  disbursals: { title: "Disbursals Report", blurb: "Disbursement trends and amounts" },
  rejects: { title: "Rejects Report", blurb: "Rejected applications analysis" },
  commissions: { title: "Commissions Report", blurb: "Commission earnings and payouts" },
};

export const reportCardText = (r: ReportCard): { title: string; blurb: string } => REPORT_CARD_TEXT[r.kind] ?? { title: r.title, blurb: r.blurb };
