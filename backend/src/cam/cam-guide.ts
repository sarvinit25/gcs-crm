// The "Guide" sheet at the end of a CAM: what each sheet is for and how every figure on it is worked out. The formula list is
// read from the workbook itself, so it can never describe a formula that is not there.
import ExcelJS from "exceljs";

export const GUIDE = "Guide";

const ABOUT: Record<string, string> = {
  // the team's Master CAM
  "Case Details": "The case on one page: loan asked for, rate, tenure and instalment; the applicants, accountant and references; up to four properties with three valuations each and the loan possible at 55% to 75% of value.",
  "PD Sheet": "Notes of the personal discussion and visit: business background, group concerns, CIBIL and banking clarifications, income tax figures, net worth, end use and the basis of the recommendation.",
  Fin1: "Profit and loss, balance sheet and ratios of the first business for three years, in rupees lakh. The latest year is on the left.",
  Fin2: "The same statement for a second business in the group.",
  Fin3: "The same statement for a third business in the group.",
  FinCons: "The three businesses added together, line by line, with the same ratios. The eligibility sheets read from here.",
  "Fin Snap": "A three-year snapshot of turnover, profit and business income for each business and for the total, with monthly GST returns and sales registers.",
  Vanilla: "Loan eligibility on declared income (net profit plus the items added back), with rental and other income, tested against repayment share and property value.",
  "Vanilla Final": "The final version of the income-based eligibility, to hold the working that is put up.",
  GP: "Loan eligibility on the gross profit method.",
  "Gross Turnover": "Loan eligibility for professionals as a multiple of declared receipts, less other loans outstanding.",
  Banking: "Up to thirteen bank accounts, month by month: balances on set dates, debits, credits and bounces, then the consolidated position, average bank balance and the loan it supports.",
  RTR: "Repayment track record: every running loan with its seasoning, balance tenure, rate and outstanding worked out, and whether its instalment counts against income.",
  DSCR: "Debt service cover, debt to equity, current ratio and working capital gap, and eligibility on turnover, gross profit and cash profit.",
  Pendency: "What is still awaited from the customer, with the main customers and suppliers.",
  "Amortisation Table": "Month-by-month repayment schedule of the proposed loan: instalment, interest, principal and balance.",
  // the CRM's own sheets
  Summary: "The case and the headline numbers.",
  "Application status": "Where the application stands: lender, bank reference, sanction and disbursals.",
  Applicant: "The applicant's details and the loan requirement.",
  Income: "Employment or business details and the financial figures given.",
  "Income programs": "The different ways lenders take income, side by side.",
  "Financial analysis": "Profit and loss, balance sheet and the main ratios.",
  Obligations: "Running loans, card dues and credit history.",
  Eligibility: "Repayment capacity and the loan the income supports.",
  "Banking (CRM)": "Month-wise banking as recorded in the CRM.",
  GST: "Month-wise GST turnover and how it compares with the accounts.",
  Property: "The property and the loan as a share of its value.",
  Education: "The course and its costs.",
  "Assets & net worth": "What the applicant owns, less what is owed.",
  Scorecard: "An indicative score of the case. It is a guide, not a lender's score.",
  "Checks & documents": "Verifications, discussion notes, documents and deviations.",
  Ratios: "Financial ratios worked out from the accounts.",
  "Eligibility methods": "The loan possible by each eligibility method.",
  "Repayment track": "The repayment track and which loans count.",
  "Working capital MPBF": "Maximum permissible bank finance for a working-capital limit.",
  "Fund flow": "Where money came from and where it went between the last two years.",
  "Policy checks": "Common lender checks, each passed, failed or not yet judged.",
  "Repayment schedule": "Month-by-month schedule of the proposed loan.",
  Sources: "Where the assumptions come from.",
  "Lender match": "Lenders whose recorded rules may fit. A person must confirm each one.",
  "Risks & recommendation": "Points for and against, and the staff recommendation.",
  "Missing information": "Questions still unanswered and documents pending.",
  // one per loan service
  "Working capital assessment": "Sizes a cash-credit or overdraft limit: operating cycle, turnover method, maximum permissible bank finance and drawing power.",
  "LC and guarantee assessment": "Sizes letter of credit and bank guarantee limits and the cash margin.",
  "Term loan DSCR": "Tests a business term loan on debt service cover, year by year, and on gearing.",
  "Machinery and vehicle funding": "Funding for an asset: cost, own contribution, useful life and repayment cover.",
  "Project appraisal": "Project cost, means of finance, promoter's contribution and repayment cover.",
  "Lease rental discounting": "The loan supported by the net rent over the remaining lease, and by the property value.",
  "Home loan assessment": "The loan supported by the home's value and by income.",
  "LAP assessment": "The loan supported by the property's value and by income, and the two taken together.",
  "Car loan assessment": "The loan supported by the car's price and by income.",
  "Personal loan assessment": "The loan supported by income share and by salary multiple.",
  "Securities and drawing power": "Drawing power against pledged securities.",
  "Education loan assessment": "The loan supported by course cost, with interest during the moratorium.",
};

