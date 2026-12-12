export type Role = "ADMIN" | "MANAGER" | "ADVISOR";

export type LeadStatus =
  | "NEW"
  | "CONTACTED"
  | "QUALIFIED"
  | "DOCS_PENDING"
  | "CONVERTED"
  | "LOST";

export const LEAD_STATUSES: LeadStatus[] = [
  "NEW",
  "CONTACTED",
  "QUALIFIED",
  "DOCS_PENDING",
  "CONVERTED",
  "LOST",
];

export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  NEW: "New",
  CONTACTED: "Contacted",
  QUALIFIED: "Qualified",
  DOCS_PENDING: "Docs pending",
  CONVERTED: "Converted",
  LOST: "Lost",
};

/** The four working segments, in priority order. */
export type LeadSegment = "HOT" | "WARM" | "FOLLOW_UP" | "COLD";
export const LEAD_SEGMENTS: LeadSegment[] = ["HOT", "WARM", "FOLLOW_UP", "COLD"];
export const LEAD_SEGMENT_LABEL: Record<LeadSegment, string> = {
  HOT: "Hot",
  WARM: "Warm",
  FOLLOW_UP: "Follow-up",
  COLD: "Cold",
};
export const LEAD_SEGMENT_HINT: Record<LeadSegment, string> = {
  HOT: "Details and documents complete. Ready for a meeting.",
  WARM: "Good potential, but something is still missing.",
  FOLLOW_UP: "Interested, will decide later.",
  COLD: "Too little to go on yet.",
};

export type DocumentsStatus = "NONE" | "PARTIAL" | "COMPLETE";
export const DOCUMENTS_STATUS_LABEL: Record<DocumentsStatus, string> = {
  NONE: "Not received",
  PARTIAL: "Some received",
  COMPLETE: "All received",
};

export const LOST_REASONS = [
  "Not interested",
  "Not eligible",
  "Non-contactable",
  "Wrong number",
  "Went with another lender",
  "Loan no longer needed",
  "Other",
];

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  mustChangePassword?: boolean;
  twoFactorEnabled?: boolean;
};

/** Display names only — the underlying Role values (ADMIN/MANAGER/ADVISOR)
 * are unchanged in the database and in every permission check. */
export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: "Super Admin",
  MANAGER: "Admin",
  ADVISOR: "Staff",
};

type Named = { id: string; name: string };

export type Lead = {
  id: string;
  serviceDivision?: string | null;
  serviceName?: string | null;
  leadNo: number;
  name: string;
  phone: string;
  email: string | null;
  city: string | null;
  amount: string | null;
  source: string;
  status: LeadStatus;
  segment: LeadSegment | null;
  segmentNote: string | null;
  /** Every loan the lead asked for, each with its own amount. */
  requirements?: { id: string; productName: string; amount: string | null; loanProductId: string | null }[];
  secondaryPhone?: string | null;
  dateOfBirth?: string | null;
  pan?: string | null;
  address?: string | null;
  pincode?: string | null;
  employerName?: string | null;
  designation?: string | null;
  experienceYears?: string | null;
  currentExperienceYears?: string | null;
  workLocation?: string | null;
  officialEmail?: string | null;
  /** The newest call or note logged on the lead, and how many there are. Only the list carries these. */
  lastContactAt?: string | null;
  contactCount?: number;
  /** When the person confirmed their mobile with a code to use the website chat. Set means a chatbot contact. */
  chatVerifiedAt: string | null;
  segmentLocked: boolean;
  documentsStatus: DocumentsStatus;
  nextFollowUpAt: string | null;
  notes: string | null;
  lostReason: string | null;
  archivedAt: string | null;
  employmentType: EmploymentType | null;
  employmentOther?: string | null;
  monthlyIncome: string | null;
  meetingMode: string | null;
  meetingPlace: string | null;
  channel: string | null;
  campaign: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmContent: string | null;
  utmTerm: string | null;
  landingPage: string | null;
  createdAt: string;
  loanProduct: (Named & { slug: string }) | null;
  assignedOfficer: Named | null;
  assignedManager: Named | null;
  sourcingPartner: Named | null;
};

export type FollowUp = {
  id: string;
  note: string;
  dueAt: string | null;
  doneAt: string | null;
  createdAt: string;
  user: Named;
};

