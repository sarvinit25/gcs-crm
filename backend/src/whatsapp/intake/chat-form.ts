// The short list Ria asks on WhatsApp: enough to understand the case and call back. Everything else is filled in later on the
// application form. Which questions show depends on the loan and on what the customer said they are.
//
// A question keeps the website form's key where it means the same thing, so the lead's summary and figures read it as before.
// "youAre" is not a question here: it is the answer to "What do you do?", asked with the basics.

import type { IntakeField, IntakeLoan } from "./intake-guide";

type When = { key: string; values: string[] };

const choice = (key: string, label: string, options: string[], showWhen?: When): IntakeField => ({ key, label, kind: "choice", options, ...(showWhen ? { showWhen } : {}) });
const text = (key: string, label: string, showWhen?: When): IntakeField => ({ key, label, kind: "text", ...(showWhen ? { showWhen } : {}) });
const amount = (key: string, label: string, showWhen?: When, allowZero = false): IntakeField => ({ key, label, kind: "amount", ...(showWhen ? { showWhen } : {}), ...(allowZero ? { allowZero: true } : {}) });

const LAP = ["loan-against-property", "micro-lap", "dlod", "overdraft-limit"];
/** Loans secured on a property the customer owns, or is buying. */
const ON_PROPERTY = [...LAP, "balance-transfer", "lease-rental-discounting", "education-infrastructure-loan"];
const BUSINESS = ["business-loan", "micro-business-loan", "cgtmse", "machine-loan", "working-capital-term-loan", "cash-credit", "unsecured-dod", "project-funding", "private-funding", "professional-loan"];

const HOME_BUYING = ["Home Loan", "NRI Home Loan"];
const HOME_BUILT = ["Home Loan Balance Transfer", "Home Loan Balance Transfer + Top-Up", "Home Loan Top-Up", "Home Renovation Loan", "Home Extension Loan", "Home Construction Loan"];

export const OWNER_CHOICES = ["Owned by me", "Jointly owned", "Owned by family", "Being purchased"];
export const LOAN_ON_IT = ["No loan on it", "Loan running on it"];

function purpose(slug: string): IntakeField[] {
  if (slug === "home-loan") return [choice("homeLoanType", "What is the home loan for?", ["Home Loan", "Resale Property Home Loan", "Home Construction Loan", "Home Renovation Loan", "Home Extension Loan", "Home Loan Balance Transfer", "Home Loan Balance Transfer + Top-Up", "Home Loan Top-Up", "NRI Home Loan", "Other"])];
  if (LAP.includes(slug)) return [choice("purpose", "Purpose of the loan", ["Property purchase", "Business expansion", "Working capital", "Machinery or stock", "Balance transfer + top-up", "Personal need", "Other"])];
  if (BUSINESS.includes(slug)) return [choice("purpose", "Purpose of the loan", ["Business expansion", "Working capital", "Machinery or stock", "Balance transfer + top-up", "Other"])];
  if (slug === "personal-loan") return [choice("purpose", "Purpose of the loan", ["Medical", "Education or marriage", "Travel", "Home expenses", "Repaying other loans", "Other"])];
  return [];
}

function property(slug: string): IntakeField[] {
  const kinds = ["Residential", "Commercial", "Industrial", "Other"];
  if (slug === "home-loan") {
    return [
      // a flat or house being bought: how it is being bought, and nothing more about it for now
      choice("purchaseType", "What kind of purchase is it?", ["Resale purchase", "Builder purchase", "Under construction"], { key: "homeLoanType", values: HOME_BUYING }),
      text("propertyArea", "Area and city of the property"),
      amount("agreementValue", "Approximate price of the property", { key: "homeLoanType", values: [...HOME_BUYING, "Resale Property Home Loan"] }),
      amount("propertyValue", "Approximate market value of the property", { key: "homeLoanType", values: HOME_BUILT }),
      choice("ownershipStatus", "Property ownership and loan on it", [...OWNER_CHOICES, ...LOAN_ON_IT], { key: "homeLoanType", values: HOME_BUILT }),
      choice("chatOwner", "Owner of the property", ["Owned by me", "Jointly owned", "Owned by family"], { key: "ownershipStatus", values: LOAN_ON_IT }),
      choice("chatLoanOnIt", "Is there a loan on it now?", ["Yes", "No"], { key: "ownershipStatus", values: ["Owned by me", "Jointly owned", "Owned by family"] }),
    ];
  }
  if (!ON_PROPERTY.includes(slug)) return [];
  return [
    choice("propertyKind", "Type of property", kinds),
    text("propertyArea", "Area and city of the property"),
    amount("propertyValue", "Approximate market value of the property"),
    // one list with all six; whichever half is not answered by the pick is asked next
    choice("ownershipStatus", "Property ownership and loan on it", [...OWNER_CHOICES, ...LOAN_ON_IT]),
    choice("chatOwner", "Owner of the property", ["Owned by me", "Jointly owned", "Owned by family"], { key: "ownershipStatus", values: LOAN_ON_IT }),
    choice("chatLoanOnIt", "Is there a loan on it now?", ["Yes", "No"], { key: "ownershipStatus", values: ["Owned by me", "Jointly owned", "Owned by family"] }),
    choice("purchaseType", "What kind of purchase is it?", ["Resale purchase", "Builder purchase", "Under construction"], { key: "ownershipStatus", values: ["Being purchased"] }),
  ];
}

