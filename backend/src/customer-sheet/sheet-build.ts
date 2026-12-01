// Lays out the Customer Details Sheet the way bankers receive it: applicants side by side, then business, references, trade
// references and property, with the running loans on a page of their own. Pure: it returns a grid that is drawn as PDF or Excel.
import { BUSINESS, LOAN, PARTY_FIELDS, PERSONAL, PROPERTY, REQUIREMENT_INPUTS, cleanParties, rupeeNumber, type Details } from "./sheet-fields";

/** "head" is a section bar, "mark" a column heading, "label" the name of a detail. */
export type Cell = { text: string; span?: number; bold?: boolean; fill?: "head" | "mark" | "label"; align?: "left" | "center" | "right" };
export type Grid = { name: string; landscape: boolean; widths: number[]; rows: Cell[][] };
/** Whose sheet it is and which file, written in the heading of every page. */
export type Brand = { title?: string; company: string; contact: string; address: string; reference: string; customer: string; date: string };

type Day = Date | string | null | undefined;
export type LoanRecord = { lenderName: string; loanType: string | null; emi: unknown; applicantId: string | null; details: unknown; outstanding?: unknown; monthsLeft?: number | null; counted?: boolean; note?: string | null };
export type SheetApplication = {
  applicationNo: string;
  requestedAmount: unknown;
  tenureMonths?: number | null;
  purpose?: string | null;
  loanProduct?: { name: string } | null;
  lender?: { name: string } | null;
  sheetProperty: unknown;
  creditEvaluation?: { propertyValue: unknown } | null;
  applicants: { id: string; isPrimary: boolean; relation?: string | null; employmentType?: string | null; constitution?: string | null; name: string; phone: string | null; email: string | null; dateOfBirth: Day; pan: string | null; aadhaarLast4: string | null; address: string | null; city: string | null; pincode: string | null; employerName: string | null; monthlyIncome: unknown; cibilScore: number | null; details: unknown }[];
  sheetParties?: unknown;
  references: { name: string; phone: string; relation: string | null; address: string | null; kind: string; applicantId: string | null; yearsKnown?: string | null; occupation?: string | null }[];
  existingLoans: LoanRecord[];
};

type Applicant = SheetApplication["applicants"][number];
const bag = (v: unknown): Details => (v && typeof v === "object" ? (v as Details) : {});
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const indian = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
/** A figure is written the Indian way; anything typed in words ("4 CR") stays as typed. */
export const amount = (v: unknown) => {
  const n = rupeeNumber(text(v));
  return n === null ? text(v) : indian(n);
};
export const date = (v: Day) => {
  if (!v) return "";
  const s = v instanceof Date ? v.toISOString() : String(v);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
};

/** "SELF_EMPLOYED" -> "Self employed" */
const words = (v: unknown) => text(v).toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()).replace(/\bllp\b/i, "LLP");

type Row = { key: string; label: string; of: (a: Applicant) => string };
const detail = (key: string, label: string): Row => ({ key, label, of: (a) => bag(a.details)[key] ?? "" });
const personal = (key: string) => detail(key, PERSONAL.find((f) => f.key === key)!.label);

