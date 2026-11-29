// The details a banker asks for at case login, beyond what the CRM's own columns already hold. One list, used by the customer's
// application form, the staff editor and the exported sheet, so a detail is collected once.

export type SheetInput = { key: string; label: string; type?: "choice" | "long"; options?: string[] };

export const PERSONAL: SheetInput[] = [
  { key: "placeOfBirth", label: "Place of birth" },
  { key: "maritalStatus", label: "Marital status", type: "choice", options: ["Married", "Single", "Divorced", "Widowed"] },
  { key: "dependants", label: "Number of dependants" },
  { key: "education", label: "Education qualification" },
  { key: "currentSince", label: "At current residence since (year)" },
  { key: "permanentAddress", label: "Permanent residence address", type: "long" },
  { key: "fatherName", label: "Father's name" },
  { key: "motherName", label: "Mother's name" },
  { key: "motherMaidenName", label: "Mother's maiden name" },
  { key: "spouseName", label: "Spouse's name" },
];

export const BUSINESS: SheetInput[] = [
  { key: "businessAddress", label: "Company / business address", type: "long" },
  { key: "designation", label: "Designation / nature of business" },
  { key: "officeLandline", label: "Office landline" },
  { key: "officialEmail", label: "Official email ID" },
  { key: "currentExperience", label: "Experience in current company / business" },
  { key: "totalExperience", label: "Total work experience" },
];

export const PROPERTY: SheetInput[] = [
  { key: "propertyAddress", label: "Mortgage property address", type: "long" },
  { key: "agreementValue", label: "Property agreement value" },
  { key: "marketValue", label: "Property market value" },
];

export const LOAN: SheetInput[] = [
  { key: "security", label: "Property mortgage address / asset" },
  { key: "borrower", label: "Borrower name (if not the applicant)" },
  { key: "amount", label: "Loan amount" },
  { key: "tenure", label: "Tenor (months)" },
  { key: "emiStart", label: "EMI start date" },
  { key: "repayAccount", label: "EMI repayment bank account" },
];

export const SHEET_DEFINITIONS = { personal: PERSONAL, business: BUSINESS, property: PROPERTY, loan: LOAN };

export type Details = Record<string, string>;

/** Keeps only the listed keys, as short trimmed text. */
export function cleanDetails(input: unknown, fields: SheetInput[]): Details {
  const out: Details = {};
  if (!input || typeof input !== "object") return out;
  for (const f of fields) {
    const v = (input as Record<string, unknown>)[f.key];
    if (typeof v !== "string" && typeof v !== "number") continue;
    const text = String(v).trim().slice(0, f.type === "long" ? 300 : 120);
    if (text) out[f.key] = text;
  }
  return out;
}

export const APPLICANT_DETAILS = [...PERSONAL, ...BUSINESS];

export type FormSheet = { applicant: Details; property: Details; loans: (Details & { lender?: string; type?: string; emi?: string })[] };

/** What a customer typed into the extra boxes of the application form, with anything unknown dropped. */
export function cleanFormSheet(input: unknown): FormSheet {
  const s = (input ?? {}) as { applicant?: unknown; property?: unknown; loans?: unknown };
  const loanKeys: SheetInput[] = [{ key: "lender", label: "" }, { key: "type", label: "" }, { key: "emi", label: "" }, ...LOAN];
  return {
    applicant: cleanDetails(s.applicant, APPLICANT_DETAILS),
    property: cleanDetails(s.property, PROPERTY),
    loans: (Array.isArray(s.loans) ? s.loans.slice(0, 15) : []).map((l) => cleanDetails(l, loanKeys)),
  };
}

type LeadFacts = { designation?: string | null; experienceYears?: unknown; currentExperienceYears?: unknown; workLocation?: string | null } | null | undefined;

/**
 * What the lead and the CAM already know, so it is not asked a second time. Only used where the file itself holds nothing:
 * the applicant's own details for the main applicant, and the property.
 */
export function knownAlready(lead: LeadFacts, cam: unknown): { applicant: Details; property: Details } {
  const data = (cam ?? {}) as { applicant?: Record<string, unknown>; income?: Record<string, unknown>; property?: Record<string, unknown> };
  const years = (v: unknown) => (v === null || v === undefined || v === "" ? undefined : `${Number(v)} years`);
  const applicant = cleanDetails(
    {
      maritalStatus: data.applicant?.maritalStatus,
      spouseName: data.applicant?.spouseName,
      education: data.applicant?.education,
      permanentAddress: data.applicant?.permanentAddress,
      designation: lead?.designation || data.income?.designation,
      totalExperience: years(lead?.experienceYears ?? data.income?.totalExperience),
      currentExperience: years(lead?.currentExperienceYears),
      businessAddress: lead?.workLocation,
    },
    APPLICANT_DETAILS,
  );
  const property = cleanDetails({ propertyAddress: data.property?.address, agreementValue: data.property?.agreementValue, marketValue: data.property?.marketValue }, PROPERTY);
  return { applicant, property };
}

/** A rupee amount typed as "13,50,000" or "1350000"; null for anything else. */
export function rupeeNumber(text: string | undefined): number | null {
  const t = String(text ?? "").replace(/[₹,\s]|rs\.?/gi, "");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}