const TERMS: [string, string][] = [
  ["EMI", "Equated monthly instalment. Excel: PMT(annual rate ÷ 12, months, −loan)."],
  ["FOIR", "Fixed obligations to income ratio: all monthly instalments ÷ monthly income."],
  ["LTV", "Loan to value: loan ÷ value of the property or asset."],
  ["EBITDA", "Profit before interest, tax, depreciation and amortisation."],
  ["PBDIT", "Profit before depreciation, interest and tax."],
  ["Cash profit", "Profit after tax with depreciation and partners' or directors' pay and interest added back, as the sheet states."],
  ["DSCR", "Debt service coverage ratio: cash available to repay ÷ repayments due. Below 1 means it does not cover them."],
  ["Current ratio", "Current assets ÷ current liabilities."],
  ["Debt equity", "Borrowings ÷ net worth."],
  ["ABB", "Average bank balance, taken from the balances on set dates each month."],
  ["MPBF", "Maximum permissible bank finance for working capital."],
  ["Drawing power", "What may be drawn on a limit after the margins on stock and debtors."],
  ["RTR", "Repayment track record of running loans."],
  ["Seasoning", "Months a loan has already run."],
];

type Cell = ExcelJS.Cell;
const textOf = (c: Cell | undefined): string => {
  const v = c?.value;
  if (typeof v === "string") return v.replace(/\s+/g, " ").trim();
  if (v && typeof v === "object" && "richText" in v) return v.richText.map((r) => r.text).join("").trim();
  return "";
};

