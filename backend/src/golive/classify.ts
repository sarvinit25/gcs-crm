/**
 * Which tables hold the firm's set-up (kept) and which hold testing activity (cleared) when the CRM goes live with real data.
 * Every table must be in exactly one list; golive.spec.ts fails when a new one is added and nobody has decided about it.
 */

/** Set-up the firm built and keeps: staff, lenders, products, policies, settings, website, templates. */
export const KEEP = [
  "User", "Team", "Lender", "LenderContact", "LenderCode", "LenderBranch", "LoanProduct", "SourcingPartner", "CommissionRateCard",
  "Setting", "SheetTemplate", "DocumentType", "ChecklistDocument", "SiteContent", "SiteContentVersion", "SiteImage", "WebsiteAd",
  "NotificationTemplate", "ReportTemplate", "LenderPolicy", "LenderPolicySheet", "LenderPolicyChange", "MatchField", "DsaPartner",
  "DsaSheet", "LeadSource",
];

/** Testing activity: customers, files, money, messages, calls, attendance. Cleared, and their numbering starts again from 1. */
export const WIPE = [
  "Lead", "LeadAnswer", "LeadRequirement", "LeadFile", "FollowUp", "Application", "Applicant", "Reference", "Document", "DocumentReading",
  "Sanction", "Disbursement", "Commission", "SplitPayment", "CommissionReceipt", "CommissionExtra", "CommissionSplit",
  "BankStatementAnalysis", "ApplicationChecklistMark", "ExistingLoan", "CreditEvaluation", "EducationLoanDetail", "ApplicationInvite",
  "CreditCheck", "WebsiteSubmission", "WhatsAppConversation", "WhatsAppMessage", "NotificationLog", "ChatOtp", "ChatStrike",
  "ChatSession", "IdRecoveryOtp", "LoginLock", "CamCase", "OutboundBatch", "OutboundContact", "VoiceCall", "Invoice", "InvoiceLine",
  "InvoicePayment", "LeaveRequest", "TimeCorrectionRequest", "Attendance", "PolicyException", "MatchRun", "PartnerApplication",
];

/** Could be real or test: left alone unless named with --include on the clean-up command. */
export const REVIEW = [
  "AuditLog", "DoNotCall", "PayoutStatement", "ApiUsage", "PayrollRecord", "TestimonialSubmission",
  "MarketingSpend", "LenderOffer", "CaseOutcome",
];

/** A table that is kept (or left for review) must not point at a table being cleared, or clearing would fail or take it along. */
export function blockingLinks(models: { name: string; fields: { type: string; kind: string; relationFromFields?: readonly string[] }[] }[], clear: string[]) {
  const wipe = new Set(clear);
  const found: string[] = [];
  for (const m of models) {
    if (wipe.has(m.name)) continue;
    for (const f of m.fields) if (f.kind === "object" && f.relationFromFields?.length && wipe.has(f.type)) found.push(`${m.name} -> ${f.type}`);
  }
  return found;
}
