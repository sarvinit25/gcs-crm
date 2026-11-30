/** The parts of a loan file staff can choose to show the customer. The stage, loan type and amount asked are always shown. */
export const PORTAL_PARTS = ["lender", "bankLogin", "sanctionStatus", "sanctionTerms", "disbursements", "rejectionReason"] as const;
export type PortalPart = (typeof PORTAL_PARTS)[number];
