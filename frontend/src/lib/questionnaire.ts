import { SEGMENTS, type QDef, type SegDef } from "./questionnaire-def";

export type TableData = { cols: { key: string; label: string }[]; rows: Record<string, string>[] };
export type QData = { v: Record<string, string>; tables: Record<string, TableData> };
export type LeadSeed = { name: string; phone: string; email: string | null; city: string | null; amount: string | null; source: string; createdAt: string; leadNo: number; address?: string | null; loanProduct: string | null; officer: string | null; serviceDivision?: string | null; serviceName?: string | null };

export type ColKind = "text" | "amount" | "percent" | "years" | "number" | "month" | "date" | "yesno" | "choice";
export type ColDef = { key: string; label: string; kind: ColKind; options?: string[]; /** Faint hint shown in an empty cell, gone once something is typed. */ ph?: string };
export type TableDef = {
  id: string;
  title: string;
  /** the yes or no question that opens the table; null = shown with its segment */
  gate: string | null;
  segment: number;
  startRows: number;
  rowName: (i: number) => string;
  cols: ColDef[];
  /** columns that add up into a total shown at the bottom, and the question number that total fills */
  totals?: { col: string; into?: string }[];
};

const SALARIED_ONLY = new Set(["desig", "gross", "net"]);
const SELF_EMPLOYED_ONLY = new Set(["to", "np"]);
/** The boxes about what a co-applicant earns. They apply only to a co-applicant who is an earning member. */
const INCOME_BOXES = new Set(["profile", "company", "desig", "since", "gross", "net", "to", "np"]);
/** In the co-applicant table, no income boxes for a co-applicant who does not earn; salary boxes make no sense for a business owner and turnover boxes none for a salaried person. An unchosen or "Other" profile keeps everything. */
export function cellApplies(tableId: string, key: string, row: Record<string, string>): boolean {
  if (tableId !== "co") return true;
  if ((row.earn ?? "").trim() === "No" && INCOME_BOXES.has(key)) return false;
  const profile = (row.profile ?? "").trim();
  if (profile === "Salaried") return !SELF_EMPLOYED_ONLY.has(key);
  if (["Proprietor", "Partner", "Director", "Professional"].includes(profile)) return !SALARIED_ONLY.has(key);
  return true;
}

const yn = ["Yes", "No"];
export const TABLES: TableDef[] = [
  {
    id: "itr", title: "ITR financials (last 2 years)", gate: null, segment: 5, startRows: 2,
    rowName: (i) => ["Latest year", "Previous year"][i] ?? `Year ${i + 1}`,
    cols: [
      { key: "year", label: "Financial or assessment year", kind: "text", ph: "AY / FY" },
      { key: "to", label: "Turnover (T/O) (₹)", kind: "amount" },
      { key: "np", label: "Net profit (NP) (₹)", kind: "amount" },
      { key: "dep", label: "Depreciation (₹)", kind: "amount" },
      { key: "int", label: "Bank interest (₹)", kind: "amount" },
    ],
  },
  {
    id: "co", title: "Co-applicants: details, and whether each one earns", gate: "6.1", segment: 6, startRows: 1, rowName: (i) => String(i + 1),
    cols: [
      { key: "rel", label: "Relationship", kind: "choice", options: ["Spouse", "Father", "Mother", "Son", "Daughter", "Brother", "Sister", "Partner", "Other"] },
      { key: "name", label: "Name", kind: "text" },
      { key: "phone", label: "Mobile number", kind: "text" },
      { key: "age", label: "Age (years)", kind: "number" },
      { key: "earn", label: "Is this co-applicant an earning member?", kind: "yesno" },
      { key: "profile", label: "Income profile", kind: "choice", options: ["Salaried", "Proprietor", "Partner", "Director", "Professional", "Other"] },
      { key: "company", label: "Company or business name", kind: "text" },
      { key: "desig", label: "Designation (if salaried)", kind: "text" },
      { key: "since", label: "Working since or business vintage", kind: "month" },
      { key: "gross", label: "Gross monthly salary (₹)", kind: "amount" },
      { key: "net", label: "Net monthly salary (₹)", kind: "amount" },
      { key: "to", label: "Annual turnover (₹) (if self-employed)", kind: "amount" },
      { key: "np", label: "Net profit (₹) (if self-employed)", kind: "amount" },
    ],
  },
  {
    id: "props", title: "Other existing properties", gate: "7.1", segment: 7, startRows: 1, rowName: (i) => String(i + 1),
    cols: [
      { key: "type", label: "Property type", kind: "choice", options: ["Flat", "House", "Shop", "Office", "Commercial", "Industrial", "NA land", "Other"] },
      { key: "loc", label: "Property location", kind: "text" },
      { key: "occ", label: "Occupancy status", kind: "choice", options: ["Self-occupied", "Rented", "Vacant"] },
      { key: "own", label: "Ownership", kind: "text" },
      { key: "mv", label: "Approx. market value (₹)", kind: "amount" },
      { key: "rem", label: "Remarks", kind: "text" },
    ],
  },
  {
    id: "rent", title: "Additional rental income", gate: "8.1", segment: 8, startRows: 1, rowName: (i) => String(i + 1),
    cols: [
      { key: "type", label: "Property type", kind: "choice", options: ["Flat", "House", "Shop", "Office", "Commercial", "Industrial", "Other"] },
      { key: "status", label: "Property status", kind: "choice", options: ["Already owned", "Being purchased", "Other"] },
      { key: "rent", label: "Monthly rental income (₹)", kind: "amount" },
      { key: "via", label: "Rent received via", kind: "choice", options: ["Bank", "Cash", "Part bank, part cash"] },
      { key: "agr", label: "Rent agreement available?", kind: "yesno" },
    ],
    totals: [{ col: "rent", into: "8.2" }],
  },
  {
    id: "loans", title: "Existing loans and monthly obligations", gate: "9.1", segment: 9, startRows: 1, rowName: (i) => String(i + 1),
    cols: [
      { key: "bank", label: "Bank or NBFC name", kind: "text" },
      { key: "type", label: "Type of loan", kind: "text" },
      { key: "init", label: "Initial loan amount (₹)", kind: "amount" },
      { key: "out", label: "Current outstanding (₹)", kind: "amount" },
      { key: "emi", label: "Monthly EMI (₹)", kind: "amount" },
      { key: "roi", label: "Current ROI (%)", kind: "percent" },
      { key: "start", label: "Starting date of loan", kind: "date" },
      { key: "months", label: "Total tenure (months)", kind: "number", ph: "for example 180" },
      { key: "remarks", label: "Remarks", kind: "text" },
    ],
    totals: [{ col: "init" }, { col: "out", into: "9.3" }, { col: "emi", into: "9.2" }],
  },
];

