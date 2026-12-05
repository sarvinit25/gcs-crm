// The "Guide" sheet at the end of a CAM: what each sheet is for and how every figure on it is worked out. The formula list is
// read from the workbook itself, so it can never describe a formula that is not there.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ExcelJS from "exceljs";

export const GUIDE = "Guide";

/** For each sheet: what it is for, what it shows and why it is needed. */
const ABOUT = JSON.parse(readFileSync(join(__dirname, "..", "..", "assets", "cam-guide.json"), "utf8")) as Record<string, [string, string, string]>;
const FURTHER: [string, string, string] = ["Further working.", "", ""];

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
      // the cell's place names it; what is typed in it is the customer's figure or detail, not its name
      const name = nameOf(other, row, col) || own;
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
  const aboutOf = (name: string) => ABOUT[name === "Banking" && !master ? "Banking (CRM)" : name.trim()] ?? FURTHER;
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
    const about = aboutOf(s.name)[0];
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

  // each tab also says what it shows, as a note on its first cell (hover to read), without moving anything on the sheet
  for (const ws of sheets) {
    const [purpose, shows] = aboutOf(ws.name);
    const first = ws.getCell("A1");
    if (!first.note) first.note = [`${ws.name.trim()}: ${purpose}`, shows && `Shows: ${shows}`].filter(Boolean).join("\n\n");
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
    const [purpose, shows, why] = aboutOf(ws.name);
    for (const [label, words] of [["What it is for", purpose], ["What it shows", shows], ["Why it is needed", why]] as const) {
      if (!words) continue;
      line([label, words, "", "", ""]);
      guide.getCell(r - 1, 1).font = { bold: true, color: { argb: "FF0B1849" } };
      guide.mergeCells(r - 1, 2, r - 1, 5);
      guide.getRow(r - 1).height = Math.max(16, Math.ceil(words.length / 160) * 15);
    }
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