const PERSON_ROWS: Row[] = [
  { key: "name", label: "Full name (as per PAN)", of: (a) => a.name },
  { key: "relation", label: "Relationship with applicant", of: (a) => (a.isPrimary ? "Self" : (a.relation ?? "")) },
  { key: "mobile", label: "Mobile number", of: (a) => a.phone ?? "" },
  { key: "email", label: "Personal email address", of: (a) => a.email ?? "" },
  { key: "dob", label: "Date of birth", of: (a) => date(a.dateOfBirth) },
  personal("salutation"),
  personal("gender"),
  personal("maidenName"),
  { key: "pan", label: "PAN", of: (a) => a.pan ?? "" },
  { key: "aadhaar", label: "Aadhaar (last 4 digits)", of: (a) => a.aadhaarLast4 ?? "" },
  personal("passportNo"),
  personal("passportExpiry"),
  personal("drivingLicenceNo"),
  personal("voterId"),
  personal("placeOfBirth"),
  personal("nationality"),
  personal("residentStatus"),
  personal("maritalStatus"),
  personal("dependants"),
  personal("education"),
  personal("religion"),
  personal("category"),
  { key: "address", label: "Present residential address", of: (a) => [a.address, a.city && !a.address?.toLowerCase().includes(a.city.toLowerCase()) ? a.city : null, a.pincode && !a.address?.includes(a.pincode) ? a.pincode : null].filter(Boolean).join(", ") },
  personal("landmark"),
  personal("residenceType"),
  personal("currentSince"),
  personal("yearsAtResidence"),
  personal("residenceLandline"),
  personal("permanentAddress"),
  personal("mailingAddress"),
  personal("fatherName"),
  personal("motherName"),
  personal("motherMaidenName"),
  personal("spouseName"),
  personal("spouseWorking"),
  personal("spouseIncome"),
  personal("relativeOfDirector"),
  personal("relativeOfSenior"),
  { key: "monthlyIncome", label: "Monthly income (Rs)", of: (a) => amount(a.monthlyIncome) },
  { key: "cibil", label: "CIBIL score", of: (a) => text(a.cibilScore) },
];
/** What the person owns and holds, as the banks' "financial details" ask. */
const FINANCIAL_ROWS: Row[] = ["savingsDeposits", "otherProperties", "pfBalance", "insurancePolicies", "sharesValue", "vehicles", "creditCards", "firstProperty"].map(personal);
const BUSINESS_ROWS: Row[] = [
  { key: "employmentType", label: "Occupation", of: (a) => words(a.employmentType) },
  { key: "businessName", label: "Company / business name", of: (a) => a.employerName ?? "" },
  { key: "constitution", label: "Constitution of business", of: (a) => words(a.constitution) },
  ...BUSINESS.map((f): Row => (f.type === "date" ? { key: f.key, label: f.label, of: (a) => date(bag(a.details)[f.key]) } : detail(f.key, f.label))),
];
const isBank = (key: string) => /^bank\d/.test(key);

/** What is being asked for, from the file itself. */
const REQUIREMENT: { key: string; label: string; of: (app: SheetApplication) => string }[] = [
  { key: "loanProduct", label: "Loan product", of: (a) => a.loanProduct?.name ?? "" },
  { key: "loanAmountRequired", label: "Loan amount required (Rs)", of: (a) => amount(a.requestedAmount) },
  { key: "loanTenure", label: "Tenure required (months)", of: (a) => text(a.tenureMonths) },
  { key: "loanPurpose", label: "Purpose of loan", of: (a) => a.purpose ?? "" },
  { key: "lender", label: "Bank / NBFC", of: (a) => a.lender?.name ?? "" },
  // what the customer or the team filled in about the facility, kept with the file
  ...REQUIREMENT_INPUTS.map((f) => ({ key: f.key, label: f.label, of: (a: SheetApplication) => text(bag(a.sheetProperty)[f.key]) })),
];

export const DECLARATION =
  "I/We confirm that the details given in this sheet are true and complete to the best of my/our knowledge, and agree that they may be shared with banks and NBFCs for assessing this loan application.";

const LOAN_COLUMNS = [
  { key: "loan.lender", label: "Bank / NBFC", width: 15 },
  { key: "loan.security", label: LOAN[0]!.label, width: 24 },
  { key: "loan.borrower", label: "Borrower name", width: 17 },
  { key: "loan.amount", label: "Loan amount (Rs)", width: 11 },
  { key: "loan.type", label: "Type of loan", width: 9 },
  { key: "loan.emi", label: "EMI (Rs)", width: 9 },
  { key: "loan.tenure", label: "Tenure (months)", width: 8 },
  { key: "loan.start", label: "EMI start date", width: 10 },
  { key: "loan.account", label: "EMI repayment bank account", width: 17 },
];