/** "5L", "2.5 lakh", "1.2cr", "50k" → the full figure; plain numbers pass through. Anything unreadable gives null. */
export function parseAmountShorthand(s: string | undefined | null): number | null {
  const m = /^(-?\d+(?:\.\d+)?)\s*(k|thousand|l|lac|lacs|lakh|lakhs|cr|crore|crores)?$/i.exec(String(s ?? "").replace(/[,₹\s]+/g, (x) => (/\s/.test(x) ? " " : "")).trim().replace(/\s+(?=[a-z])/i, ""));
  if (!m) return null;
  const unit = (m[2] ?? "").toLowerCase();
  const mult = unit === "" ? 1 : unit.startsWith("k") || unit === "thousand" ? 1e3 : unit.startsWith("l") ? 1e5 : 1e7;
  return Math.round(Number(m[1]) * mult * 100) / 100;
}
export const num = (s: string | undefined | null): number => {
  const n = Number(String(s ?? "").replace(/[,₹\s%]/g, ""));
  if (Number.isFinite(n)) return n;
  return parseAmountShorthand(s) ?? 0;
};
export const inr = (n: number) => `₹ ${Math.round(n).toLocaleString("en-IN")}`;
/** 12.5 years → "12 yr 6 mo". */
export function yearsReadout(s: string | undefined | null): string {
  if (!s || !String(s).trim()) return "";
  const months = Math.round(num(s) * 12);
  if (!Number.isFinite(months) || months <= 0) return "";
  return `${Math.floor(months / 12)} yr ${months % 12} mo`;
}
/** From the loan's start date ("YYYY-MM-DD") and total tenure in months: months completed and months left. Empty when either is missing. */
export function loanTimes(start: string | undefined | null, tenureMonths: string | undefined | null, now = new Date()): { ran: string; left: string } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(start ?? "").trim());
  if (!m) return { ran: "", left: "" };
  const total = Math.round(num(tenureMonths));
  let ran = (now.getFullYear() - Number(m[1])) * 12 + (now.getMonth() + 1 - Number(m[2]));
  if (now.getDate() < Number(m[3])) ran--;
  ran = Math.max(0, ran);
  return { ran: String(ran), left: total > 0 ? String(Math.max(0, total - ran)) : "" };
}
/** Loan tenure was once asked in years ("orig"). Up to 40 is read as years; a bigger figure was already months. */
function inMonths({ orig, ...row }: Record<string, string>): Record<string, string> {
  const n = num(orig);
  return row.months || n <= 0 ? row : { ...row, months: String(Math.round(n <= 40 ? n * 12 : n)) };
}
/** Which lender band an exact CIBIL score falls in. Empty for anything that is not a score from 300 to 900. */
export function cibilBand(s: string | undefined | null): string {
  const t = String(s ?? "").trim();
  if (!/^\d{3}$/.test(t)) return "";
  const n = Number(t);
  if (n < 300 || n > 900) return "";
  return n >= 750 ? "750 and above: strong" : n >= 700 ? "700 to 749: good" : n >= 650 ? "650 to 699: fair" : "Below 650: weak";
}
export const pct = (a: number, b: number) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : "");