const colNumber = (letters: string) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const REF = /((?:'[^']+'|[A-Za-z][A-Za-z0-9_]*)!)?(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(A-Za-z_])/g;

/** What a cell is called: the words to its left, with the heading above it where the row has several figures. */
function nameOf(ws: ExcelJS.Worksheet, row: number, col: number): string {
  let label = "";
  for (let c = col - 1; c >= 1 && c >= col - 14; c--) {
    const t = textOf(ws.findCell(row, c));
    if (t.length > 1) { label = t; break; }
  }
  let head = "";
  for (let r = row - 1; r >= 1 && r >= row - 60; r--) {
    const t = textOf(ws.findCell(r, col));
    if (t.length > 1) {
      // a heading names its column only when its row names others too; a lone band across the sheet does not
      let texts = 0;
      ws.getRow(r).eachCell((c) => { if (textOf(c).length > 0) texts += 1; });
      if (texts > 1) head = t;
      break;
    }
  }
  const short = (t: string) => (t.length > 60 ? `${t.slice(0, 57)}…` : t);
  if (label && head && head !== label && head.length <= 30) return `${short(label)}, ${head}`;
  return short(label || head);
}

/** The formula in words: each cell reference replaced by what the cell is called. */
export function inWords(wb: ExcelJS.Workbook, ws: ExcelJS.Worksheet, formula: string): string {
  let body = formula;
  // the usual wrappers only keep a sheet tidy while figures are missing; they are said once, not spelt out
  const wrapped = /^IFERROR\((.*),\s*(""|0)\)$/s.exec(body);
  if (wrapped) body = wrapped[1]!;
  const blank = /^IF\(\$?[A-Z]+\$?\d+="",\s*"",\s*(.*)\)$/s.exec(body);
  if (blank) body = blank[1]!;
  const inner = /^IFERROR\((.*),\s*(""|0)\)$/s.exec(body);
  if (inner) body = inner[1]!;
  // the signs are changed first, so that a name such as "Cash/Bank" is never touched
  return body
    .replace(/"[^"]*"|'[^']*'|\*|\//g, (t) => (t === "*" ? " × " : t === "/" ? " ÷ " : t))
    .replace(REF, (whole, sheet: string | undefined, _a, letters: string, _b, digits: string) => {
      const other = sheet ? wb.getWorksheet(sheet.slice(0, -1).replace(/^'|'$/g, "")) : ws;
      if (!other) return whole;
      const row = Number(digits);
      const col = colNumber(letters);
      const own = textOf(other.findCell(row, col));
      const name = own || nameOf(other, row, col);
      const where = other === ws ? "" : `${other.name}: `;
      return name ? `[${where}${name}]` : whole;
    });
}

/** Formulas that differ only by where they sit count as one. */
function shapeOf(formula: string, row: number, col: number): string {
  return formula.replace(REF, (_w, sheet: string | undefined, colFixed: string, letters: string, rowFixed: string, digits: string) =>
    `${sheet ?? ""}${colFixed ? letters : `c${colNumber(letters) - col}`}${rowFixed ? digits : `r${Number(digits) - row}`}`);
}

const PER_SHEET = 80;

export function addGuide(wb: ExcelJS.Workbook) {
  const sheets = wb.worksheets.filter((w) => w.name !== GUIDE);
  const guide = wb.addWorksheet(GUIDE, { views: [{ showGridLines: false }], properties: { tabColor: { argb: "FF0B1849" } }, pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  delete (guide.properties as { outlineProperties?: unknown }).outlineProperties;
  [16, 46, 70, 52, 14].forEach((w, i) => (guide.getColumn(i + 1).width = w));
  // "Banking" is the team's thirteen-account sheet in the Master CAM, and the plain month-wise one in the CRM's own CAM
  const master = sheets.some((s) => s.name === "Case Details");
  const aboutOf = (name: string) => (name === "Banking" && !master ? "Month-wise banking." : (ABOUT[name.trim()] ?? "Further working."));
  let r = 1;
  const side = { style: "thin" as const, color: { argb: "FFC5CCDA" } };
  const band = (text: string, fill: string, colour: string, size = 11) => {
    guide.mergeCells(r, 1, r, 5);
    const c = guide.getCell(r, 1);
    c.value = text;
    c.font = { bold: true, size, color: { argb: colour } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
    c.alignment = { vertical: "middle", wrapText: true, indent: 1 };
    guide.getRow(r).height = size > 12 ? 28 : 20;
    r += 1;
  };
  const line = (values: (string | number)[], head = false) => {
    values.forEach((v, i) => {
      const c = guide.getCell(r, i + 1);
      c.value = v;
      c.alignment = { wrapText: true, vertical: "top" };
      c.border = { top: side, bottom: side, left: side, right: side };
      c.font = head ? { bold: true, color: { argb: "FF0B1849" } } : { size: 10 };
      if (head) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F3F8" } };
    });
    r += 1;
  };
  const para = (text: string) => {
    guide.mergeCells(r, 1, r, 5);
    const c = guide.getCell(r, 1);
    c.value = text;
    c.alignment = { wrapText: true, vertical: "top", indent: 1 };
    guide.getRow(r).height = Math.max(16, Math.ceil(text.length / 180) * 15);
    r += 1;
  };

  band("GUIDE TO THIS CREDIT APPRAISAL MEMO", "FF0B1849", "FFFFFFFF", 15);
  para("This sheet explains every other sheet and how its figures are worked out. Words in [square brackets] are the names of the cells a formula uses. 'Used in' says how many cells follow the same formula, for example along the years or down the months.");
  para("Typed figures come from the CRM or are filled in by the person appraising. Formulas recalculate when a figure is changed. A formula shows blank or nil while the figures it needs are missing. Percentages used as assumptions are starting points: the lender's own policy decides.");
  r += 1;
  band("SHEETS IN THIS WORKBOOK", "FFFCEFC4", "FF0B1849");
  line(["No.", "Sheet", "What it is for", "", ""], true);
  guide.mergeCells(r - 1, 3, r - 1, 5);
  sheets.forEach((s, i) => {
    const about = aboutOf(s.name);
    line([i + 1, s.name.trim(), about, "", ""]);
    guide.mergeCells(r - 1, 3, r - 1, 5);
    guide.getRow(r - 1).height = Math.max(15, Math.ceil(about.length / 130) * 14);
  });
  r += 1;
  band("TERMS USED", "FFFCEFC4", "FF0B1849");
  for (const [term, meaning] of TERMS) {
    line(["", term, meaning, "", ""]);
    guide.mergeCells(r - 1, 3, r - 1, 5);
  }

  for (const ws of sheets) {
    const found = new Map<string, { at: string; name: string; words: string; formula: string; count: number }>();
    ws.eachRow((row, rowNo) =>
      row.eachCell((cell, colNo) => {
        if (cell.type !== ExcelJS.ValueType.Formula) return;
        const formula = cell.formula;
        if (!formula) return;
        const key = shapeOf(formula, rowNo, colNo);
        const held = found.get(key);
        if (held) held.count += 1;
        else found.set(key, { at: cell.address, name: nameOf(ws, rowNo, colNo), words: inWords(wb, ws, formula), formula: `=${formula}`, count: 1 });
      }),
    );
    r += 1;
    band(ws.name.trim().toUpperCase(), "FF0B1849", "FFFFFFFF");
    para(aboutOf(ws.name));
    if (!found.size) { para("No formulas: every figure on this sheet is typed or brought from the CRM."); continue; }
    line(["Cell", "Figure", "How it is worked out", "Excel formula", "Used in"], true);
    const list = [...found.values()];
    for (const f of list.slice(0, PER_SHEET)) {
      line([f.at, f.name, f.words, f.formula, f.count === 1 ? "1 cell" : `${f.count} cells`]);
      guide.getRow(r - 1).height = Math.min(120, Math.max(15, Math.ceil(Math.max(f.words.length / 80, f.formula.length / 58, f.name.length / 50)) * 13.5));
    }
    if (list.length > PER_SHEET) para(`${list.length - PER_SHEET} further formulas on this sheet follow the same patterns with other rows and columns.`);
  }
}
