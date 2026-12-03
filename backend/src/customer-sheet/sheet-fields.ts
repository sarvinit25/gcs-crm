// The details a banker asks for at case login, beyond what the CRM's own columns already hold. One list, used by the customer's
// application form, the staff editor and the exported sheet, so a detail is collected once.

import { PARTY_ROLES, RELATIONS } from "./relations";

export type SheetInput = { key: string; label: string; type?: "choice" | "long" | "date"; options?: string[] };

const YES_NO = ["Yes", "No"];
const PREMISES = ["Owned", "Rented", "Parental", "Company provided", "Other"];

export const PERSONAL: SheetInput[] = [
  { key: "salutation", label: "Title", type: "choice", options: ["Mr.", "Mrs.", "Ms.", "Dr.", "Other"] },
  { key: "gender", label: "Gender", type: "choice", options: ["Male", "Female", "Transgender"] },
  { key: "maidenName", label: "Maiden name (if any)" },
  { key: "placeOfBirth", label: "Place of birth" },
  { key: "maritalStatus", label: "Marital status", type: "choice", options: ["Single", "Married", "Divorced", "Widowed", "Other"] },
  { key: "dependants", label: "Number of dependants" },
  { key: "education", label: "Educational qualification", type: "choice", options: ["Below SSC", "SSC", "Under-graduate", "Graduate", "Post-graduate", "Professional (Doctor, CA, CS, Engineer)", "Other"] },
  { key: "residentStatus", label: "Residential status", type: "choice", options: ["Resident Indian", "Non-Resident Indian", "Person of Indian Origin", "Overseas Citizen of India", "Foreign national"] },
  { key: "nationality", label: "Nationality" },
  { key: "residenceType", label: "Present residence is", type: "choice", options: ["Self-owned", "Owned by family", "Rented", "Company provided", "Other"] },
  { key: "currentSince", label: "Living at present address since (year)" },
  { key: "yearsAtResidence", label: "Years at the present residence" },
  { key: "landmark", label: "Landmark near the residence" },
  { key: "residenceLandline", label: "Residence telephone (with STD code)" },
  { key: "permanentAddress", label: "Permanent address (if different from present)", type: "long" },
  { key: "mailingAddress", label: "Send letters to", type: "choice", options: ["Present residence", "Permanent address", "Office address"] },
  { key: "fatherName", label: "Father's name" },
  { key: "motherName", label: "Mother's name" },
  { key: "motherMaidenName", label: "Mother's maiden name" },
  { key: "spouseName", label: "Spouse's name" },
  { key: "spouseWorking", label: "Is the spouse working?", type: "choice", options: YES_NO },
  { key: "spouseIncome", label: "Spouse's monthly income (Rs)" },
  { key: "religion", label: "Religion", type: "choice", options: ["Hindu", "Muslim", "Sikh", "Christian", "Buddhist", "Jain", "Other"] },
  { key: "category", label: "Category", type: "choice", options: ["General", "SC", "ST", "OBC", "Other"] },
  { key: "passportNo", label: "Passport number" },
  { key: "passportExpiry", label: "Passport expiry date" },
  { key: "drivingLicenceNo", label: "Driving licence number" },
  { key: "voterId", label: "Voter ID number" },
  { key: "relativeOfDirector", label: "Is the applicant a relative of a director of the bank or NBFC?", type: "choice", options: YES_NO },
  { key: "relativeOfSenior", label: "Is the applicant a relative of senior management of the bank or NBFC?", type: "choice", options: YES_NO },
  { key: "savingsDeposits", label: "Savings in bank deposits (Rs)" },
  { key: "otherProperties", label: "Value of other immovable properties (Rs)" },
  { key: "pfBalance", label: "Balance in PF or PPF (Rs)" },
  { key: "insurancePolicies", label: "Life insurance policies, surrender value (Rs)" },
  { key: "sharesValue", label: "Shares and securities (Rs)" },
  { key: "vehicles", label: "Vehicles owned", type: "choice", options: ["None", "Car", "Two-wheeler", "Car and two-wheeler"] },
  { key: "creditCards", label: "Credit cards held (bank names)" },
  { key: "firstProperty", label: "Is this the first residential property in the family?", type: "choice", options: YES_NO },
];