const text = (v: Record<string, string>, no: string) => (v[no] ?? "").trim();
const bare = (x: string) => x.replace(/ \(.*\)$/, "");
const is = (v: Record<string, string>, no: string, ...of: string[]) => of.map(bare).includes(bare(text(v, no)));

/** What the lead already knows, shown as the answer until staff change it. */
export function seedFor(lead: LeadSeed | undefined, productOptions: string[]): Record<string, string> {
  if (!lead) return {};
  const product = lead.loanProduct ? productOptions.find((o) => o.toLowerCase() === lead.loanProduct!.toLowerCase()) ?? productOptions.find((o) => lead.loanProduct!.toLowerCase().includes(o.replace(/\s*\(.*\)/, "").toLowerCase()) || o.toLowerCase().includes(lead.loanProduct!.toLowerCase())) : undefined;
  const seed: Record<string, string> = { "1.1": lead.name, "1.2": lead.phone };
  if (lead.email) seed["1.3"] = lead.email;
  if (lead.city) seed["1.4"] = lead.city;
  if (lead.address) seed["1.8"] = lead.address;
  if (product) seed["2.1"] = product;
  if (!lead.loanProduct && lead.serviceDivision && ["CA", "Legal", "CIBIL"].includes(lead.serviceDivision)) {
    seed["2.0"] = `${lead.serviceDivision} service`;
    if (lead.serviceName) seed["2.0b"] = lead.serviceName;
  }
  if (lead.amount) seed["2.2"] = String(Math.round(Number(lead.amount)));
  return seed;
}

/** Names the loan list used before it followed the website's: saved answers keep working. */
const RENAMED: Record<string, string> = { "Working Capital": "Working Capital Term Loan", CC: "Cash Credit", OD: "Overdraft Limit", "Auto Loan (AL)": "New Car Loan" };
const productNow = (p: string) => RENAMED[p] ?? p;

const PRODUCT_SUBS: Record<string, string> = {
  "12A": "Lease Rental Discounting (LRD)",
  "12B": "Home Loan (HL)",
  "12C": "BT + Top-Up",
  "12D": "Loan Against Property (LAP)",
  "12E": "Micro LAP",
  "12F": "Secured DLOD",
  "12G": "Project Funding",
  "12H": "Personal Loan (PL)",
  "12I": "Business Loan (BL)",
  "12J": "Micro Business Loan",
  "12K": "Unsecured DOD",
  "12L": "Professional Loan",
  "12M": "Private Funding",
  "12N": "CGTMSE Funding",
  "12O": "Machine Loan",
  "12P": "Working Capital Term Loan",
  "12Q": "Cash Credit",
  "12R": "Overdraft Limit",
  "12S": "Bank Guarantee",
  "12T": "Letter of Credit",
  "12U": "Bill Discounting",
  "12V": "Education Loan (EL)",
  "12W": "Education Infrastructure Loan",
  "12X": "New Car Loan",
  "12Y": "Used Car Loan",
  "12Z": "Car Refinance",
  "12AA": "Commercial Vehicle Loan",
  "12AB": "Loan Against Securities",
};

const SECURED = /home|property|lap|top-up|^od$|overdraft|^secured dlod/i;
/** What can be asked for under CIBIL, as on the website. */
export const CIBIL_SERVICES = ["Credit report (CIBIL or other bureau)", "CIBIL advisory"];

/** "CA", "Legal" or "CIBIL" when the enquiry is for a service rather than a loan. */
export const serviceKind = (v: Record<string, string>): "CA" | "Legal" | "CIBIL" | null =>
  v["2.0"] === "CA service" ? "CA" : v["2.0"] === "Legal service" ? "Legal" : v["2.0"] === "CIBIL service" ? "CIBIL" : null;

