// The Master CAM: the team's own appraisal workbook (same sheets, wording and formulas, kept blank in assets/master-cam.xlsx),
// filled from what the CRM holds. A cell the CRM knows nothing about is left blank for the person appraising; totals, ratios
// and eligibility are the workbook's own formulas and recalculate when it is opened or edited.
import { join } from "node:path";
import ExcelJS from "exceljs";
import type { CamData } from "./cam-schema";
import { FIN_HEADS } from "./cam-master-schema";
import { appendSheets, dropOutline } from "./cam-copy-sheets";
import { addGuide } from "./cam-guide";
import { fillFormulaResults } from "./formula-results";

export const MASTER_TEMPLATE = join(__dirname, "..", "..", "assets", "master-cam.xlsx");

export type MasterPerson = { name: string; relation?: string | null; isPrimary?: boolean; phone?: string | null; pan?: string | null; dateOfBirth?: Date | string | null; address?: string | null; city?: string | null; pincode?: string | null; constitution?: string | null; employerName?: string | null; details?: unknown };
export type MasterLoan = { lenderName: string; loanType: string | null; emi: unknown; outstanding?: unknown; counted?: boolean; applicantId?: string | null; details?: unknown };
export type MasterInput = {
  /** The CRM's own CAM, whose sheets are added after the Master CAM's. */
  crmSheets?: Buffer;
  data: CamData;
  leadName: string;
  productName: string;
  lenderName: string;
  amount: number | null;
  rate: number;
  tenureMonths: number;
  people: (MasterPerson & { id?: string })[];
  references: { name: string; phone: string; relation: string | null; address: string | null }[];
  loans: MasterLoan[];
  firstEmi: Date | null;
  pending: string[];
  today: Date;
};

type Row = Record<string, unknown>;
type Sheet = ExcelJS.Worksheet;

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const num = (v: unknown): number | null => {
  const t = str(v).replace(/[,₹\s]/g, "");
  return t && Number.isFinite(Number(t)) ? Number(t) : null;
};
const rows = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : []);
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** "Oct 2026" or "2026-10" as the first of that month. */
export function monthOf(v: unknown): Date | null {
  const t = str(v).toLowerCase();
  const word = /([a-z]{3})[a-z]*[\s\-']*(\d{4}|\d{2})/.exec(t);
  if (word && MONTHS.includes(word[1]!)) return new Date(Date.UTC(Number(word[2]!.length === 2 ? `20${word[2]}` : word[2]), MONTHS.indexOf(word[1]!), 1));
  const iso = /^(\d{4})-(\d{1,2})/.exec(t) ?? null;
  if (iso) return new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, 1));
  return null;
}
export function dayOf(v: unknown): Date | null {
  if (v instanceof Date) return v;
  const t = str(v);
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (iso) return new Date(Date.UTC(+iso[1]!, +iso[2]! - 1, +iso[3]!));
  const indian = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(t);
  return indian ? new Date(Date.UTC(+(indian[3]!.length === 2 ? `20${indian[3]}` : indian[3]!), +indian[2]! - 1, +indian[1]!)) : null;
}

/** Writes a value only when there is one, so the template's own formulas and labels are never blanked. */
function put(ws: Sheet, ref: string, value: unknown) {
  if (value === null || value === undefined || value === "") return;
  ws.getCell(ref).value = value as ExcelJS.CellValue;
}

