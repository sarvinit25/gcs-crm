// Each loan service is sized in its own way: a cash-credit limit from the balance sheet, a term loan from its debt service
// cover, lease rental discounting from the rent, and so on. This adds the sheet for the lead's own service, with live
// formulas. Yellow cells are figures or assumptions to change; the percentages are common starting points, never a lender's
// policy, which always decides.
import type ExcelJS from "exceljs";
import type { Analysis } from "./cam-analysis";
import type { CamData } from "./cam-schema";

export type Service =
  | "WORKING_CAPITAL" | "NON_FUND" | "TERM_LOAN" | "ASSET" | "PROJECT" | "LRD"
  | "HOME" | "LAP" | "VEHICLE" | "PERSONAL" | "SECURITIES" | "EDUCATION";

const BY_SLUG: Record<string, Service> = {
  "cash-credit": "WORKING_CAPITAL", "overdraft-limit": "WORKING_CAPITAL", "unsecured-dod": "WORKING_CAPITAL", "bill-discounting": "WORKING_CAPITAL",
  "bank-guarantee": "NON_FUND", "letter-of-credit": "NON_FUND",
  "business-loan": "TERM_LOAN", "micro-business-loan": "TERM_LOAN", "professional-loan": "TERM_LOAN", cgtmse: "TERM_LOAN", "working-capital-term-loan": "TERM_LOAN", "private-funding": "TERM_LOAN",
  "machine-loan": "ASSET", "commercial-vehicle": "ASSET",
  "project-funding": "PROJECT", "education-infrastructure-loan": "PROJECT",
  "lease-rental-discounting": "LRD",
  "home-loan": "HOME", "balance-transfer": "HOME",
  "loan-against-property": "LAP", "micro-lap": "LAP", dlod: "LAP",
  "new-car-loan": "VEHICLE", "used-car-loan": "VEHICLE", "car-refinance": "VEHICLE",
  "personal-loan": "PERSONAL", "loan-consolidation": "PERSONAL",
  "loan-against-securities": "SECURITIES",
  "education-loan": "EDUCATION",
};

export const serviceOf = (slug: string | null | undefined): Service | null => BY_SLUG[(slug ?? "").toLowerCase()] ?? null;

export const SERVICE_SHEET: Record<Service, string> = {
  WORKING_CAPITAL: "Working capital assessment",
  NON_FUND: "LC and guarantee assessment",
  TERM_LOAN: "Term loan DSCR",
  ASSET: "Machinery and vehicle funding",
  PROJECT: "Project appraisal",
  LRD: "Lease rental discounting",
  HOME: "Home loan assessment",
  LAP: "LAP assessment",
  VEHICLE: "Car loan assessment",
  PERSONAL: "Personal loan assessment",
  SECURITIES: "Securities and drawing power",
  EDUCATION: "Education loan assessment",
};

type Format = "money" | "percent" | "number" | "times" | "text";
/** A row is a heading, or a labelled figure: typed (yellow) or worked out. In a formula, {key} is that row's value cell. */
type Line = string | { key?: string; label: string; value?: number | string | null; formula?: string; format?: Format; note?: string };

const MONEY = '[>=10000000]##\\,##\\,##\\,##0;[>=100000]##\\,##\\,##0;##,##0';
const FORMATS: Record<Format, string> = { money: MONEY, percent: '0.0"%"', number: "#,##0.##", times: '0.00" times"', text: "@" };

type Facts = {
  turnover: number | null; profit: number | null; depreciation: number | null; interest: number | null;
  currentAssets: number | null; currentLiabilities: number | null; debtors: number | null; stock: number | null; creditors: number | null; netWorth: number | null; debt: number | null;
  ask: number | null; rate: number; months: number; existingEmi: number; income: number | null; value: number | null; agreement: number | null; rent: number | null; netSalary: number | null;
};

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

function facts(data: CamData, a: Analysis): Facts {
  const income = (data.income ?? {}) as Record<string, unknown>;
  const first = (v: unknown) => ((Array.isArray(v) ? v[0] : undefined) ?? {}) as Record<string, unknown>;
  const y = first(income.financials);
  const b = first(income.balanceSheet);
  const property = (data.property ?? {}) as Record<string, unknown>;
  const debt = [b.bankDebt, b.highCostDebt, b.promoterLoans].map(num).filter((v): v is number => v !== null);
  return {
    turnover: num(y.turnover), profit: num(y.netProfit), depreciation: num(y.depreciation), interest: num(y.interestPaid),
    currentAssets: num(b.currentAssets), currentLiabilities: num(b.currentLiabilities), debtors: num(b.debtors), stock: num(b.inventory), creditors: num(b.creditors), netWorth: num(b.netWorth),
    debt: debt.length ? debt.reduce((s, v) => s + v, 0) : null,
    ask: num(a.requested), rate: a.rate, months: a.tenureMonths, existingEmi: a.existingEmi, income: num(a.monthlyIncome),
    value: num(property.marketValue), agreement: num(property.agreementValue), rent: num(property.monthlyRent) ?? num(income.rentalIncome), netSalary: num(income.netMonthly),
  };
}