export const BUSINESS: SheetInput[] = [
  { key: "occupationType", label: "Occupation type", type: "choice", options: ["Salaried: private sector", "Salaried: public sector", "Salaried: government", "Self-employed: business", "Self-employed: professional", "Retired", "Housewife", "Student", "Other"] },
  { key: "natureOfBusiness", label: "Nature of business", type: "choice", options: ["Manufacturer", "Wholesale trader", "Retail trader", "Service provider", "Agriculture or allied", "Real estate", "Other"] },
  { key: "professionKind", label: "If a professional", type: "choice", options: ["Doctor", "CA, CS or CWA", "Lawyer", "Architect", "Engineer", "Consultant", "Other"] },
  { key: "industry", label: "Industry or sector" },
  { key: "businessActivity", label: "Brief description of the business activity", type: "long" },
  { key: "businessAddress", label: "Office or business address", type: "long" },
  { key: "businessLandmark", label: "Landmark near the office" },
  { key: "premisesOwnership", label: "Business premises are", type: "choice", options: PREMISES },
  { key: "yearsInOffice", label: "Years at the present office or premises" },
  { key: "designation", label: "Designation and nature of business" },
  { key: "department", label: "Department (if salaried)" },
  { key: "businessSince", label: "Business established or date of joining" },
  { key: "incorporationDate", label: "Date of incorporation or registration", type: "date" },
  { key: "registrationNo", label: "Registration number (CIN, LLPIN or ROC)" },
  { key: "entityPan", label: "PAN of the firm or company" },
  { key: "tan", label: "TAN" },
  { key: "yearsInBusiness", label: "Years in the present business or profession" },
  { key: "employees", label: "Number of employees" },
  { key: "contactPerson", label: "Contact person for the loan (name and designation)" },
  { key: "contactPhone", label: "Contact person's mobile number" },
  { key: "previousEmployer", label: "Previous employer, if under 1 year in the present job", type: "long" },
  { key: "grossAnnualIncome", label: "Gross annual income (Rs)" },
  { key: "netProfit", label: "Net profit as per the last ITR (Rs)" },
  { key: "gstin", label: "GSTIN (if registered)" },
  { key: "udyam", label: "Udyam registration number (if any)" },
  { key: "officeLandline", label: "Office telephone number" },
  { key: "officialEmail", label: "Official email address" },
  { key: "currentExperience", label: "Experience in present job or business" },
  { key: "totalExperience", label: "Total work experience" },
  { key: "annualTurnover", label: "Annual business turnover (Rs)" },
  { key: "bank1Name", label: "Main bank: name" },
  { key: "bank1Branch", label: "Main bank: branch" },
  { key: "bank1Account", label: "Main bank: account number" },
  { key: "bank1Type", label: "Main bank: account type", type: "choice", options: ["Savings", "Current", "Overdraft or cash credit", "Other"] },
  { key: "bank1Since", label: "Main bank: banking since (years)" },
  { key: "bank2Name", label: "Second bank: name" },
  { key: "bank2Branch", label: "Second bank: branch" },
  { key: "bank2Account", label: "Second bank: account number" },
  { key: "bank2Type", label: "Second bank: account type", type: "choice", options: ["Savings", "Current", "Overdraft or cash credit", "Other"] },
  { key: "bank2Since", label: "Second bank: banking since (years)" },
];