export type LeadDetail = Lead & {
  /** What is still needed before this lead is ready for a meeting. */
  missingForMeeting: string[];
  /** The WhatsApp enquiry at a glance, with what to confirm on the call; null for other leads. */
  whatsappChat?: ({ id: string } & import("./whatsapp").ChatNote) | null;
  teamSummary?: { rows: [string, string][]; confirm: string[] } | null;
  /** Consent to share the customer's details and check their credit report; null when none is recorded. */
  consent?: { given: "Yes" | "No"; date: string | null; how: string | null } | null;
  followUps: FollowUp[];
  application: { id: string; applicationNo: string; status: string } | null;
  /** What the visitor answered on the website forms, one row per question. */
  answers?: { key: string; label: string; value: string; stage: string; updatedAt: string }[];
  /** Files the customer sent (for example a PDF on WhatsApp). */
  files?: { id: string; fileName: string; mimeType: string; sizeBytes: number; source: string; caption: string | null; createdAt: string }[];
};

export type Paginated<T> = { items: T[]; total: number; page: number; pageSize: number };

export type ApplicationStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "BANK_LOGIN"
  | "UNDER_REVIEW"
  | "SANCTIONED"
  | "DISBURSED"
  | "REJECTED"
  | "WITHDRAWN";

export const APPLICATION_STATUSES: ApplicationStatus[] = [
  "DRAFT",
  "SUBMITTED",
  "BANK_LOGIN",
  "UNDER_REVIEW",
  "SANCTIONED",
  "DISBURSED",
  "REJECTED",
  "WITHDRAWN",
];

export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  BANK_LOGIN: "Bank login",
  UNDER_REVIEW: "Under review",
  SANCTIONED: "Sanctioned",
  DISBURSED: "Disbursed",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};

export type EmploymentType = "SALARIED" | "SELF_EMPLOYED" | "PROFESSIONAL" | "BUSINESS" | "OTHER";

export const EMPLOYMENT_TYPE_LABEL: Record<EmploymentType, string> = {
  SALARIED: "Salaried",
  SELF_EMPLOYED: "Self-employed",
  PROFESSIONAL: "Professional",
  BUSINESS: "Business",
  OTHER: "Other",
};

export type ApplicantConstitution = "PROPRIETORSHIP" | "PARTNERSHIP" | "PRIVATE_LIMITED" | "LLP" | "OTHER";

export const CONSTITUTION_LABEL: Record<ApplicantConstitution, string> = {
  PROPRIETORSHIP: "Proprietorship",
  PARTNERSHIP: "Partnership",
  PRIVATE_LIMITED: "Private Limited",
  LLP: "LLP",
  OTHER: "Other",
};

export type Applicant = {
  id: string;
  isPrimary: boolean;
  name: string;
  relation: string | null;
  phone: string | null;
  email: string | null;
  pan: string | null;
  city: string | null;
  dateOfBirth?: string | null;
  aadhaarLast4?: string | null;
  address?: string | null;
  pincode?: string | null;
  employmentType: EmploymentType | null;
  constitution: ApplicantConstitution | null;
  employmentOther?: string | null;
  constitutionOther?: string | null;
  isNRI: boolean;
  employerName: string | null;
  monthlyIncome: string | null;
  cibilScore: number | null;
};

export type ChecklistApplicantType =
  | "SALARIED"
  | "PROFESSIONAL"
  | "PROPRIETORSHIP"
  | "PARTNERSHIP"
  | "PRIVATE_LIMITED"
  | "LLP"
  | "NRI";

export const CHECKLIST_APPLICANT_TYPE_LABEL: Record<ChecklistApplicantType, string> = {
  SALARIED: "Salaried",
  PROFESSIONAL: "Professional",
  PROPRIETORSHIP: "Proprietorship",
  PARTNERSHIP: "Partnership",
  PRIVATE_LIMITED: "Private Limited",
  LLP: "LLP",
  NRI: "NRI",
};

export type ChecklistItemStatus = "GIVEN" | "PENDING";

export type ApplicationChecklist = {
  bucket: ChecklistApplicantType | null;
  items: { id: string; label: string; description: string | null; category: string; status: ChecklistItemStatus }[];
  total: number;
  given: number;
};

export type Reference = {
  id: string;
  name: string;
  phone: string;
  relation: string | null;
  address: string | null;
};