/** The rows common to every sheet: what is asked and on what terms. */
const terms = (f: Facts): Line[] => [
  "The request",
  { key: "ask", label: "Amount asked", value: f.ask, format: "money" },
  { key: "rate", label: "Rate of interest, % a year", value: f.rate, format: "percent" },
  { key: "months", label: "Tenure, months", value: f.months, format: "number" },
];
const emiOfAsk: Line = { key: "emi", label: "EMI on the amount asked", formula: "IF({ask}>0,PMT({rate}/1200,{months},-{ask}),0)", format: "money" };
/** The loan that a monthly instalment supports. */
const loanFor = (emi: string) => `IF(${emi}>0,PV({rate}/1200,{months},-${emi}),0)`;
const incomeRoom = (f: Facts, share: number): Line[] => [
  "Repayment capacity",
  { key: "income", label: "Income considered, a month", value: f.income, format: "money" },
  { key: "running", label: "EMIs already running", value: f.existingEmi, format: "money" },
  { key: "foir", label: "Share of income allowed for all EMIs, %", value: share, format: "percent", note: "Assumption: set to the lender's policy" },
  { key: "room", label: "Room for a new EMI", formula: "MAX({income}*{foir}/100-{running},0)", format: "money" },
  { key: "byIncome", label: "Loan the income supports", formula: loanFor("{room}"), format: "money" },
  emiOfAsk,
  { key: "after", label: "EMIs after this loan, % of income", formula: 'IF({income}>0,({running}+{emi})/{income}*100,"")', format: "percent" },
];
const verdict = (eligible: string): Line[] => [
  "Result",
  { key: "eligible", label: "Eligible amount (the lower of the tests above)", formula: eligible, format: "money" },
  { key: "short", label: "Asked for more than eligible by", formula: "MAX({ask}-{eligible},0)", format: "money" },
  { label: "Verdict", formula: 'IF({eligible}<=0,"Figures needed",IF({ask}<={eligible},"Within the eligible amount","Above the eligible amount"))', format: "text" },
];

const cover = (f: Facts): Line[] => [
  "Cash available to repay (latest year)",
  { key: "profit", label: "Net profit after tax", value: f.profit, format: "money" },
  { key: "dep", label: "Depreciation", value: f.depreciation, format: "money" },
  { key: "int", label: "Interest on term loans", value: f.interest, format: "money" },
  { key: "cash", label: "Cash available for debt service", formula: "{profit}+{dep}+{int}", format: "money" },
];

const years = (count: number): Line[] => {
  const out: Line[] = ["Debt service cover, year by year", { key: "growth", label: "Growth in cash available each year, %", value: 5, format: "percent", note: "Assumption" }];
  for (let n = 1; n <= count; n++) {
    out.push({ key: `y${n}`, label: `Year ${n}: debt service cover`, formula: `IF({months}>=${12 * (n - 1) + 1},({cash}+{extra})*(1+{growth}/100)^${n - 1}/({running}*12+{emi}*MIN(12,{months}-${12 * (n - 1)})),"")`, format: "times" });
  }
  const all = Array.from({ length: count }, (_, n) => `{y${n + 1}}`).join(",");
  out.push({ key: "avg", label: "Average cover", formula: `IFERROR(AVERAGE(${all}),"")`, format: "times" });
  out.push({ key: "low", label: "Lowest cover", formula: `IFERROR(MIN(${all}),"")`, format: "times" });
  return out;
};