export async function buildMasterCam(i: MasterInput): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(MASTER_TEMPLATE);
  const sheet = (name: string) => {
    const ws = wb.getWorksheet(name);
    if (!ws) throw new Error(`The Master CAM template has no sheet "${name}"`);
    return ws;
  };
  const d = i.data as Record<string, Row>;
  const applicant = d.applicant ?? {};
  const income = d.income ?? {};
  const property = d.property ?? {};
  const valuation = d.valuation ?? {};
  const obligations = d.obligations ?? {};
  const discussion = d.discussion ?? {};
  const remarks = d.remarks ?? {};
  const checks = d.checks ?? {};

  // ── Case Details ──
  const cd = sheet("Case Details");
  put(cd, "C5", i.amount);
  put(cd, "C6", i.tenureMonths);
  put(cd, "C9", i.rate / 100);
  put(cd, "C10", str(property.type));
  put(cd, "C11", i.lenderName);
  put(cd, "C13", i.productName);

  const people: (MasterPerson & { id?: string })[] = i.people.length
    ? i.people
    : [
        { name: str(applicant.fullName) || i.leadName, isPrimary: true, pan: str(applicant.pan), phone: str(applicant.mobile), dateOfBirth: str(applicant.dob), address: str(applicant.address) },
        ...rows(applicant.coApplicants).map((c) => ({ name: str(c.name), relation: str(c.relation), pan: str(c.pan), dateOfBirth: str(c.dob) })),
      ];
  const main = people[0];
  people.slice(0, 5).forEach((p, n) => {
    const col = "CDEFG"[n]!;
    const extra = (p.details ?? {}) as Record<string, string>;
    put(cd, `${col}19`, p.name);
    put(cd, `${col}20`, extra.designation || str(p.constitution).replace(/_/g, " ").toLowerCase() || (n === 0 ? str(income.designation || income.constitution) : ""));
    put(cd, `${col}21`, n === 0 ? str(income.nature || income.employer || p.employerName) : str(p.employerName));
    put(cd, `${col}22`, [p.address, p.city && !str(p.address).includes(str(p.city)) ? p.city : "", p.pincode && !str(p.address).includes(str(p.pincode)) ? p.pincode : ""].filter(Boolean).join(", "));
    put(cd, `${col}23`, p.phone);
    put(cd, `${col}24`, p.pan);
    put(cd, `${col}26`, n === 0 ? "Self" : p.relation);
    put(cd, `${col}27`, dayOf(p.dateOfBirth));
    if (dayOf(p.dateOfBirth)) cd.getCell(`${col}27`).numFmt = "dd-mm-yyyy";
  });
  i.references.slice(0, 2).forEach((r, n) => {
    const col = "IJ"[n]!;
    put(cd, `${col}19`, r.name);
    put(cd, `${col}22`, r.address);
    put(cd, `${col}23`, r.phone);
    put(cd, `${col}26`, r.relation);
  });

  // The property: area and agreement value, then each valuer's figure as the market value.
  put(cd, "C33", str(property.type));
  put(cd, "C34", [str(property.address), str(property.city)].filter(Boolean).join(", "));
  const area = num(property.areaSqft);
  const valuers = [
    { name: str(valuation.valuer1), value: num(valuation.valuer1Value) },
    { name: str(valuation.valuer2), value: num(valuation.valuer2Value) },
  ];
  if (!valuers[0]!.value) valuers[0]!.value = num(property.marketValue);
  put(cd, "C36", area);
  put(cd, "C41", num(property.agreementValue));
  valuers.forEach((v, n) => {
    const col = "CD"[n]!;
    if (v.name) put(cd, `${col}35`, `Valuation ${n + 1} (${v.name})`);
    if (v.value) cd.getCell(`${col}42`).value = v.value;
  });

  // ── Fin1 (the applicant's business, in lakhs) ──
  const years = rows(income.financials).filter((y) => num(y.turnover) !== null || num(y.netProfit) !== null).slice(0, 3);
  const balance = rows(income.balanceSheet);
  const fin = sheet("Fin1");
  put(fin, "B1", str(income.businessName) || main?.name);
  const lakh = (v: number | null) => (v === null ? null : Math.round(v) / 1e5);
  let balancing = false;
  years.forEach((y, n) => {
    const col = "BDF"[n]!;
    const year = str(y.year);
    put(fin, `${col}2`, year);
    put(fin, `${col}3`, 12);
    const sales = num(y.turnover);
    const gross = num(y.grossProfit) ?? sales;
    const dep = num(y.depreciation) ?? 0;
    const interest = num(y.interestPaid) ?? 0;
    const tax = num(y.tax) ?? 0;
    const profit = num(y.netProfit);
    put(fin, `${col}7`, lakh(sales));
    if (sales !== null && gross !== null && gross !== sales) put(fin, `${col}11`, lakh(sales - gross));
    put(fin, `${col}20`, lakh(num(y.depreciation)));
    put(fin, `${col}22`, lakh(num(y.interestPaid)));
    put(fin, `${col}28`, lakh(num(y.tax)));
    put(fin, `${col}31`, lakh(num(y.remuneration)));
    // The expense heads are not held one by one: one balancing figure makes the profit after tax agree with the return.
    if (gross !== null && profit !== null) {
      const rest = gross - dep - interest - tax - profit;
      if (rest > 0) put(fin, `${col}17`, lakh(rest));
      else if (rest < 0) put(fin, `${col}9`, lakh(-rest));
      balancing = balancing || rest !== 0;
    }
    const b = balance.find((x) => str(x.year) === year);
    if (b) {
      const [debtors, stock, assets, liabilities, creditors] = [num(b.debtors), num(b.inventory), num(b.currentAssets), num(b.currentLiabilities), num(b.creditors)];
      put(fin, `${col}36`, lakh(num(b.netWorth)));
      put(fin, `${col}43`, lakh(num(b.bankDebt)));
      put(fin, `${col}49`, lakh(num(b.highCostDebt)));
      put(fin, `${col}50`, lakh(num(b.promoterLoans)));
      put(fin, `${col}54`, lakh(creditors));
      if (liabilities !== null) put(fin, `${col}55`, lakh(liabilities - (creditors ?? 0)));
      put(fin, `${col}70`, lakh(debtors));
      put(fin, `${col}72`, lakh(stock));
      if (assets !== null) put(fin, `${col}78`, lakh(assets - (debtors ?? 0) - (stock ?? 0)));
    }
  });
  if (balancing) put(fin, "G2", "'Other Expenses' (or 'Other Income - Non Operating') is a balancing figure so that profit after tax agrees with the return. Replace it with the heads from the P&L.");

  // ── Fin Snap: sales month by month from GST ──
  const snap = sheet("Fin Snap");
  put(snap, "M3", str(income.nature));
  const gst = rows((d.gst ?? {}).months)
    .map((m) => ({ month: monthOf(m.month), sales: num(m.sales) }))
    .filter((m) => m.month && m.sales !== null)
    .sort((a, b) => a.month!.getTime() - b.month!.getTime())
    .slice(-12);
  gst.forEach((m, n) => {
    snap.getCell(`L${8 + n}`).value = m.month!;
    snap.getCell(`L${8 + n}`).numFmt = "mmm-yy";
    put(snap, `M${8 + n}`, m.sales);
  });

  // ── Banking: up to two accounts, oldest month first, four balance dates a month ──
  const bank = sheet("Banking");
  put(bank, "O2", str(income.businessName) || main?.name);
  const banking = d.banking ?? {};
  const detail = rows((d.bankingDetail ?? {}).detail);
  const accounts = [
    { label: str(banking.accountRef) || str(banking.mainBank) || str((d.bankingDetail ?? {}).bankName), type: str(banking.accountType), months: rows(banking.months), detail },
    { label: str(banking.accountRef2), type: "", months: rows(banking.months2), detail: [] as Row[] },
  ];
  // both accounts share one calendar, because the consolidated columns add them row by row
  const calendar = [...new Set(accounts.flatMap((a) => [...a.months, ...a.detail].map((m) => monthOf(m.month)?.getTime()).filter((t): t is number => t !== undefined)))].sort((a, b) => a - b).slice(-12);
  const column = (n: number) => bank.getColumn(n).letter;
  accounts.forEach((a, k) => {
    if (!a.months.length && !a.detail.length) return;
    const start = 15 + 14 * k;
    const [, name, last4] = /^(.*?)\s*(\d{4})?$/.exec(a.label) ?? [];
    put(bank, `${column(start + 4)}4`, name);
    put(bank, `${column(start + 4)}5`, last4);
    put(bank, `${column(start + 4)}6`, a.type);
    calendar.forEach((time, m) => {
      const r = 14 + m * 4;
      const same = (x: Row) => monthOf(x.month)?.getTime() === time;
      const month = a.months.find(same);
      const dt = a.detail.find(same);
      const balances = dt ? [num(dt.bal5), num(dt.bal10), num(dt.bal15), num(dt.bal25)] : [];
      // the statement gives the balance on the 25th, where the sheet's own fourth date is the 20th
      if (num(dt?.bal25) !== null && dt) bank.getCell(`${column(start + 1)}${r + 3}`).value = 25;
      balances.forEach((v, n) => put(bank, `${column(start + 2)}${r + n}`, v));
      if (!month && !dt) return;
      put(bank, `${column(start + 3)}${r}`, num(dt?.debitCount));
      put(bank, `${column(start + 4)}${r}`, num(month?.debits));
      put(bank, `${column(start + 5)}${r}`, num(dt?.creditCount));
      put(bank, `${column(start + 6)}${r}`, num(month?.credits));
      put(bank, `${column(start + 11)}${r}`, num(dt?.inward) ?? num(month?.returns));
      put(bank, `${column(start + 12)}${r}`, num(dt?.outward));
    });
  });
  if (calendar[0] !== undefined) {
    // every block takes its first month from here; the rest follow by the template's own formulas
    for (let k = 0; k < 13; k++) {
      const cell = bank.getCell(`${column(15 + 14 * k)}14`);
      if (k === 0 || !cell.formula) cell.value = new Date(calendar[0]);
      cell.numFmt = "mmm-yy";
    }
  }

  // ── RTR ──
  const rtr = sheet("RTR");
  rtr.getCell("N1").value = i.today.getUTCMonth() + 1;
  rtr.getCell("O1").value = i.today.getUTCFullYear() % 100;
  rtr.getCell("X2").value = new Date(Date.UTC(i.today.getUTCFullYear(), i.today.getUTCMonth(), 1));
  const held = i.loans.length
    ? i.loans.map((l) => {
        const x = (l.details ?? {}) as Record<string, string>;
        return { lender: l.lenderName, account: x["x.loan.accountNo"], borrower: x.borrower || i.people.find((p) => p.id && p.id === l.applicantId)?.name || main?.name, amount: num(x.amount), type: l.loanType, emi: num(l.emi), tenure: num(x.tenure), start: dayOf(x.emiStart), rate: x["x.loan.rate"], status: l.counted === false ? "To be Closed" : "Active", counted: l.counted !== false, repay: x.repayAccount };
      })
    : rows(obligations.loans).map((l) => ({ lender: str(l.lender), account: "", borrower: main?.name, amount: num(l.sanctioned), type: str(l.type), emi: num(l.emi), tenure: num(l.paid) !== null && num(l.monthsLeft) !== null ? num(l.paid)! + num(l.monthsLeft)! : null, start: null, rate: "", status: str(l.status) === "Will be closed from this loan" ? "To be Closed" : str(l.status) === "Closed" ? "Closed" : "Active", counted: str(l.foir) !== "No" && !/close/i.test(str(l.status)), repay: "" }));
  held.slice(0, 20).forEach((l, n) => {
    const r = 3 + n;
    put(rtr, `B${r}`, l.lender);
    put(rtr, `C${r}`, l.account);
    put(rtr, `D${r}`, l.borrower);
    put(rtr, `I${r}`, l.amount);
    put(rtr, `J${r}`, l.type);
    put(rtr, `K${r}`, l.emi);
    put(rtr, `L${r}`, l.tenure);
    put(rtr, `M${r}`, l.start);
    if (l.start) rtr.getCell(`M${r}`).numFmt = "dd-mm-yyyy";
    put(rtr, `U${r}`, l.status);
    put(rtr, `V${r}`, l.counted ? "Yes" : "No");
    put(rtr, `W${r}`, l.repay);
  });

  // ── Rent and agriculture on the eligibility sheets ──
  const rent = num(income.rentalIncome);
  const agri = num(income.agriIncome);
  for (const name of ["Vanilla", "Vanilla Final"]) {
    const ws = sheet(name);
    put(ws, "D25", i.productName);
    put(ws, "B13", agri);
    put(ws, "C13", agri);
    if (rent) {
      put(ws, "B14", rent * 12);
      put(ws, "C14", rent * 12);
    }
  }
  if (rent) {
    put(sheet("GP"), "B16", rent * 12);
    put(sheet("DSCR"), "V7", rent);
    put(sheet("DSCR"), "N15", rent * 12);
  }
  put(sheet("GP"), "D28", i.productName);
  const turnover = sheet("Gross Turnover");
  put(turnover, "B1", str(income.businessName) || main?.name);
  put(turnover, "B3", str(years[0]?.year));

  // ── PD Sheet ──
  const pd = sheet("PD Sheet");
  const lines = (...v: unknown[]) => v.map(str).filter(Boolean).join("\n");
  const labelled = (label: string, v: unknown) => (str(v) ? `${label}: ${str(v)}` : "");
  put(pd, "B2", main?.name);
  put(pd, "B4", str(discussion.mode));
  put(pd, "B5", dayOf(discussion.doneOn) ?? str(discussion.doneOn));
  put(pd, "B6", str(discussion.doneBy));
  put(pd, "B7", lines(income.nature, labelled("Years in the business", income.vintageYears), discussion.incomeUnderstood, income.mainCustomers));
  put(pd, "B14", lines(labelled("CIBIL score", obligations.cibilScore), obligations.overdueDetails, obligations.settledDetails, labelled("Enquiries in 6 months", checks.enquiries6m)));
  put(pd, "B16", lines(labelled("Limit already with a bank (₹)", income.existingWcLimit)));
  put(pd, "B17", lines(checks.chequeReturns, labelled("Bounces in 12 months", banking.emiBounces)));
  put(pd, "B18", lines(checks.gstVariation, checks.itrDeviation, checks.marginVariation));
  const assets = rows((d.assets ?? {}).assets).slice(0, 4);
  assets.forEach((a, n) => {
    put(pd, `B${24 + n}`, [str(a.type), str(a.description)].filter(Boolean).join(": "));
    put(pd, `D${24 + n}`, lakh(num(a.value)));
  });
  put(pd, "B29", lines(remarks.deviations));
  put(pd, "B30", str((d.loanRequest ?? {}).purpose));
  put(pd, "B31", lines(discussion.issues, remarks.concerns));
  put(pd, "B32", lines(discussion.strength, remarks.strengths, remarks.recommendation));
  for (const r of [7, 12, 13, 14, 15, 16, 17, 18, 22, 29, 30, 31, 32]) pd.getCell(`B${r}`).alignment = { ...pd.getCell(`B${r}`).alignment, wrapText: true, vertical: "top" };

  // ── Pendancy: what is still wanted, numbered as the team writes it ──
  const pendancy = sheet("Pendency");
  const wanted = i.pending.slice(0, 12);
  if (i.pending.length > 12) wanted[11] = i.pending.slice(11).join("; ");
  wanted.forEach((text, n) => put(pendancy, `A${3 + n}`, `${n + 1}. ${text}`));

  // ── Amortisation ──
  const amort = sheet("Amortisation Table");
  const first = i.firstEmi ?? new Date(Date.UTC(i.today.getUTCFullYear(), i.today.getUTCMonth() + 1, 5));
  amort.getCell("E5").value = i.today;
  amort.getCell("E5").numFmt = "dd-mm-yyyy";
  amort.getCell("K9").value = first;
  amort.getCell("K9").numFmt = "dd-mm-yyyy";

  typedForMaster(i, sheet);
  if (i.crmSheets) await appendSheets(wb, i.crmSheets);

  wb.worksheets.forEach(dropOutline);
  // the answers are saved beside the formulas too: a phone, e-mail preview or Protected View shows blank boxes without them
  fillFormulaResults(wb);
  addGuide(wb);

  // the spreadsheet still works every formula out afresh when the file is opened
  wb.calcProperties = { fullCalcOnLoad: true };
  wb.creator = "Growth Capital Services";
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** What staff typed in the Master CAM boxes of the CRM. It is written last, so it replaces anything worked out above. */
function typedForMaster(i: MasterInput, sheet: (name: string) => Sheet) {
  const d = i.data as Record<string, Row>;
  const part = (id: string) => d[id] ?? {};
  const when = (ws: Sheet, ref: string, v: unknown, format = "dd-mm-yyyy") => {
    const day = dayOf(v);
    if (!day) return;
    ws.getCell(ref).value = day;
    ws.getCell(ref).numFmt = format;
  };
  const share = (v: unknown) => (num(v) === null ? null : num(v)! / 100);
  const lakh = (v: unknown) => (num(v) === null ? null : Math.round(num(v)!) / 1e5);

  const c = part("masterCase");
  const cd = sheet("Case Details");
  put(cd, "C10", str(c.collateralType));
  put(cd, "C11", str(c.bankBranch));
  put(cd, "C12", str(c.rmName));
  put(cd, "C13", str(c.loanType));
  put(cd, "H19", str(c.caName));
  put(cd, "H22", str(c.caAddress));
  put(cd, "H23", str(c.caContact));
  for (const r of rows(c.shares)) {
    const n = str(r.who) === "Applicant" ? 0 : Number(/(\d)$/.exec(str(r.who))?.[1] ?? NaN);
    if (n >= 0 && n <= 4) put(cd, `${"CDEFG"[n]}25`, share(r.share));
  }
  // the four property blocks start on these rows
  const BLOCK = [33, 49, 65, 81];
  for (const r of rows(c.properties)) {
    const top = BLOCK[Number(r.property) - 1];
    if (!top) continue;
    put(cd, `C${top}`, str(r.title));
    put(cd, `C${top + 1}`, str(r.address));
    put(cd, `F${top}`, str(r.note) && `Note : ${str(r.note)}`);
  }
  for (const r of rows(c.valuations)) {
    const top = BLOCK[Number(r.property) - 1];
    const col = "CDE"[Number(r.valuation) - 1];
    if (!top || !col) continue;
    if (str(r.valuer)) put(cd, `${col}${top + 2}`, `Valuation ${r.valuation} (${str(r.valuer)})`);
    put(cd, `${col}${top + 3}`, num(r.carpet));
    // on the first block built-up area is typed; on the others it is typed over the sheet's carpet-plus-loading formula
    put(cd, `${col}${top + 4}`, num(r.builtUp));
    put(cd, `${col}${top + 5}`, num(r.rate));
    put(cd, `${col}${top + 6}`, num(r.parking));
    put(cd, `${col}${top + 8}`, num(r.agreement));
    const market = `${col}${top + 9}`;
    if (num(r.market) !== null) cd.getCell(market).value = num(r.market);
    // with an area and a rate, the sheet's own formula works the market value out
    else if (num(r.builtUp) !== null && num(r.rate) !== null) cd.getCell(market).value = { formula: `${col}${top + 4}*${col}${top + 5}+${col}${top + 6}` };
  }

  const f = part("masterFin");
  (["fin1", "fin2", "fin3"] as const).forEach((key, n) => {
    const ws = sheet(`Fin${n + 1}`);
    if (n > 0) put(ws, "B1", str(f[`entity${n + 1}`]));
    const typed = rows(f[key]);
    if (!typed.length) return;
    "BDF".split("").forEach((col, y) => {
      if (!typed.some((r) => num(r[`y${y + 1}`]) !== null)) return;
      // a year typed head by head replaces the worked-out figures, the balancing one included
      for (const [, row] of FIN_HEADS) ws.getCell(`${col}${row}`).value = null;
      put(ws, `${col}2`, str(f[`year${y + 1}`]));
      put(ws, `${col}3`, 12);
      put(ws, `${col}4`, str(f.audited));
      for (const r of typed) {
        const row = FIN_HEADS.find((h) => h[0] === r.head)?.[1];
        if (row) put(ws, `${col}${row}`, lakh(r[`y${y + 1}`]));
      }
    });
    if (n === 0) ws.getCell("G2").value = str(f.comments) || null;
    else put(ws, "G2", str(f.comments));
  });

  const sales = part("masterSales");
  const snap = sheet("Fin Snap");
  put(snap, "M4", str(sales.industry));
  const monthly = (list: unknown, monthCol: string, amountCol: string, first: number) =>
    rows(list).slice(0, 12).forEach((r, n) => {
      const m = monthOf(r.month);
      if (m) {
        snap.getCell(`${monthCol}${first + n}`).value = m;
        snap.getCell(`${monthCol}${first + n}`).numFmt = "mmm-yy";
      }
      put(snap, `${amountCol}${first + n}`, num(r.amount));
    });
  monthly(sales.cst, "Q", "R", 8);
  monthly(sales.register, "L", "M", 24);
  monthly(sales.register2, "Q", "R", 24);

  const e = part("masterEligibility");
  for (const name of ["Vanilla", "Vanilla Final"]) {
    put(sheet(name), "D27", str(e.propertyType));
    put(sheet(name), "D25", str(e.product));
  }
  put(sheet("GP"), "D28", str(e.product));
  put(sheet("Gross Turnover"), "B7", str(e.professionalType));
  put(sheet("DSCR"), "N14", share(e.foirPct));

  const b = part("masterBanking");
  const bank = sheet("Banking");
  const column = (n: number) => bank.getColumn(n).letter;
  const blockOf = (no: unknown) => (Number(no) >= 1 && Number(no) <= 13 ? 15 + 14 * (Number(no) - 1) : null);
  for (const r of rows(b.accounts)) {
    const start = blockOf(r.no);
    if (start === null) continue;
    [str(r.bank), str(r.last4), str(r.type), num(r.limit)].forEach((v, n) => put(bank, `${column(start + 4)}${4 + n}`, v));
  }
  const typedMonths = rows(b.months).filter((r) => blockOf(r.no) !== null && monthOf(r.month));
  if (typedMonths.length) {
    // all accounts share one calendar: the one already on the sheet, else the earliest month typed
    const held = bank.getCell("O14").value;
    const start = held instanceof Date ? held : new Date(Math.min(...typedMonths.map((r) => monthOf(r.month)!.getTime())));
    for (let k = 0; k < 13; k++) {
      const cell = bank.getCell(`${column(15 + 14 * k)}14`);
      if (k === 0 || !cell.formula) cell.value = start;
      cell.numFmt = "mmm-yy";
    }
    for (const r of typedMonths) {
      const m = monthOf(r.month)!;
      const n = (m.getUTCFullYear() - start.getUTCFullYear()) * 12 + m.getUTCMonth() - start.getUTCMonth();
      if (n < 0 || n > 11) continue;
      const first = blockOf(r.no)!;
      const row = 14 + n * 4;
      if (num(r.bal20) !== null) bank.getCell(`${column(first + 1)}${row + 3}`).value = 20;
      [r.bal5, r.bal10, r.bal15, r.bal20].forEach((v, k) => put(bank, `${column(first + 2)}${row + k}`, num(v)));
      [r.debitNo, r.debit, r.creditNo, r.credit, r.exceptionNo, r.exception].forEach((v, k) => put(bank, `${column(first + 3 + k)}${row}`, num(v)));
      put(bank, `${column(first + 11)}${row}`, num(r.inward));
      put(bank, `${column(first + 12)}${row}`, num(r.outward));
    }
  }

  const rtr = sheet("RTR");
  for (const r of rows(part("masterRtr").rows)) {
    const n = Number(r.sno);
    if (!Number.isInteger(n) || n < 1 || n > 20) continue;
    const row = n + 2;
    put(rtr, `C${row}`, str(r.account));
    (["cibil", "banking", "financials", "letter"] as const).forEach((k, col) => put(rtr, `${"EFGH"[col]}${row}`, str(r[k])));
    put(rtr, `I${row}`, num(r.amount));
    put(rtr, `L${row}`, num(r.tenure));
    when(rtr, `M${row}`, r.start);
    put(rtr, `W${row}`, str(r.repay));
  }

  const p = part("masterPd");
  const pd = sheet("PD Sheet");
  const BOXES: [string, string][] = [["personMet", "B3"], ["location", "B4"], ["doneBy", "B6"], ["background", "B7"], ["group", "B12"], ["shareholding", "B13"], ["cibil", "B14"], ["groupCibil", "B15"], ["banking", "B16"], ["conduct", "B17"], ["turnover", "B18"], ["emi", "B22"], ["eligibility", "B29"], ["endUse", "B30"], ["other", "B31"], ["basis", "B32"]];
  for (const [key, ref] of BOXES) {
    if (!str(p[key])) continue;
    put(pd, ref, str(p[key]));
    pd.getCell(ref).alignment = { ...pd.getCell(ref).alignment, wrapText: true, vertical: "top" };
  }
  when(pd, "B5", p.date);
  put(pd, "B20", str(p.gtiYear1) && `GTI - (FY - ${str(p.gtiYear1)})`);
  put(pd, "B21", str(p.gtiYear2) && `GTI - (FY - ${str(p.gtiYear2)})`);
  rows(p.itr).slice(0, 2).forEach((r, n) => {
    const col = "CE"[n]!;
    put(pd, `${col}19`, str(r.name));
    put(pd, `${col}20`, num(r.gti1));
    put(pd, `${col}21`, num(r.gti2));
  });
  rows(p.networth).slice(0, 4).forEach((r, n) => {
    put(pd, `B${24 + n}`, str(r.property));
    put(pd, `C${24 + n}`, str(r.year));
    put(pd, `D${24 + n}`, lakh(r.value));
    put(pd, `E${24 + n}`, str(r.free));
  });

  const q = part("masterPendency");
  const pendancy = sheet("Pendency");
  const lines = str(q.pending).split(/\n+/).map((l) => l.replace(/^\s*\d+[.)]\s*/, "").trim()).filter(Boolean);
  if (lines.length) {
    const shown = lines.slice(0, 12);
    if (lines.length > 12) shown[11] = lines.slice(11).join("; ");
    for (let n = 0; n < 12; n++) pendancy.getCell(`A${3 + n}`).value = shown[n] ? `${n + 1}. ${shown[n]}` : null;
  }
  const parties = (list: unknown, first: number, max: number) =>
    rows(list).slice(0, max).forEach((r, n) => {
      [str(r.name), str(r.product), num(r.amount), share(r.share), str(r.place), str(r.since)].forEach((v, k) => put(pendancy, `${"ABCDEF"[k]}${first + n}`, v));
    });
  parties(q.customers, 18, 8);
  parties(q.suppliers, 27, 2); // the sheet has two lines before item 13

  const a = part("masterRepayment");
  const amort = sheet("Amortisation Table");
  when(amort, "E5", a.disbursal);
  when(amort, "K9", a.firstEmi);
  put(amort, "N8", num(a.fee));
}