export type Application = {
  id: string;
  applicationNo: string;
  status: ApplicationStatus;
  requestedAmount: string;
  tenureMonths: number | null;
  purpose: string | null;
  bankLoginAt: string | null;
  bankReferenceNo: string | null;
  bankerName: string | null;
  bankerMobile: string | null;
  loginFees: string | null;
  dsaChannel: string | null;
  portalAccessCode: string | null;
  archivedAt: string | null;
  createdAt: string;
  loanProduct: { id: string; name: string; slug: string } | null;
  lender: { id: string; name: string } | null;
  owner: { id: string; name: string } | null;
  /** Only the sourcing partner, so the list can show who sourced a file nobody owns. */
  lead?: { sourcingPartner?: { id: string; name: string } | null } | null;
  applicants: Applicant[];
};

export type ApplicationDetail = Application & {
  rejectionReason: string | null;
  rejectedAt: string | null;
  /** The parts of the file the customer may see in the portal. */
  portalShared: string[];
  references: Reference[];
  lead: { id: string; leadNo: number; name: string; source: string; sourcingPartner?: { name: string; code: string | null; applications: { kind: string }[] } | null } | null;
  sanction: unknown | null;
  disbursements: unknown[];
  /** Money on the file; commission is null for advisors, who do not see it. */
  summary: { sanctionedAmount: number; disbursedAmount: number; processingFee: number; commissionAmount: number | null };
};

export type Lender = { id: string; name: string; type: "BANK" | "NBFC" };

export type SanctionStatus = "PENDING" | "APPROVED" | "REJECTED";

export const SANCTION_STATUSES: SanctionStatus[] = ["PENDING", "APPROVED", "REJECTED"];

export const SANCTION_STATUS_LABEL: Record<SanctionStatus, string> = {
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};

export type DisbursalStatus = "PENDING" | "PARTIAL" | "DISBURSED";

export const DISBURSAL_STATUS_LABEL: Record<DisbursalStatus, string> = {
  PENDING: "Disbursal pending",
  PARTIAL: "Part disbursed",
  DISBURSED: "Disbursed",
};

export type Sanction = {
  id: string;
  technicalStatus: SanctionStatus;
  technicalAt: string | null;
  technicalNote: string | null;
  financialStatus: SanctionStatus;
  financialAt: string | null;
  financialNote: string | null;
  legalStatus: SanctionStatus;
  legalAt: string | null;
  legalNote: string | null;
  sanctionedAmount: string | null;
  interestRate: string | null;
  tenureMonths: number | null;
  sanctionLetterNo: string | null;
  validTill: string | null;
  sanctionNo: string;
  sanctionDate: string | null;
  bankRm: string | null;
  emiAmount: string | null;
  firstEmiDate: string | null;
  processingFeePercent: string | null;
  processingFee: string | null;
  commissionPercent: string | null;
  notes: string | null;
  // Worked out on the server from the disbursements recorded so far.
  drawn: number;
  undrawn: number;
  disbursalStatus: DisbursalStatus;
  updatedAt: string;
  application: {
    id: string;
    applicationNo: string;
    status: ApplicationStatus;
    requestedAmount: string;
    /** The lender's own loan application number. */
    bankReferenceNo?: string | null;
    /** The latest sanction letter uploaded on the file. */
    documents?: { id: string; fileName: string }[];
    loanProduct: { id: string; name: string } | null;
    lender: { id: string; name: string } | null;
    owner: { id: string; name: string } | null;
    applicants: { name: string; phone: string | null }[];
  };
};

export type DisbursementType = "FULL" | "PART";

export type PayoutStatus = "PENDING" | "CLAIMED" | "PARTIAL" | "PAID";

/** Lender commissions read due → claimed → part received → received; splits and extras use the plain words. */
export const COMMISSION_STATUS_LABEL: Record<PayoutStatus, string> = {
  PENDING: "Due",
  CLAIMED: "Claimed",
  PARTIAL: "Part received",
  PAID: "Received",
};

export type ExtraCommissionSource = "SUBVENTION" | "INSURANCE" | "CROSS_SELL" | "OTHER";

export const EXTRA_SOURCE_LABEL: Record<ExtraCommissionSource, string> = {
  SUBVENTION: "Subvention",
  INSURANCE: "Insurance",
  CROSS_SELL: "Cross-sell",
  OTHER: "Other",
};