function lines(service: Service, f: Facts): Line[] {
  switch (service) {
    case "WORKING_CAPITAL":
      return [
        ...terms(f),
        "Figures (latest year)",
        { key: "sales", label: "Turnover, latest year", value: f.turnover, format: "money" },
        { key: "growth", label: "Expected growth in turnover, %", value: 15, format: "percent", note: "Assumption" },
        { key: "next", label: "Projected turnover", formula: "{sales}*(1+{growth}/100)", format: "money" },
        { key: "stock", label: "Stock", value: f.stock, format: "money" },
        { key: "debtors", label: "Debtors", value: f.debtors, format: "money" },
        { key: "creditors", label: "Creditors", value: f.creditors, format: "money" },
        { key: "ca", label: "Total current assets", value: f.currentAssets, format: "money" },
        { key: "cl", label: "Current liabilities, including bank borrowing", value: f.currentLiabilities, format: "money" },
        { key: "bank", label: "of which: bank borrowing for working capital", value: null, format: "money" },
        "Operating cycle (days, on turnover)",
        { key: "sd", label: "Stock days", formula: 'IF({sales}>0,{stock}/{sales}*365,"")', format: "number" },
        { key: "dd", label: "Debtor days", formula: 'IF({sales}>0,{debtors}/{sales}*365,"")', format: "number" },
        { key: "cd", label: "Creditor days", formula: 'IF({sales}>0,{creditors}/{sales}*365,"")', format: "number" },
        { label: "Net operating cycle, days", formula: 'IFERROR({sd}+{dd}-{cd},"")', format: "number" },
        "1. Turnover method (usual for smaller limits)",
        { key: "need", label: "Working capital taken as share of projected turnover, %", value: 25, format: "percent" },
        { key: "margin", label: "Borrower's own margin, % of projected turnover", value: 5, format: "percent" },
        { key: "m0", label: "Bank limit by the turnover method", formula: "{next}*({need}-{margin})/100", format: "money" },
        "2. Maximum permissible bank finance",
        { key: "ocl", label: "Current liabilities other than bank borrowing", formula: "{cl}-{bank}", format: "money" },
        { key: "gap", label: "Working capital gap", formula: "{ca}-{ocl}", format: "money" },
        { key: "m1", label: "Method I: 75% of the gap", formula: "MAX({gap}*0.75,0)", format: "money" },
        { key: "m2", label: "Method II: 75% of current assets less other current liabilities", formula: "MAX({ca}*0.75-{ocl},0)", format: "money" },
        "3. Drawing power on stock and debtors",
        { key: "sm", label: "Margin on stock, %", value: 25, format: "percent" },
        { key: "dm", label: "Margin on debtors (usually only those under 90 days), %", value: 40, format: "percent" },
        { key: "dp", label: "Drawing power", formula: "MAX(({stock}-{creditors})*(1-{sm}/100),0)+{debtors}*(1-{dm}/100)", format: "money" },
        "Liquidity",
        { label: "Current ratio (1.33 is the classic floor)", formula: 'IF({cl}>0,{ca}/{cl},"")', format: "times" },
        { key: "eligible", label: "Limit suggested: the higher of turnover method and Method II", formula: "MAX({m0},{m2})", format: "money", note: "Lenders choose the method in their own policy" },
        { label: "Asked for more than suggested by", formula: "MAX({ask}-{eligible},0)", format: "money" },
        { label: "Interest a month if the whole amount asked is drawn", formula: "{ask}*{rate}/1200", format: "money" },
      ];
    case "NON_FUND":
      return [
        ...terms(f),
        "Letter of credit",
        { key: "buy", label: "Purchases on letter of credit in a year", value: null, format: "money" },
        { key: "lead", label: "Lead time, days", value: 15, format: "number" },
        { key: "usance", label: "Usance (credit period), days", value: 90, format: "number" },
        { key: "lc", label: "Letter of credit limit needed", formula: "{buy}*({lead}+{usance})/365", format: "money" },
        "Bank guarantee",
        { key: "held", label: "Guarantees outstanding now", value: null, format: "money" },
        { key: "new", label: "New guarantees expected in the year", value: null, format: "money" },
        { key: "end", label: "Guarantees expiring in the year", value: null, format: "money" },
        { key: "bg", label: "Guarantee limit needed", formula: "MAX({held}+{new}-{end},0)", format: "money" },
        "Margin and security",
        { key: "cm", label: "Cash margin, %", value: 15, format: "percent", note: "Assumption" },
        { label: "Cash margin on both limits", formula: "({lc}+{bg})*{cm}/100", format: "money" },
        { key: "nw", label: "Net worth", value: f.netWorth, format: "money" },
        { label: "Both limits as times net worth", formula: 'IF({nw}>0,({lc}+{bg})/{nw},"")', format: "times" },
        { label: "Total non-fund limit needed", formula: "{lc}+{bg}", format: "money" },
      ];
    case "TERM_LOAN":
      return [
        ...terms(f),
        emiOfAsk,
        { key: "running", label: "EMIs already running", value: f.existingEmi, format: "money" },
        ...cover(f),
        { key: "extra", label: "Extra yearly cash this loan is expected to earn", value: 0, format: "money" },
        ...years(7),
        "Gearing",
        { key: "debt", label: "Borrowings now", value: f.debt, format: "money" },
        { key: "nw", label: "Net worth", value: f.netWorth, format: "money" },
        { label: "Debt to net worth after this loan", formula: 'IF({nw}>0,({debt}+{ask})/{nw},"")', format: "times" },
        { key: "need", label: "Cover the lender asks for", value: 1.25, format: "number", note: "Often 1.25 for trade and services, 1.5 for manufacturing" },
        { label: "Verdict on cover", formula: 'IFERROR(IF({low}>={need},"Cover is enough","Cover is short in at least one year"),"Figures needed")', format: "text" },
      ];
    case "ASSET":
      return [
        ...terms(f),
        "The asset",
        { key: "cost", label: "Cost of machinery or vehicle", value: null, format: "money" },
        { key: "other", label: "Taxes, installation and other costs", value: 0, format: "money" },
        { key: "margin", label: "Buyer's own contribution, %", value: 20, format: "percent", note: "Assumption" },
        { key: "life", label: "Useful life, months", value: 120, format: "number" },
        { key: "fund", label: "Loan the asset supports", formula: "({cost}+{other})*(1-{margin}/100)", format: "money" },
        { label: "Own money needed for the amount asked", formula: "MAX({cost}+{other}-{ask},0)", format: "money" },
        { label: "Tenure within useful life?", formula: 'IF({months}<={life},"Yes","No: longer than the asset lasts")', format: "text" },
        emiOfAsk,
        { key: "running", label: "EMIs already running", value: f.existingEmi, format: "money" },
        ...cover(f),
        { key: "extra", label: "Extra yearly cash the asset is expected to earn", value: 0, format: "money" },
        ...years(5),
        ...verdict("{fund}"),
      ];
    case "PROJECT":
      return [
        ...terms(f),
        "Cost of the project",
        { key: "c1", label: "Land and site", value: null, format: "money" },
        { key: "c2", label: "Building and civil work", value: null, format: "money" },
        { key: "c3", label: "Plant, machinery and equipment", value: null, format: "money" },
        { key: "c4", label: "Pre-operative expenses and interest during construction", value: null, format: "money" },
        { key: "c5", label: "Contingency and margin for working capital", value: null, format: "money" },
        { key: "total", label: "Total project cost", formula: "{c1}+{c2}+{c3}+{c4}+{c5}", format: "money" },
        "Means of finance",
        { key: "own", label: "Promoter's capital", value: null, format: "money" },
        { key: "unsec", label: "Unsecured loans and advances", value: 0, format: "money" },
        { label: "Term loan (amount asked)", formula: "{ask}", format: "money" },
        { label: "Funds still to be tied up", formula: "MAX({total}-{own}-{unsec}-{ask},0)", format: "money" },
        { label: "Promoter's contribution, %", formula: 'IF({total}>0,({own}+{unsec})/{total}*100,"")', format: "percent" },
        { label: "Debt to equity", formula: 'IF({own}+{unsec}>0,{ask}/({own}+{unsec}),"")', format: "times" },
        { key: "cap", label: "Most that may be lent, % of project cost", value: 70, format: "percent", note: "Assumption" },
        emiOfAsk,
        { key: "running", label: "EMIs already running", value: f.existingEmi, format: "money" },
        ...cover(f),
        { key: "extra", label: "Yearly cash expected from the project", value: null, format: "money" },
        ...years(7),
        ...verdict("{total}*{cap}/100"),
      ];
    case "LRD":
      return [
        ...terms(f),
        "The lease",
        { key: "rent", label: "Rent a month", value: f.rent, format: "money" },
        { key: "tds", label: "Tax deducted at source, %", value: 10, format: "percent" },
        { key: "cost", label: "Property tax and maintenance borne by the owner, a month", value: 0, format: "money" },
        { key: "net", label: "Net rent a month", formula: "MAX({rent}*(1-{tds}/100)-{cost},0)", format: "money" },
        { key: "left", label: "Lease period remaining, months", value: null, format: "number" },
        { key: "use", label: "Share of net rent that may go to the EMI, %", value: 90, format: "percent", note: "Assumption" },
        { key: "term", label: "Months the rent can repay", formula: "IF({left}>0,MIN({left},{months}),{months})", format: "number" },
        { key: "byRent", label: "Loan the rent supports", formula: "IF({net}>0,PV({rate}/1200,{term},-{net}*{use}/100),0)", format: "money" },
        "The property",
        { key: "value", label: "Market value", value: f.value, format: "money" },
        { key: "ltv", label: "Most that may be lent, % of value", value: 65, format: "percent", note: "Assumption" },
        { key: "byValue", label: "Loan the property supports", formula: "{value}*{ltv}/100", format: "money" },
        emiOfAsk,
        { label: "Net rent to EMI (lenders often ask for at least 1.15)", formula: 'IF({emi}>0,{net}/{emi},"")', format: "times" },
        ...verdict("MIN({byRent},{byValue})"),
      ];
    case "HOME":
      return [
        ...terms(f),
        "The home",
        { key: "agreement", label: "Agreement value", value: f.agreement, format: "money" },
        { key: "value", label: "Market value", value: f.value, format: "money" },
        { key: "base", label: "Value the lender takes (the lower)", formula: "IF(AND({agreement}>0,{value}>0),MIN({agreement},{value}),MAX({agreement},{value}))", format: "money" },
        { key: "ltv", label: "Most that may be lent, % of value", formula: "IF({ask}<=3000000,90,IF({ask}<=7500000,80,75))", format: "percent", note: "Slab by loan amount: check the current RBI direction" },
        { key: "byValue", label: "Loan the property supports", formula: "{base}*{ltv}/100", format: "money" },
        { label: "Own contribution needed", formula: "MAX({agreement}-MIN({ask},{byValue}),0)", format: "money" },
        ...incomeRoom(f, 55),
        ...verdict("MIN({byValue},{byIncome})"),
      ];
    case "LAP":
      return [
        ...terms(f),
        "The property",
        { key: "value", label: "Market value", value: f.value, format: "money" },
        { key: "ltv", label: "Most that may be lent, % of value", value: 65, format: "percent", note: "Often 70 residential, 65 commercial, 55 industrial" },
        { key: "byValue", label: "Loan the property supports", formula: "{value}*{ltv}/100", format: "money" },
        ...incomeRoom(f, 65),
        { label: "Repayment share plus loan to value (double whammy)", formula: 'IF({value}>0,{after}+{ask}/{value}*100,"")', format: "percent" },
        ...verdict("MIN({byValue},{byIncome})"),
      ];
    case "VEHICLE":
      return [
        ...terms(f),
        "The car",
        { key: "price", label: "On-road price, or valuation for a used car", value: null, format: "money" },
        { key: "age", label: "Age of the car now, years", value: 0, format: "number" },
        { key: "ltv", label: "Most that may be lent, % of price", value: 85, format: "percent", note: "Assumption: lower for used cars and refinance" },
        { key: "byValue", label: "Loan the car supports", formula: "{price}*{ltv}/100", format: "money" },
        { label: "Age of the car when the loan ends, years", formula: "{age}+{months}/12", format: "number" },
        ...incomeRoom(f, 55),
        ...verdict("MIN({byValue},{byIncome})"),
      ];
    case "PERSONAL":
      return [
        ...terms(f),
        ...incomeRoom(f, 55),
        "Salary multiple",
        { key: "salary", label: "Net salary a month", value: f.netSalary ?? f.income, format: "money" },
        { key: "times", label: "Times the monthly salary the lender allows", value: 20, format: "number", note: "Assumption" },
        { key: "bySalary", label: "Loan by salary multiple", formula: "{salary}*{times}", format: "money" },
        ...verdict("MIN({byIncome},{bySalary})"),
      ];
    case "SECURITIES": {
      const kinds: [string, string, number][] = [["s1", "Listed shares", 50], ["s2", "Equity mutual funds", 50], ["s3", "Debt mutual funds", 75], ["s4", "Bonds", 75], ["s5", "Insurance surrender value", 80]];
      return [
        ...terms(f),
        "Securities pledged: today's value and the share that may be drawn",
        ...kinds.flatMap(([key, label, share]): Line[] => [
          { key: `${key}v`, label: `${label}: value`, value: null, format: "money" },
          { key: `${key}p`, label: `${label}: share that may be drawn, %`, value: share, format: "percent", note: "Assumption: check the lender's list and RBI limits" },
        ]),
        { key: "dp", label: "Drawing power", formula: kinds.map(([k]) => `{${k}v}*{${k}p}/100`).join("+"), format: "money" },
        { label: "Interest a month if the amount asked is drawn", formula: "{ask}*{rate}/1200", format: "money" },
        ...verdict("{dp}"),
      ];
    }
    case "EDUCATION":
      return [
        ...terms(f),
        "Cost of the course",
        { key: "fees", label: "Tuition and college fees", value: null, format: "money" },
        { key: "living", label: "Living, travel, books and equipment", value: null, format: "money" },
        { key: "aid", label: "Scholarship and own funds already arranged", value: 0, format: "money" },
        { key: "total", label: "Total cost", formula: "{fees}+{living}", format: "money" },
        { key: "margin", label: "Own contribution the lender asks, %", value: 5, format: "percent", note: "Assumption: often higher for study abroad" },
        { key: "need", label: "Loan the cost supports", formula: "MAX({total}*(1-{margin}/100)-{aid},0)", format: "money" },
        "Moratorium",
        { key: "wait", label: "Course plus grace period, months", value: 30, format: "number" },
        { key: "add", label: "Simple interest during the moratorium", formula: "{ask}*{rate}/1200*{wait}", format: "money" },
        { label: "EMI after the moratorium, interest added", formula: "IF({ask}>0,PMT({rate}/1200,{months},-({ask}+{add})),0)", format: "money" },
        ...incomeRoom(f, 50),
        ...verdict("{need}"),
      ];
  }
}