export const PROPERTY: SheetInput[] = [
  { key: "propertyAddress", label: "Property address", type: "long" },
  { key: "propertyCity", label: "City where the property is" },
  { key: "propertyLandmark", label: "Landmark near the property" },
  { key: "builderName", label: "Name of builder or project" },
  { key: "propertyType", label: "Nature of property", type: "choice", options: ["Residential", "Commercial", "Mixed use", "Industrial", "Plot or land", "Other"] },
  { key: "propertyStatus", label: "Stage of property", type: "choice", options: ["Ready", "Under construction", "Resale", "Not decided yet"] },
  { key: "completionStage", label: "If under construction, completion stage (%)" },
  { key: "propertyOwner", label: "Title of the property is in the name of" },
  { key: "propertyAge", label: "Age of the property (years)" },
  { key: "landArea", label: "Land or plot area (sq. ft.)" },
  { key: "propertyArea", label: "Built-up area (sq. ft.)" },
  { key: "carpetArea", label: "Carpet area (sq. ft.)" },
  { key: "agreementValue", label: "Agreement value (Rs)" },
  { key: "marketValue", label: "Estimated market value (Rs)" },
  { key: "propertyCost", label: "Cost of property or land plus construction (Rs)" },
  { key: "propertyUse", label: "Status of property", type: "choice", options: ["Self-occupied", "Rented", "Vacant", "Under construction", "Other"] },
  { key: "existingCharge", label: "Is there any existing charge on the property?", type: "choice", options: ["No charge", "First charge", "Second charge", "Pari-passu"] },
  { key: "chargeHolder", label: "Bank holding the charge" },
];

/** The facility asked for, in the words the banks use. Kept with the property details; they belong to the file, not a person. */
export const REQUIREMENT_INPUTS: SheetInput[] = [
  { key: "transactionType", label: "Type of transaction", type: "choice", options: ["Builder purchase", "Resale", "Plot purchase", "Plot purchase + self-construction", "Self-construction", "Renovation or home improvement", "Balance transfer", "Balance transfer + top-up", "Top-up", "Business expansion", "Working capital", "Purchase of office or shop or factory premises", "Takeover of running loans", "Other"] },
  { key: "interestType", label: "Type of interest", type: "choice", options: ["Floating", "Fixed", "Hybrid"] },
  { key: "repaymentMode", label: "Mode of repayment", type: "choice", options: ["NACH or ECS", "Auto-debit", "Standing instruction", "Post-dated cheques", "Other"] },
  { key: "emiDate", label: "Preferred EMI date", type: "choice", options: ["1st of the month", "5th of the month", "10th of the month", "15th of the month", "Other"] },
  { key: "preferredEmi", label: "Preferred EMI amount (Rs)" },
  { key: "monthlyExpenditure", label: "Monthly household expenditure (Rs)" },
  { key: "ownContribution", label: "Own contribution (Rs)" },
  { key: "ownContributionSource", label: "Source of own contribution", type: "choice", options: ["Savings", "Fixed deposits", "Shares", "Mutual funds", "Sale of property", "PF or insurance", "Other"] },
  { key: "currentFinancier", label: "Name of financier, if balance transfer" },
  { key: "currentOutstanding", label: "Loan outstanding with that financier (Rs)" },
  { key: "existingCustomer", label: "Existing customer of the lender?", type: "choice", options: YES_NO },
  { key: "existingLoanAccount", label: "Existing loan account number with the lender" },
  { key: "subsidyScheme", label: "Subsidy scheme applicable", type: "choice", options: ["None", "PMAY (CLSS)", "CGTMSE", "Other"] },
  { key: "disbursementInFavour", label: "Disbursement in favour of (name)" },
  { key: "lifeInsurance", label: "Life insurance (loan cover protection)", type: "choice", options: ["Interested", "Not interested"] },
  { key: "propertyInsurance", label: "Property insurance", type: "choice", options: ["Interested", "Not interested"] },
  { key: "howKnown", label: "How did you get to know about us?", type: "choice", options: ["Newspaper", "Television", "Radio", "Internet", "Executive", "Friend or family", "DSA or channel partner", "Other"] },
  { key: "missedPayments", label: "Any loan EMI or card payment missed or delayed in the last 12 months?", type: "choice", options: YES_NO },
];

/** The course an education loan is for. Kept with the file, like the property. */
export const COURSE: SheetInput[] = [
  { key: "studentName", label: "Student's full name" },
  { key: "courseLevel", label: "Level of the course", type: "choice", options: ["Undergraduate", "Postgraduate", "Doctorate", "Diploma or certificate", "Other"] },
  { key: "courseName", label: "Name of the course" },
  { key: "institute", label: "College or university" },
  { key: "studyCountry", label: "Country of study" },
  { key: "courseCost", label: "Total cost of the course, including living expenses (Rs)" },
];