/** The lender is asked only where an existing loan is being moved. */
function transfer(slug: string): IntakeField[] {
  const label = "Which bank or NBFC has the loan now?";
  if (slug === "balance-transfer" || slug === "loan-consolidation" || slug === "car-refinance") return [text("bank", label)];
  if (slug === "home-loan") return [text("bank", label, { key: "homeLoanType", values: ["Home Loan Balance Transfer", "Home Loan Balance Transfer + Top-Up", "Home Loan Top-Up"] })];
  if (LAP.includes(slug) || BUSINESS.includes(slug)) return [text("bank", label, { key: "purpose", values: ["Balance transfer + top-up"] })];
  return [];
}

function work(): IntakeField[] {
  const salaried: When = { key: "youAre", values: ["Salaried"] };
  const business: When = { key: "youAre", values: ["Business Owner", "Proprietor", "Partner", "Director"] };
  const professional: When = { key: "youAre", values: ["Professional"] };
  const selfEmployed: When = { key: "youAre", values: [...business.values, ...professional.values] };
  const years = ["Less than 2 years", "2 to 3 years", "3 to 5 years", "More than 5 years"];
  return [
    text("employerName", "Name of your company", salaried),
    choice("totalExperience", "Total work experience so far", ["Less than 1 year", "1 to 3 years", "3 to 5 years", "More than 5 years"], salaried),
    amount("netSalary", "Monthly take-home salary", salaried),
    text("businessType", "Your business name and what it does", business),
    choice("yearsInBusiness", "Business running since how long?", years, business),
    text("practiceName", "Your profession and practice name", professional),
    choice("practiceYears", "Practising since how long?", years, professional),
    amount("annualProfit", "Yearly income as per your latest ITR", selfEmployed),
    choice("itrYears", "ITR filed for how many years?", ["1 year", "2 years", "3 years or more", "Not filing"], selfEmployed),
    // a doctor, CA or other professional is not asked about GST
    choice("gstRegistered", "GST", ["Applicable", "Not applicable"], business),
  ];
}

function rest(): IntakeField[] {
  const joint: When = { key: "coApplicant", values: ["Yes"] };
  return [
    choice("coApplicant", "Will a co-applicant join you?", ["Yes", "No"]),
    choice("coApplicantRelation", "How is the co-applicant related to you?", ["Spouse", "Father", "Mother", "Brother", "Sister", "Son", "Daughter", "Business partner", "Other"], joint),
    choice("coApplicantWork", "Is the co-applicant salaried or self-employed?", ["Salaried", "Self-employed"], joint),
    amount("existingEmi", "Total EMI you pay every month", undefined, true),
    amount("rentalMonthly", "Monthly rent you receive", undefined, true),
    choice("cibilKnown", "Roughly what is your CIBIL score?", ["750 or above", "700 to 749", "650 to 699", "Below 650", "I don't know"]),
    choice("creditConcern", "Any delay, overdue or settlement on your credit?", ["Nothing that I know of", "EMI delay or bounce", "Overdue", "Loan settlement", "Write-off", "Cheque bounce", "Credit card overdue", "CIBIL reporting issue", "Other"]),
    text("creditConcernNote", "A line about it, if you can", { key: "creditConcern", values: ["EMI delay or bounce", "Overdue", "Loan settlement", "Write-off", "Cheque bounce", "Credit card overdue", "CIBIL reporting issue"] }),
    choice("appliedElsewhere", "Have you applied for this loan with another bank or NBFC?", ["Yes", "No"]),
    text("appliedBank", "Which bank or NBFC?", { key: "appliedElsewhere", values: ["Yes"] }),
    choice("appliedStatus", "Where does that application stand?", ["Under process", "Approved / Sanctioned", "Declined", "On hold", "Withdrawn"], { key: "appliedElsewhere", values: ["Yes"] }),
    text("appliedRemarks", "Any reason or remark they gave?", { key: "appliedStatus", values: ["Declined", "On hold"] }),
    choice("callTime", "Best time for our expert to call you", ["Morning (9 am to 12 noon)", "Afternoon (12 noon to 4 pm)", "Evening (4 pm to 8 pm)", "Any time"]),
  ];
}

/** The questions of one loan's WhatsApp chat, in the order they are asked. */
export function chatFields(slug: string): IntakeField[] {
  return [...purpose(slug), ...property(slug), ...transfer(slug), ...work(), ...rest()];
}

/** Answers about the person carry over to a second loan; the section names are the website form's. */
const SECTION: Record<string, string> = {
  ...Object.fromEntries(work().map((f) => [f.key, "Your work and income"])),
  existingEmi: "Your existing loans and credit", cibilKnown: "Your existing loans and credit", creditConcern: "Your existing loans and credit", creditConcernNote: "Your existing loans and credit",
  rentalMonthly: "More about your finances",
};

/**
 * The loan as the CRM knows it: the chat's questions first, then the rest of the website's second form, which Ria no longer
 * asks but still reads (website entries, phone calls, and anything a customer volunteers).
 */
export function withChatForm(slug: string, loan: IntakeLoan): IntakeLoan {
  const chat = chatFields(slug).map((f) => (SECTION[f.key] ? { ...f, section: SECTION[f.key]! } : f));
  const keys = new Set(chat.map((f) => f.key));
  return { ...loan, fields: [...chat, ...loan.fields.filter((f) => !keys.has(f.key))] };
}