export function addServiceSheet(wb: ExcelJS.Workbook, service: Service, data: CamData, a: Analysis, subtitle: string) {
  const ws = wb.addWorksheet(SERVICE_SHEET[service], { views: [{ showGridLines: false }], properties: { tabColor: { argb: "FFE4B028" } }, pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  [58, 24, 52].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  // it is the first thing to read after the summary
  const summary = wb.getWorksheet("Summary") as unknown as { orderNo: number } | undefined;
  if (summary) (ws as unknown as { orderNo: number }).orderNo = summary.orderNo + 0.5;
  const banner = (row: number, text: string, size: number, fill: string, colour: string) => {
    ws.mergeCells(row, 1, row, 3);
    const c = ws.getCell(row, 1);
    c.value = text;
    c.font = { bold: true, size, color: { argb: colour } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
    c.alignment = { vertical: "middle", indent: 1 };
    ws.getRow(row).height = size > 12 ? 28 : 20;
  };
  banner(1, SERVICE_SHEET[service].toUpperCase(), 15, "FF0B1849", "FFFFFFFF");
  ws.mergeCells(2, 1, 2, 3);
  ws.getCell(2, 1).value = `${subtitle}. Yellow cells can be changed; blank ones count as nil. The lender's own policy decides.`;
  ws.getCell(2, 1).font = { italic: true, size: 9, color: { argb: "FF6B7280" } };

  const all = lines(service, facts(data, a));
  // every row's place is settled first, so a formula may use a figure that comes further down
  const at = new Map<string, string>();
  let row = 4;
  const placed = all.map((line) => {
    if (typeof line === "string" && row > 4) row += 1;
    const r = row++;
    if (typeof line !== "string" && line.key) at.set(line.key, `B${r}`);
    return { line, r };
  });
  const side = { style: "thin" as const, color: { argb: "FFD7DCE5" } };
  const box = { top: side, bottom: side, left: side, right: side };
  for (const { line, r } of placed) {
    if (typeof line === "string") {
      banner(r, line, 11, "FFFCEFC4", "FF0B1849");
      continue;
    }
    const label = ws.getCell(r, 1);
    label.value = line.label;
    label.alignment = { wrapText: true, vertical: "top", indent: 1 };
    label.border = box;
    const value = ws.getCell(r, 2);
    value.border = box;
    value.numFmt = FORMATS[line.format ?? "number"];
    if (line.formula) {
      const formula = line.formula.replace(/\{(\w+)\}/g, (_, k: string) => {
        const ref = at.get(k);
        if (!ref) throw new Error(`${service}: no row called ${k}`);
        return ref;
      });
      value.value = { formula };
      value.font = { bold: true };
    } else {
      value.value = line.value ?? null;
      value.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF4C2" } };
    }
    if (line.note) {
      ws.getCell(r, 3).value = line.note;
      ws.getCell(r, 3).font = { size: 9, color: { argb: "FF6B7280" } };
      ws.getCell(r, 3).alignment = { wrapText: true, vertical: "top" };
    }
  }
}