export type CommissionExtra = {
  id: string;
  source: ExtraCommissionSource;
  sourceOther?: string | null;
  note: string | null;
  amount: string;
  status: PayoutStatus;
  receivedAt: string | null;
};

export type DisbursalMode = "RTGS" | "NEFT" | "IMPS" | "UPI" | "CHEQUE" | "DEMAND_DRAFT" | "OTHER";

export const DISBURSAL_MODE_LABEL: Record<DisbursalMode, string> = {
  RTGS: "RTGS",
  NEFT: "NEFT",
  IMPS: "IMPS",
  UPI: "UPI",
  CHEQUE: "Cheque",
  DEMAND_DRAFT: "Demand draft",
  OTHER: "Other",
};

export type CommissionSplit = {
  id: string;
  stakeholderRole: string | null;
  sharePercent: string;
  amount: string;
  status: PayoutStatus;
  paidAt: string | null;
  tdsRate?: string;
  tdsAmount?: string;
  remarks?: string | null;
  user: Named | null;
  sourcingPartner: Named | null;
  payments?: SplitPaymentRow[];
};

export type SplitPaymentRow = { id: string; amount: string; paidAt: string; reference: string | null; fromAccount?: string | null; toAccount?: string | null; proofName?: string | null };

export type Commission = {
  id: string;
  disbursementId: string;
  grossRate: string;
  grossAmount: string;
  status: PayoutStatus;
  receivedAt: string | null;
  claimedAt: string | null;
  claimNote: string | null;
  receivedAmount: string | null;
  receivedRef: string | null;
  createdAt: string;
  corporateDsa?: string | null;
  bankRate?: string | null;
  bankAmount?: string | null;
  gstRate?: string;
  tdsRate?: string;
  tdsDeducted?: string;
  gstPortalPaidAt?: string | null;
  b2bInvoiceAt?: string | null;
  gstReceivedAmount?: string;
  gstReceivedAt?: string | null;
  splits: CommissionSplit[];
  extras: CommissionExtra[];
  receipts?: { id: string; amount: string; tds?: string; gst?: string; receivedAt: string; reference: string | null }[];
};

export type CaseReportRow = {
  invoice?: { id: string; number: string | null; payState: string } | null;
  commissionId: string;
  applicationNo: string;
  applicant: string | null;
  lender: string | null;
  product: string | null;
  route: string;
  corporateDsa: string | null;
  sanctioned: number | null;
  disbursementStatus: string;
  disbursed: number;
  disbursedAt: string;
  bankRate: number | null;
  bankAmount: number | null;
  gcsRate: number;
  gcsAmount: number;
  taxable: number;
  gstRate: number;
  gst: number;
  tdsRate: number;
  tdsExpected: number;
  netCommission: number;
  invoiceTotal: number;
  status: PayoutStatus;
  commissionReceived: number;
  tdsDeducted: number;
  cashReceived: number;
  commissionPending: number;
  commissionReceivedAt: string | null;
  gstPortalPaidAt: string | null;
  b2bInvoiceAt: string | null;
  gstReceived: number;
  gstPending: number;
  gstReceivedAt: string | null;
  agents: { name: string; role: string | null; rate: number; amount: number; tdsRate: number; tds: number; net: number; paid: number; pending: number; status: PayoutStatus; paidAt: string | null; remarks: string | null }[];
  agentGross: number;
  agentTds: number;
  agentNet: number;
  agentPaid: number;
  agentPending: number;
  retained: number;
};

export type CaseReport = {
  rows: CaseReportRow[];
  totals: Record<
    | "cases" | "commissionReceivable" | "commissionReceived" | "commissionPending" | "tdsDeductedByPayers" | "gstReceivable" | "gstReceived" | "gstPending"
    | "agentsPayable" | "agentTdsHeld" | "agentsPaid" | "agentsPending" | "netIncome",
    number
  >;
};

export type RoiType = "FIXED" | "FLOATING";

export const ROI_TYPE_LABEL: Record<RoiType, string> = { FIXED: "Fixed Rate", FLOATING: "Floating Rate" };

export type Disbursement = {
  id: string;
  type: DisbursementType;
  amount: string;
  disbursedAt: string;
  interestRate: string | null;
  roiType: RoiType | null;
  loanAccountNo: string | null;
  runningBalance: string | null;
  utrNo: string | null;
  processingFee: string | null;
  insuranceAmount: string | null;
  documentationCharges: string | null;
  stampDuty: string | null;
  otherDeductions: string | null;
  netAmount: string | null;
  mode: DisbursalMode | null;
  modeOther?: string | null;
  bankName: string | null;
  accountNo: string | null;
  ifsc: string | null;
  note: string | null;
  createdAt: string;
  commission?: Commission | null;
};