/** Segment 3 only for loans that need a property. Until the product is known, it stays open. */
export function segmentApplies(seg: SegDef, v: Record<string, string>): boolean {
  // a CA or legal enquiry needs only who they are and what they want
  if (serviceKind(v)) return seg.no <= 2;
  if (seg.no === 3) {
    const p = text(v, "2.1");
    return !p || SECURED.test(p);
  }
  // Segment 12 holds only the chosen product's own questions.
  if (seg.no === 12) return seg.subs.some((s) => subApplies(s.id, v));
  return true;
}

/** Segment 12 is named after the chosen loan product. */
export function segmentTitle(seg: SegDef, v: Record<string, string>): string {
  if (seg.no === 2 && serviceKind(v)) return "Service required";
  const sub = seg.no === 12 ? seg.subs.find((s) => subApplies(s.id, v)) : undefined;
  return sub ? `${sub.title}: specific questions` : seg.title;
}

/** Inside segment 12 the product letter is only for storage; people see 12.1, 12.2. */
/** "Area or full address" was added later, beside City. Stored answers keep their old numbers; only the shown ones shift. */
const SHOWN: Record<string, string> = { "1.8": "1.5", "1.5": "1.6", "1.6": "1.7", "1.7": "1.8" };
export const shownNo = (no: string) => (no.startsWith("2.0") ? "" : (SHOWN[no] ?? no)).replace(/^12[A-Z]+\./, "12.");

export function subApplies(subId: string, v: Record<string, string>): boolean {
  switch (subId) {
    case "3A": return is(v, "3.1", "Resale Property");
    case "3B": return is(v, "3.1", "Builder Purchase");
    case "3C": return is(v, "3.1", "Self-Owned Property (LAP)");
    case "4A": return is(v, "1.5", "Salaried", "NRI", "Other");
    case "4B": return is(v, "1.5", "Proprietor", "Partner", "Director", "Professional", "NRI", "Other");
    default: return PRODUCT_SUBS[subId] ? productNow(text(v, "2.1")) === PRODUCT_SUBS[subId] : true;
  }
}

/** Is this question showing, given the answers so far? */
export function questionShows(q: QDef, v: Record<string, string>): boolean {
  if (q.no === "2.0a" || q.no === "2.0b") return serviceKind(v) !== null;
  if (serviceKind(v) && q.no.startsWith("2.") && q.no !== "2.0") return false;
  if (q.sub && !subApplies(q.sub, v)) return false;
  switch (q.no) {
    case "3B.2": case "3B.3": return is(v, "3B.1", "Under Construction");
    case "4A.9": case "4A.10": case "4A.11": return is(v, "4A.8", "Yes");
    case "3C.5a": return is(v, "3C.5", "Rented");
    case "4B.6a": return is(v, "4B.6", "Rented");
    case "4B.8a": return text(v, "4B.8").length > 0;
    case "4B.8b": return text(v, "4B.8").length > 0 && is(v, "4B.8a", "Rented");
    case "4B.4": return is(v, "4B.3", "Professional");
    case "5.2": return is(v, "5.1", "Yes");
    case "5.4": return is(v, "5.3", "Yes");
    case "5.5": return !is(v, "1.5", "Salaried");
    case "5.6": return !text(v, "1.5") || is(v, "1.5", "Salaried", "NRI", "Other");
    case "5.7": return !is(v, "1.5", "Salaried") || is(v, "5.3", "Yes");
    case "8.2": return is(v, "8.1", "Yes");
    case "9.2": case "9.3": return is(v, "9.1", "Yes");
    case "10.3": case "10.4": return is(v, "10.2", "Yes");
    case "11.2": case "11.3": case "11.4": return is(v, "11.1", "Yes");
    default: return true;
  }
}

export const tableShows = (t: TableDef, v: Record<string, string>, data?: QData) =>
  t.gate ? is(v, t.gate, "Yes") || (t.id === "rent" && Boolean(data && linkedProps(data).length)) : t.id !== "itr" || questionShows({ no: "5.7", label: "", type: "table" }, v);