/**
 * Further loan columns some bankers ask for. They are never in the standard form and are not asked on any other screen: what
 * is not already on the loan is typed while exporting.
 */
export const EXTRA_COLUMNS = [
  { key: "loan.outstanding", label: "Outstanding amount", width: 11 },
  { key: "loan.monthsLeft", label: "Balance tenor (months)", width: 9 },
  { key: "loan.closing", label: "To be closed / balance transfer", width: 11 },
  { key: "loan.remarks", label: "Remarks", width: 16 },
  { key: "loan.rate", label: "Interest rate %", width: 8 },
  { key: "loan.accountNo", label: "Loan account number", width: 15 },
  { key: "loan.endDate", label: "EMI end date", width: 10 },
  { key: "loan.emisPaid", label: "EMIs paid", width: 7 },
  { key: "loan.delays", label: "Delays or bounces", width: 11 },
  { key: "loan.secured", label: "Secured / unsecured", width: 10 },
];

/** A column the team named themselves: "custom:Foreclosure charges". No commas, as the chosen list is sent comma-separated. */
export const CUSTOM_COLUMN = /^custom:[^,]{2,40}$/;
/** A line the team named themselves in another part of the sheet: "custom@personal:Blood group". */
export const CUSTOM_PERSON = /^custom@(personal|business|references):[^,]{2,40}$/;
export const CUSTOM_FILE = /^custom@(requirement|property):[^,]{2,40}$/;
const customIn = (chosen: string[], segment: string) => chosen.filter((k) => (CUSTOM_PERSON.test(k) || CUSTOM_FILE.test(k)) && k.startsWith(`custom@${segment}:`)).map((key) => ({ key, label: key.slice(key.indexOf(":") + 1) }));
const columnFor = (key: string) => ({ key, label: key.slice("custom:".length), width: 12 });

/** What an extra column shows for one loan: what was typed at export, else what the loan record already says. */
export function extraValue(loan: LoanRecord, key: string): string {
  const typed = bag(loan.details)[`x.${key}`];
  if (typed) return typed;
  if (key === "loan.outstanding") return amount(loan.outstanding);
  if (key === "loan.monthsLeft") return text(loan.monthsLeft);
  if (key === "loan.closing") return loan.counted === false ? "Yes" : "";
  if (key === "loan.remarks") return loan.note ?? "";
  return "";
}

export type Choice = { key: string; label: string; group: string };
/** Everything that can be put on a sheet, for the customised form. */
export const CHOICES: Choice[] = [
  ...REQUIREMENT.map((r) => ({ key: r.key, label: r.label, group: "Loan requirement" })),
  ...PERSON_ROWS.map((r) => ({ key: r.key, label: r.label, group: "Personal details" })),
  ...FINANCIAL_ROWS.map((r) => ({ key: r.key, label: r.label, group: "Financial details" })),
  ...BUSINESS_ROWS.filter((r) => !isBank(r.key)).map((r) => ({ key: r.key, label: r.label, group: "Employment / business details" })),
  { key: "partners", label: "Partners / directors of the firm or company", group: "Partners / directors" },
  ...BUSINESS_ROWS.filter((r) => isBank(r.key)).map((r) => ({ key: r.key, label: r.label, group: "Bank accounts" })),
  { key: "references", label: "Personal references", group: "References" },
  { key: "tradeReferences", label: "Business references (self-employed)", group: "References" },
  ...PROPERTY.map((f) => ({ key: f.key, label: f.label, group: "Property offered as security" })),
  ...LOAN_COLUMNS.map((c) => ({ key: c.key, label: c.label, group: "Existing loans" })),
  { key: "declaration", label: "Declaration and signatures", group: "Declaration" },
  { key: "photograph", label: "Photograph box", group: "Personal details" },
  ...EXTRA_COLUMNS.map((c) => ({ key: c.key, label: c.label, group: "Extra loan columns (asked while exporting)" })),
];
export const isChoice = (key: string) => CUSTOM_COLUMN.test(key) || CUSTOM_PERSON.test(key) || CUSTOM_FILE.test(key) || CHOICES.some((c) => c.key === key);