export type DisbursementSummary = {
  items: Disbursement[];
  sanctionedAmount: number;
  drawn: number;
  undrawn: number;
};

export type DisbursementRow = Disbursement & {
  application: {
    id: string;
    applicationNo: string;
    status: ApplicationStatus;
    loanProduct: { id: string; name: string } | null;
    lender: { id: string; name: string } | null;
    owner: { id: string; name: string } | null;
    applicants: { name: string }[];
  };
};

export type CommissionRow = Omit<Commission, "disbursementId"> & {
  invoice?: { id: string; number: string | null; payState: string } | null;
  disbursement: {
    id: string;
    amount: string;
    disbursedAt: string;
    application: {
      id: string;
      applicationNo: string;
      status: ApplicationStatus;
      loanProduct: { id: string; name: string } | null;
      lender: { id: string; name: string } | null;
      owner: { id: string; name: string } | null;
      applicants: { name: string }[];
    };
  };
};

export type EducationLoanParent = {
  contactIndia?: string;
  contactAbroad?: string;
  currentAddress?: string;
  permanentAddress?: string;
  yearsAtCurrentAddress?: number;
  personalEmail?: string;
  qualification?: string;
  officeName?: string;
  officeAddress?: string;
  designation?: string;
  officeEmail?: string;
  totalExpYears?: number;
  currentCompanyExpYears?: number;
};

export type EducationLoanFriendReference = { name?: string; address?: string; phone?: string };

export type EducationLoanDetails = {
  student?: {
    email?: string;
    currentAddress?: string;
    permanentAddress?: string;
    yearsAtCurrentAddress?: number;
  };
  father?: EducationLoanParent;
  mother?: EducationLoanParent;
  paternalGrandmotherName?: string;
  maternalGrandmotherName?: string;
  friendReferences?: EducationLoanFriendReference[];
  course?: {
    loanAmount?: number;
    courseName?: string;
    courseDuration?: string;
    courseStartDate?: string;
    universityName?: string;
    country?: string;
  };
};

export type EducationLoanDetailRecord = {
  id: string;
  applicationId: string;
  details: EducationLoanDetails;
  updatedAt: string;
} | null;

/** Requested → sanctioned → disbursed → earned. `commission` is null for Staff. */
export type MoneyTrail = {
  requested: number;
  sanctioned: number;
  disbursed: number;
  netDisbursed: number;
  payouts: number;
  commission: {
    lender: number;
    extras: number;
    total: number;
    received: number;
    outstanding: number;
    sharedOut: number;
    retained: number;
  } | null;
};

export type CommissionSummary = Record<PayoutStatus, { count: number; amount: number; received: number }>;

export type CommissionPayee = {
  key: string;
  name: string;
  kind: "staff" | "partner";
  partnerId: string | null;
  bank: string | null;
  due: number;
  ready: number;
  paid: number;
  lines: {
    splitId: string;
    commissionId: string;
    applicationId: string;
    applicationNo: string;
    applicant: string | null;
    role: string | null;
    sharePercent: number;
    amount: number;
    status: PayoutStatus;
    funded: boolean;
  }[];
};

export type CommissionOverview = {
  totals: Record<
    | "disbursed" | "cases" | "commission" | "received" | "outstanding" | "unrecordedCount" | "unrecordedExpected"
    | "extras" | "extrasDue" | "payouts" | "payoutsPaid" | "payoutsDue" | "payoutTds" | "net",
    number
  >;
  unrecorded: {
    disbursementId: string;
    id: string;
    applicationNo: string;
    applicant: string | null;
    loan: string | null;
    lender: Named | null;
    amount: number;
    disbursedAt: string;
    days: number;
    rate: number | null;
    rateFrom: "sanction" | "lender terms" | "lender default" | null;
    expected: number | null;
  }[];
  lenders: {
    id: string | null;
    name: string;
    cases: number;
    disbursed: number;
    commission: number;
    received: number;
    outstanding: number;
    unrecorded: number;
    oldestClaimDays: number | null;
  }[];
  payees: CommissionPayee[];
};