// Sections 7 and 8 are one list of properties: a property marked Rented or Vacant in section 7 is carried into section 8,
// where only its rent is typed. Rows typed straight into section 8 (a property being bought, say) stay as they are.
const plainOcc = (v: string | undefined) => (v ?? "").replace(/^Other \(.*\)$/, "Other").trim();
/** The properties in section 7 that section 8 takes over: those marked Rented or Vacant. */
export const linkedProps = (data: QData) => (data.tables.props?.rows ?? []).filter((r) => ["Rented", "Vacant"].includes(plainOcc(r.occ)));
/** What section 8 shows for a property from section 7: its kind and place, in one line. */
export function propertyLine(r: Record<string, string> | undefined): string {
  if (!r) return "";
  const kind = /^Other \((.*)\)$/.exec(r.type ?? "")?.[1] ?? r.type ?? "";
  return [kind, (r.loc ?? "").trim()].filter(Boolean).join(" · ");
}
let idSeed = 0;
const newId = () => `n${Date.now().toString(36)}${(idSeed++).toString(36)}`;
/** Gives each Rented or Vacant property a stable id, so its rent row in section 8 can find it again after rows above it are added or removed. */
export function withPropIds(rows: Record<string, string>[]): Record<string, string>[] {
  return rows.map((r) => (!r._id && ["Rented", "Vacant"].includes(plainOcc(r.occ)) ? { ...r, _id: newId() } : r));
}
/**
 * Brings section 8 in line with section 7. A property that is Rented or Vacant has a row in section 8 (its rent, how it is received, the
 * agreement); a property that is no longer Rented or Vacant loses its row. Rows with no link are the customer's own and are kept as they are.
 * A rented property also answers 8.1 (any rental income?) with Yes.
 */
export function syncRent(data: QData): QData {
  const propRows = data.tables.props?.rows;
  if (!propRows) return data;
  const props = withPropIds(propRows);
  const idsChanged = props.some((r, i) => r._id !== propRows[i]?._id);
  const old = data.tables.rent?.rows ?? [];
  const mine = old.filter((r) => r.link);
  const linked = props
    .filter((r) => ["Rented", "Vacant"].includes(plainOcc(r.occ)))
    .map((r) => {
      const prev = mine.find((m) => m.link === r._id);
      return { rent: "", via: "", agr: "", ...prev, link: r._id! };
    });
  const manual = old.filter((r) => !r.link);
  const rentRows = [...linked, ...manual];
  const same = JSON.stringify(rentRows) === JSON.stringify(old);
  const needsYes = props.some((r) => plainOcc(r.occ) === "Rented") && data.v["8.1"] !== "Yes";
  if (same && !idsChanged && !needsYes) return data;
  return {
    ...data,
    v: needsYes ? { ...data.v, "8.1": "Yes" } : data.v,
    tables: {
      ...data.tables,
      props: { cols: data.tables.props?.cols ?? [], rows: props },
      rent: { cols: data.tables.rent?.cols ?? [], rows: rentRows },
    },
  };
}

export function rowsOf(t: TableDef, data: QData): Record<string, string>[] {
  const stored = data.tables[t.id]?.rows ?? [];
  if (stored.length) return t.id === "loans" ? stored.map(inMonths) : stored;
  return Array.from({ length: t.startRows }, () => ({}));
}
export const colsOf = (t: TableDef, data: QData): ColDef[] => [...t.cols, ...(data.tables[t.id]?.cols ?? []).map((c) => ({ key: c.key, label: c.label, kind: "text" as const }))];
export const totalOf = (t: TableDef, data: QData, col: string) => rowsOf(t, t.id === "rent" ? syncRent(data) : data).reduce((a, r) => a + num(r[col]), 0);
const rowHasData = (r: Record<string, string>) => Object.values(r).some((x) => x.trim());

/** The totals the sheet fills by itself (8.2, 9.2, 9.3). */
export function autoValue(no: string, data: QData): string {
  for (const t of TABLES) for (const tot of t.totals ?? []) if (tot.into === no) return inr(totalOf(t, data, tot.col));
  return "";
}

/** How many of this segment's questions are showing, and how many have an answer. */
export function progress(seg: SegDef, data: QData, seed: Record<string, string>): { done: number; total: number } {
  const v = { ...seed, ...data.v };
  let done = 0;
  let total = 0;
  for (const q of seg.qs) {
    if (!questionShows(q, v)) continue;
    total += 1;
    if (q.type === "auto") { if (autoValue(q.no, data) && !/^₹ 0$/.test(autoValue(q.no, data))) done += 1; continue; }
    if (q.type === "table") {
      const t = TABLES.find((x) => x.id === "itr")!;
      if (rowsOf(t, data).some(rowHasData)) done += 1;
      continue;
    }
    if (text(v, q.no)) done += 1;
  }
  for (const t of TABLES.filter((x) => x.segment === seg.no && x.gate)) {
    if (tableShows(t, v, data)) { total += 1; if (rowsOf(t, data).some(rowHasData)) done += 1; }
  }
  return { done, total };
}

export const visibleSegments = (v: Record<string, string>) => SEGMENTS.filter((s) => segmentApplies(s, v));