/** Every box that belongs to the file rather than to a person. */
export const FILE_INPUTS: SheetInput[] = [...PROPERTY, ...REQUIREMENT_INPUTS, ...COURSE];

export const LOAN: SheetInput[] = [
  { key: "security", label: "Property or asset financed" },
  { key: "borrower", label: "Borrower name (if not the applicant)" },
  { key: "amount", label: "Loan amount (Rs)" },
  { key: "tenure", label: "Tenure (months)" },
  { key: "emiStart", label: "EMI start date" },
  { key: "repayAccount", label: "EMI repayment bank account" },
];

/** What identifies a co-applicant the customer adds on their form; the personal and business boxes follow. */
export const CO_APPLICANT: SheetInput[] = [
  { key: "name", label: "Full name (as on PAN)" },
  { key: "relation", label: "Relationship to you", type: "choice", options: RELATIONS },
  { key: "phone", label: "Mobile number" },
  { key: "dob", label: "Date of birth", type: "date" },
  { key: "pan", label: "PAN" },
  { key: "email", label: "Email" },
  { key: "address", label: "Residence address", type: "long" },
  { key: "businessName", label: "Company or business name" },
];

/** A partner, director or other key person of the applicant firm or company (the banks' "partners / directors details"). */
export type Party = { name: string; role: string; pan: string; dob: string; mobile: string; address: string; share: string; experience: string };
export const PARTY_FIELDS: SheetInput[] = [
  { key: "name", label: "Name (as per PAN)" },
  { key: "role", label: "Designation", type: "choice", options: PARTY_ROLES },
  { key: "pan", label: "PAN" },
  { key: "dob", label: "Date of birth", type: "date" },
  { key: "mobile", label: "Mobile number" },
  { key: "address", label: "Residential address", type: "long" },
  { key: "share", label: "Profit share or holding (%)" },
  { key: "experience", label: "Total experience (years)" },
];

/** Up to 12 key persons; anything blank or unknown is dropped. */
export function cleanParties(input: unknown): Party[] {
  const rows = Array.isArray(input) ? input.slice(0, 12) : [];
  return rows
    .map((r) => {
      const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
      const out = {} as Party;
      for (const f of PARTY_FIELDS) out[f.key as keyof Party] = String(typeof o[f.key] === "string" || typeof o[f.key] === "number" ? o[f.key] : "").trim().slice(0, f.type === "long" ? 300 : 120);
      if (out.pan) out.pan = out.pan.toUpperCase();
      return out;
    })
    .filter((p) => p.name);
}

export const SHEET_DEFINITIONS = { personal: PERSONAL, business: BUSINESS, property: PROPERTY, loan: LOAN, coApplicant: CO_APPLICANT, requirement: REQUIREMENT_INPUTS, course: COURSE, party: PARTY_FIELDS };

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

export type FormSheet = { applicant: Details; property: Details; loans: (Details & { lender?: string; type?: string; emi?: string })[]; coApplicants: Details[]; parties: Party[] };

/** What a customer typed into the extra boxes of the application form, with anything unknown dropped. */
export function cleanFormSheet(input: unknown): FormSheet {
  const s = (input ?? {}) as { applicant?: unknown; property?: unknown; loans?: unknown; coApplicants?: unknown };
  const loanKeys: SheetInput[] = [{ key: "lender", label: "" }, { key: "type", label: "" }, { key: "emi", label: "" }, ...LOAN];
  return {
    applicant: cleanDetails(s.applicant, APPLICANT_DETAILS),
    property: cleanDetails(s.property, FILE_INPUTS),
    loans: (Array.isArray(s.loans) ? s.loans.slice(0, 15) : []).map((l) => cleanDetails(l, loanKeys)),
    coApplicants: (Array.isArray(s.coApplicants) ? s.coApplicants.slice(0, 3) : []).map((c) => cleanDetails(c, [...CO_APPLICANT, ...APPLICANT_DETAILS])),
    parties: cleanParties((s as { parties?: unknown }).parties),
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