/** The ready-made short form: what bankers ask for at login. Aadhaar, income and CIBIL are added only when chosen. */
/** What a banker is not given unless asked: identity numbers, religion and category, income and score, and the bank-relative declarations. */
const NOT_IN_STANDARD = ["aadhaar", "monthlyIncome", "cibil", "religion", "category", "passportNo", "passportExpiry", "drivingLicenceNo", "voterId", "relativeOfDirector", "relativeOfSenior", "firstProperty"];
/** The full application form: everything the banks' own forms ask, in their words. A banker who wants less gets a customised one. */
export const STANDARD = CHOICES.map((c) => c.key).filter((k) => !NOT_IN_STANDARD.includes(k) && !EXTRA_COLUMNS.some((c) => c.key === k));

export function buildSheet(app: SheetApplication, chosen: string[] = STANDARD): Grid[] {
  const want = new Set(chosen);
  const people = [...app.applicants].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  const columns = Math.max(1, people.length);
  const blank = Array.from({ length: columns }, (_, i) => i);
  const rows: Cell[][] = [];
  const heading = (title: string) => rows.push([{ text: title, span: columns + 1, bold: true, fill: "head" }]);
  const label = (s: string): Cell => ({ text: s, bold: true, fill: "label" });
  const perPerson = (name: string, of: (a: Applicant, i: number) => string) => rows.push([label(name), ...blank.map((i): Cell => ({ text: people[i] ? of(people[i]!, i) : "" }))]);
  const wide = (name: string, value: string) => rows.push([label(name), { text: value, span: columns }]);
  const who = () => rows.push([{ text: "Particulars", bold: true, fill: "mark" }, ...blank.map((i): Cell => ({ text: i === 0 ? "Applicant" : `Co-applicant ${i}`, bold: true, fill: "mark" }))]);

  // What was typed for the team's own lines: file-wide ones are kept with the property details, a person's with that person.
  const ofFile = (key: string) => bag(app.sheetProperty)[`x.${key}`] ?? "";
  const ofPerson = (key: string) => (a: Applicant) => bag(a.details)[`x.${key}`] ?? "";

  const requirement = REQUIREMENT.filter((r) => want.has(r.key));
  const moreRequirement = customIn(chosen, "requirement");
  if (requirement.length || moreRequirement.length) {
    heading("Loan requirement");
    for (const r of requirement) wide(r.label, r.of(app));
    for (const c of moreRequirement) wide(c.label, ofFile(c.key));
  }

  const personRows = PERSON_ROWS.filter((r) => want.has(r.key));
  const morePersonal = customIn(chosen, "personal");
  if (personRows.length || morePersonal.length) {
    heading("Personal details");
    who();
    if (want.has("photograph")) perPerson("Photograph (sign across)", () => "\n\n\n\n\n");
    for (const r of personRows) perPerson(r.label, r.of);
    for (const c of morePersonal) perPerson(c.label, ofPerson(c.key));
  }
  const financialRows = FINANCIAL_ROWS.filter((r) => want.has(r.key));
  if (financialRows.length) {
    heading("Financial details");
    who();
    for (const r of financialRows) perPerson(r.label, r.of);
  }
  const businessRows = BUSINESS_ROWS.filter((r) => want.has(r.key) && !isBank(r.key));
  const moreBusiness = customIn(chosen, "business");
  if (businessRows.length || moreBusiness.length) {
    heading("Employment / business details");
    who();
    for (const r of businessRows) perPerson(r.label, r.of);
    for (const c of moreBusiness) perPerson(c.label, ofPerson(c.key));
  }
  const bankRows = BUSINESS_ROWS.filter((r) => want.has(r.key) && isBank(r.key));
  if (bankRows.length) {
    heading("Bank accounts");
    who();
    for (const r of bankRows) perPerson(r.label, r.of);
  }

  const known = new Set(people.map((p) => p.id));
  if (want.has("references")) {
    heading("Personal references");
    who();
    // A reference noted against nobody belongs to the main applicant.
    const of = (i: number) => app.references.filter((r) => r.kind !== "TRADE" && (r.applicantId && known.has(r.applicantId) ? r.applicantId === people[i]?.id : i === 0));
    const most = Math.max(2, ...people.map((_, i) => of(i).length));
    for (let n = 0; n < most; n++) {
      perPerson(`Reference ${n + 1}: name`, (_, i) => of(i)[n]?.name ?? "");
      perPerson("Relationship", (_, i) => of(i)[n]?.relation ?? "");
      perPerson("Years known", (_, i) => of(i)[n]?.yearsKnown ?? "");
      perPerson("Occupation", (_, i) => of(i)[n]?.occupation ?? "");
      perPerson("Mobile number", (_, i) => of(i)[n]?.phone ?? "");
      perPerson("Address", (_, i) => of(i)[n]?.address ?? "");
    }
  }

  const moreReferences = customIn(chosen, "references");
  if (moreReferences.length) {
    if (!want.has("references")) { heading("References"); who(); }
    for (const c of moreReferences) perPerson(c.label, ofPerson(c.key));
  }

  const trade = app.references.filter((r) => r.kind === "TRADE");
  // a file where everyone is salaried has no business to give references for
  const allSalaried = people.length > 0 && people.every((p) => p.employmentType === "SALARIED");
  if (want.has("tradeReferences") && (trade.length || !allSalaried)) {
    heading("Business references (for self-employed applicants)");
    for (let n = 0; n < Math.max(2, trade.length); n++) {
      wide(`Reference ${n + 1}: name`, trade[n]?.name ?? "");
      wide("Relationship", trade[n]?.relation ?? "");
      wide("Years known", trade[n]?.yearsKnown ?? "");
      wide("Occupation / business", trade[n]?.occupation ?? "");
      wide("Mobile number", trade[n]?.phone ?? "");
      wide("Address", trade[n]?.address ?? "");
    }
  }

  const property = bag(app.sheetProperty);
  const shownProperty = PROPERTY.filter((f) => want.has(f.key));
  const moreProperty = customIn(chosen, "property");
  if (shownProperty.length || moreProperty.length) {
    heading("Property offered as security");
    for (const f of shownProperty) {
      const value = f.key === "marketValue" ? amount(property.marketValue || app.creditEvaluation?.propertyValue) : f.key === "agreementValue" ? amount(property.agreementValue) : (property[f.key] ?? "");
      wide(f.label, value);
    }
    for (const c of moreProperty) wide(c.label, ofFile(c.key));
  }

  // signed at the foot of the details, one space for each person
  if (want.has("declaration")) {
    heading("Declaration");
    rows.push([{ text: DECLARATION, span: columns + 1 }]);
    perPerson("Name", (a) => a.name);
    perPerson("Signature", () => "\n\n");
    perPerson("Date and place", () => "");
  }

  const grids: Grid[] = [];
  if (rows.length) grids.push({ name: "Customer details", landscape: columns > 2, widths: [columns === 1 ? 24 : 21, ...blank.map(() => (columns === 1 ? 46 : 26))], rows });

  // The people behind a firm or company, as in the banks' "partners / directors details" table.
  if (want.has("partners")) {
    const parties = cleanParties(app.sheetParties);
    const cols = [{ f: PARTY_FIELDS[0]!, w: 20 }, { f: PARTY_FIELDS[1]!, w: 14 }, { f: PARTY_FIELDS[2]!, w: 11 }, { f: PARTY_FIELDS[3]!, w: 10 }, { f: PARTY_FIELDS[4]!, w: 11 }, { f: PARTY_FIELDS[5]!, w: 22 }, { f: PARTY_FIELDS[6]!, w: 12 }, { f: PARTY_FIELDS[7]!, w: 10 }];
    const value = (p: (typeof parties)[number], key: string) => (key === "dob" ? date(p.dob) : (p[key as keyof typeof p] ?? ""));
    grids.push({
      name: "Partners and directors",
      landscape: true,
      widths: [6, ...cols.map((c) => c.w)],
      rows: [
        [{ text: "Partners / directors details (for a partnership firm, LLP, private or public limited company, HUF or trust)", span: cols.length + 1, bold: true, fill: "head" }],
        [{ text: "No.", bold: true, fill: "mark", align: "center" }, ...cols.map((c): Cell => ({ text: c.f.label, bold: true, fill: "mark", align: "center" }))],
        ...Array.from({ length: Math.max(3, parties.length) }, (_, n): Cell[] => [{ text: String(n + 1), align: "center" }, ...cols.map((c): Cell => ({ text: parties[n] ? value(parties[n]!, c.f.key) : "" }))]),
      ],
    });
  }

  const extras = [...EXTRA_COLUMNS.filter((c) => want.has(c.key)), ...chosen.filter((k) => CUSTOM_COLUMN.test(k)).map(columnFor)];
  const cols = [...LOAN_COLUMNS.filter((c) => want.has(c.key)), ...extras];
  if (cols.length) {
    const primary = people[0];
    const loans = app.existingLoans.map((l) => {
      const d = bag(l.details);
      return {
        ...Object.fromEntries(extras.map((c) => [c.key, extraValue(l, c.key)])),
        "loan.lender": l.lenderName,
        "loan.security": d.security ?? "",
        "loan.borrower": d.borrower || people.find((p) => p.id === l.applicantId)?.name || primary?.name || "",
        "loan.amount": amount(d.amount),
        "loan.type": l.loanType ?? "",
        "loan.emi": amount(l.emi),
        "loan.tenure": d.tenure ?? "",
        "loan.start": date(d.emiStart),
        "loan.account": d.repayAccount ?? "",
      } as Record<string, string>;
    });
    const total = (values: unknown[]) => {
      const sum = values.reduce<number>((s, v) => s + (rupeeNumber(text(v)) ?? 0), 0);
      return sum ? indian(sum) : ""; // nothing filled in yet is left blank, not shown as zero
    };
    const table: Cell[][] = [
      [{ text: `Existing loans and EMIs: ${primary?.name ?? ""}`, span: cols.length + 1, bold: true, fill: "head" }],
      [{ text: "No.", bold: true, fill: "mark", align: "center" }, ...cols.map((c): Cell => ({ text: c.label, bold: true, fill: "mark", align: "center" }))],
      ...(loans.length ? loans : [{} as Record<string, string>]).map((l, n): Cell[] => [
        { text: String(n + 1), align: "center" },
        ...cols.map((c): Cell => ({ text: l[c.key] ?? "", align: c.key === "loan.amount" || c.key === "loan.emi" ? "right" : "left" })),
      ]),
      [
        { text: "Total", bold: true, fill: "label", align: "center" },
        ...cols.map((c): Cell => ({ text: c.key === "loan.amount" ? total(app.existingLoans.map((l) => bag(l.details).amount)) : c.key === "loan.emi" ? total(app.existingLoans.map((l) => l.emi)) : "", bold: true, fill: "label", align: "right" })),
      ],
    ];
    grids.push({ name: "Running loans", landscape: true, widths: [7, ...cols.map((c) => c.width)], rows: table });
  }
  return grids;
}
