// The details a banker asks for at case login, beyond what the CRM's own columns already hold. One list, used by the customer's
// application form, the staff editor and the exported sheet, so a detail is collected once.

export type SheetInput = { key: string; label: string; type?: "choice" | "long" | "date"; options?: string[] };

export const PERSONAL: SheetInput[] = [
  { key: "gender", label: "Gender", type: "choice", options: ["Male", "Female", "Other"] },
  { key: "placeOfBirth", label: "Place of birth" },
  { key: "maritalStatus", label: "Marital status", type: "choice", options: ["Married", "Single", "Divorced", "Widowed"] },
  { key: "dependants", label: "Number of dependants" },
  { key: "education", label: "Educational qualification" },
  { key: "residenceType", label: "Type of residence", type: "choice", options: ["Self-owned", "Owned by family", "Rented", "Company provided"] },
  { key: "currentSince", label: "Living at present address since (year)" },
  { key: "permanentAddress", label: "Permanent address", type: "long" },
  { key: "fatherName", label: "Father's name" },
  { key: "motherName", label: "Mother's name" },
  { key: "motherMaidenName", label: "Mother's maiden name" },
  { key: "spouseName", label: "Spouse's name" },
];

export const BUSINESS: SheetInput[] = [
  { key: "businessAddress", label: "Office / business address", type: "long" },
  { key: "designation", label: "Designation / nature of business" },
  { key: "businessSince", label: "Business established / date of joining" },
  { key: "gstin", label: "GSTIN (if registered)" },
  { key: "udyam", label: "Udyam registration number (if any)" },
  { key: "officeLandline", label: "Office telephone number" },
  { key: "officialEmail", label: "Official email address" },
  { key: "currentExperience", label: "Experience in present job / business" },
  { key: "totalExperience", label: "Total work experience" },
  { key: "annualTurnover", label: "Annual business turnover (Rs)" },
  { key: "bank1Name", label: "Main bank: name" },
  { key: "bank1Branch", label: "Main bank: branch" },
  { key: "bank1Account", label: "Main bank: account number" },
  { key: "bank1Type", label: "Main bank: account type", type: "choice", options: ["Savings", "Current", "Overdraft / CC"] },
];

export const PROPERTY: SheetInput[] = [
  { key: "propertyAddress", label: "Property address", type: "long" },
  { key: "propertyType", label: "Type of property", type: "choice", options: ["Residential", "Commercial", "Industrial", "Plot / land"] },
  { key: "propertyStatus", label: "Stage of property", type: "choice", options: ["Ready", "Under construction", "Resale"] },
  { key: "propertyOwner", label: "Name(s) of property owner(s)" },
  { key: "propertyArea", label: "Built-up area (sq. ft.)" },
  { key: "agreementValue", label: "Agreement value (Rs)" },
  { key: "marketValue", label: "Estimated market value (Rs)" },
  { key: "propertyUse", label: "Present use of property", type: "choice", options: ["Self-occupied", "Rented", "Vacant"] },
];

export const LOAN: SheetInput[] = [
  { key: "security", label: "Property / asset financed" },
  { key: "borrower", label: "Borrower name (if not the applicant)" },
  { key: "amount", label: "Loan amount (Rs)" },
  { key: "tenure", label: "Tenure (months)" },
  { key: "emiStart", label: "EMI start date" },
  { key: "repayAccount", label: "EMI repayment bank account" },
];

/** What identifies a co-applicant the customer adds on their form; the personal and business boxes follow. */
export const CO_APPLICANT: SheetInput[] = [
  { key: "name", label: "Full name (as on PAN)" },
  { key: "relation", label: "Relationship to you" },
  { key: "phone", label: "Mobile number" },
  { key: "dob", label: "Date of birth", type: "date" },
  { key: "pan", label: "PAN" },
  { key: "email", label: "Email" },
  { key: "address", label: "Residence address", type: "long" },
  { key: "businessName", label: "Company / business name" },
];

export const SHEET_DEFINITIONS = { personal: PERSONAL, business: BUSINESS, property: PROPERTY, loan: LOAN, coApplicant: CO_APPLICANT };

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

export type FormSheet = { applicant: Details; property: Details; loans: (Details & { lender?: string; type?: string; emi?: string })[]; coApplicants: Details[] };

/** What a customer typed into the extra boxes of the application form, with anything unknown dropped. */
export function cleanFormSheet(input: unknown): FormSheet {
  const s = (input ?? {}) as { applicant?: unknown; property?: unknown; loans?: unknown; coApplicants?: unknown };
  const loanKeys: SheetInput[] = [{ key: "lender", label: "" }, { key: "type", label: "" }, { key: "emi", label: "" }, ...LOAN];
  return {
    applicant: cleanDetails(s.applicant, APPLICANT_DETAILS),
    property: cleanDetails(s.property, PROPERTY),
    loans: (Array.isArray(s.loans) ? s.loans.slice(0, 15) : []).map((l) => cleanDetails(l, loanKeys)),
    coApplicants: (Array.isArray(s.coApplicants) ? s.coApplicants.slice(0, 3) : []).map((c) => cleanDetails(c, [...CO_APPLICANT, ...APPLICANT_DETAILS])),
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

/** A co-applicant typed on the form, split into the applicant's own columns and the further details. Null without a name. */
export function coApplicantFrom(typed: Details) {
  const { name, relation, phone, dob, pan, email, address, businessName, ...details } = typed;
  if (!name || name.length < 2) return null;
  const mobile = phone?.replace(/\D/g, "").slice(-10);
  const born = dob && /^\d{4}-\d{2}-\d{2}$/.test(dob) ? new Date(`${dob}T00:00:00.000Z`) : null;
  const card = pan?.toUpperCase().replace(/\s/g, "");
  const columns = {
    ...(relation && { relation: relation.slice(0, 60) }),
    ...(mobile && /^[6-9]\d{9}$/.test(mobile) && { phone: mobile }),
    ...(born && !Number.isNaN(born.getTime()) && { dateOfBirth: born }),
    ...(card && /^[A-Z]{5}\d{4}[A-Z]$/.test(card) && { pan: card }),
    ...(email && /^\S+@\S+\.\S+$/.test(email) && { email }),
    ...(address && { address }),
    ...(businessName && { employerName: businessName }),
  };
  return { name, columns, details: cleanDetails(details, APPLICANT_DETAILS) };
}

/** A rupee amount typed as "13,50,000" or "1350000"; null for anything else. */
export function rupeeNumber(text: string | undefined): number | null {
  const t = String(text ?? "").replace(/[₹,\s]|rs\.?/gi, "");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}
