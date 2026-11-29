// Lays out the Customer Details Sheet the way bankers receive it: applicants side by side, then business, references, trade
// references and property, with the running loans on a page of their own. Pure: it returns a grid that is drawn as PDF or Excel.
import { BUSINESS, LOAN, PERSONAL, PROPERTY, rupeeNumber, type Details } from "./sheet-fields";

export type Cell = { text: string; span?: number; bold?: boolean; fill?: "head" | "mark"; align?: "left" | "center" | "right" };
export type Grid = { name: string; landscape: boolean; widths: number[]; rows: Cell[][] };

type Day = Date | string | null | undefined;
export type LoanRecord = { lenderName: string; loanType: string | null; emi: unknown; applicantId: string | null; details: unknown; outstanding?: unknown; monthsLeft?: number | null; counted?: boolean; note?: string | null };
export type SheetApplication = {
  applicationNo: string;
  requestedAmount: unknown;
  sheetProperty: unknown;
  creditEvaluation?: { propertyValue: unknown } | null;
  applicants: { id: string; isPrimary: boolean; name: string; phone: string | null; email: string | null; dateOfBirth: Day; pan: string | null; aadhaarLast4: string | null; address: string | null; city: string | null; pincode: string | null; employerName: string | null; monthlyIncome: unknown; cibilScore: number | null; details: unknown }[];
  references: { name: string; phone: string; relation: string | null; address: string | null; kind: string; applicantId: string | null }[];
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

type Row = { key: string; label: string; of: (a: Applicant) => string };
const detail = (key: string, label: string): Row => ({ key, label, of: (a) => bag(a.details)[key] ?? "" });
const personal = (key: string) => detail(key, PERSONAL.find((f) => f.key === key)!.label);

const PERSON_ROWS: Row[] = [
  { key: "name", label: "Customer name", of: (a) => a.name },
  { key: "mobile", label: "Mobile no.", of: (a) => a.phone ?? "" },
  { key: "dob", label: "Date of birth", of: (a) => date(a.dateOfBirth) },
  { key: "pan", label: "PAN", of: (a) => a.pan ?? "" },
  { key: "aadhaar", label: "Aadhaar (last 4 digits)", of: (a) => a.aadhaarLast4 ?? "" },
  personal("placeOfBirth"),
  personal("maritalStatus"),
  personal("dependants"),
  personal("education"),
  { key: "email", label: "Personal email ID", of: (a) => a.email ?? "" },
  { key: "address", label: "Current residence address", of: (a) => [a.address, a.city && !a.address?.toLowerCase().includes(a.city.toLowerCase()) ? a.city : null, a.pincode && !a.address?.includes(a.pincode) ? a.pincode : null].filter(Boolean).join(", ") },
  personal("currentSince"),
  personal("permanentAddress"),
  personal("fatherName"),
  personal("motherName"),
  personal("motherMaidenName"),
  personal("spouseName"),
  { key: "monthlyIncome", label: "Monthly income", of: (a) => amount(a.monthlyIncome) },
  { key: "cibil", label: "CIBIL score", of: (a) => text(a.cibilScore) },
];
const BUSINESS_ROWS: Row[] = [{ key: "businessName", label: "Company / business name", of: (a) => a.employerName ?? "" }, ...BUSINESS.map((f) => detail(f.key, f.label))];

const LOAN_COLUMNS = [
  { key: "loan.lender", label: "Bank / financier", width: 15 },
  { key: "loan.security", label: LOAN[0]!.label, width: 24 },
  { key: "loan.borrower", label: "Borrower name", width: 17 },
  { key: "loan.amount", label: "Loan amount", width: 11 },
  { key: "loan.type", label: "Type", width: 9 },
  { key: "loan.emi", label: "EMI", width: 9 },
  { key: "loan.tenure", label: "Tenor (months)", width: 8 },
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
  ...PERSON_ROWS.map((r) => ({ key: r.key, label: r.label, group: "Applicant details" })),
  ...BUSINESS_ROWS.map((r) => ({ key: r.key, label: r.label, group: "Company / business details" })),
  { key: "references", label: "Personal references", group: "References" },
  { key: "tradeReferences", label: "Trade references (self-employed)", group: "References" },
  { key: "loanAmountRequired", label: "Loan amount required", group: "Mortgage property" },
  ...PROPERTY.map((f) => ({ key: f.key, label: f.label, group: "Mortgage property" })),
  ...LOAN_COLUMNS.map((c) => ({ key: c.key, label: c.label, group: "Running loans" })),
  ...EXTRA_COLUMNS.map((c) => ({ key: c.key, label: c.label, group: "Extra loan columns (asked while exporting)" })),
];
export const isChoice = (key: string) => CUSTOM_COLUMN.test(key) || CHOICES.some((c) => c.key === key);

/** The ready-made short form: what bankers ask for at login. Aadhaar, income and CIBIL are added only when chosen. */
export const STANDARD = CHOICES.map((c) => c.key).filter((k) => !["aadhaar", "monthlyIncome", "cibil"].includes(k) && !EXTRA_COLUMNS.some((c) => c.key === k));

export function buildSheet(app: SheetApplication, chosen: string[] = STANDARD): Grid[] {
  const want = new Set(chosen);
  const people = [...app.applicants].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  const columns = Math.max(2, people.length);
  const blank = Array.from({ length: columns }, (_, i) => i);
  const rows: Cell[][] = [];
  const heading = (title: string) => rows.push([{ text: title, span: columns + 1, bold: true, fill: "head", align: "center" }]);
  const label = (s: string): Cell => ({ text: s, bold: true });
  const perPerson = (name: string, of: (a: Applicant, i: number) => string) => rows.push([label(name), ...blank.map((i): Cell => ({ text: people[i] ? of(people[i]!, i) : "", align: "center" }))]);

  const personRows = PERSON_ROWS.filter((r) => want.has(r.key));
  const businessRows = BUSINESS_ROWS.filter((r) => want.has(r.key));
  if (personRows.length || businessRows.length || want.has("references")) {
    rows.push([{ text: "", fill: "head" }, ...blank.map((i): Cell => ({ text: i === 0 ? "Applicant details" : `Co-applicant ${i} details`, bold: true, fill: "head", align: "center" }))]);
  }
  for (const r of personRows) perPerson(r.label, r.of);
  if (businessRows.length) {
    heading("Company / business details");
    for (const r of businessRows) perPerson(r.label, r.of);
  }

  const known = new Set(people.map((p) => p.id));
  if (want.has("references")) {
    heading("References");
    // A reference noted against nobody belongs to the main applicant.
    const of = (i: number) => app.references.filter((r) => r.kind !== "TRADE" && (r.applicantId && known.has(r.applicantId) ? r.applicantId === people[i]?.id : i === 0));
    const most = Math.max(2, ...people.map((_, i) => of(i).length));
    for (let n = 0; n < most; n++) {
      perPerson(`Ref ${n + 1}: Name`, (_, i) => of(i)[n]?.name ?? "");
      perPerson("Relationship", (_, i) => of(i)[n]?.relation ?? "");
      perPerson("Mobile no.", (_, i) => of(i)[n]?.phone ?? "");
      perPerson("Address", (_, i) => of(i)[n]?.address ?? "");
    }
  }

  const wide = (name: string, value: string) => rows.push([label(name), { text: value, span: columns }]);
  if (want.has("tradeReferences")) {
    heading("Trade references (only for self-employed)");
    const trade = app.references.filter((r) => r.kind === "TRADE");
    for (let n = 0; n < Math.max(2, trade.length); n++) {
      wide(`Ref ${n + 1}: Name`, trade[n]?.name ?? "");
      wide("Relationship", trade[n]?.relation ?? "");
      wide("Mobile no.", trade[n]?.phone ?? "");
      wide("Address", trade[n]?.address ?? "");
    }
  }

  const property = bag(app.sheetProperty);
  const propertyRows: [string, string, string][] = [
    ["propertyAddress", "Mortgage property address", property.propertyAddress ?? ""],
    ["loanAmountRequired", "Loan amount required", amount(app.requestedAmount)],
    ["agreementValue", "Property agreement value", amount(property.agreementValue)],
    ["marketValue", "Property market value", amount(property.marketValue || app.creditEvaluation?.propertyValue)],
  ];
  if (propertyRows.some(([k]) => want.has(k))) {
    heading("Mortgage property details");
    for (const [k, name, value] of propertyRows) if (want.has(k)) wide(name, value);
  }

  const grids: Grid[] = [];
  if (rows.length) grids.push({ name: "Customer details", landscape: columns > 2, widths: [24, ...blank.map(() => 22)], rows });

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
      [{ text: `Running loans: ${primary?.name ?? ""}`, span: cols.length + 1, bold: true }],
      [{ text: "S.No.", bold: true, fill: "head", align: "center" }, ...cols.map((c): Cell => ({ text: c.label, bold: true, fill: "head", align: "center" }))],
      ...(loans.length ? loans : [{} as Record<string, string>]).map((l, n): Cell[] => [
        { text: String(n + 1), align: "center" },
        ...cols.map((c): Cell => ({ text: l[c.key] ?? "", align: c.key === "loan.amount" || c.key === "loan.emi" ? "right" : "left" })),
      ]),
      [
        { text: "Total", bold: true, align: "center" },
        ...cols.map((c): Cell => ({ text: c.key === "loan.amount" ? total(app.existingLoans.map((l) => bag(l.details).amount)) : c.key === "loan.emi" ? total(app.existingLoans.map((l) => l.emi)) : "", bold: true, align: "right" })),
      ],
    ];
    grids.push({ name: "Running loans", landscape: true, widths: [5, ...cols.map((c) => c.width)], rows: table });
  }
  return grids;
}
