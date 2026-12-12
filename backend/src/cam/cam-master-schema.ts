// The boxes only the team's Master CAM asks for, so they can be typed in the CRM instead of in Excel. All are staff only
// and optional; where one is left blank the Master CAM uses what the rest of the CAM already holds.
import type { Column, Section, Table } from "./cam-schema";

const text = (key: string, label: string): Column => ({ key, label, type: "text" });
const money = (key: string, label: string): Column => ({ key, label, type: "money" });
const num = (key: string, label: string): Column => ({ key, label, type: "number" });
const date = (key: string, label: string): Column => ({ key, label, type: "date" });
const pick = (key: string, label: string, options: string[]): Column => ({ key, label, type: "select", options });
const table = (key: string, label: string, maxRows: number, columns: Column[], hint?: string): Table => ({ key, label, maxRows, startRows: 1, columns, ...(hint && { hint }) });

/** The profit and loss and balance sheet lines of the Fin sheets that are typed, by their row on the sheet. */
export const FIN_HEADS: [string, number][] = [
  ["Sales", 7], ["Other Income - Operating", 8], ["Other Income - Non Operating", 9], ["Material Cost", 11], ["Power, Fuel, Wages, Other Dir Exp", 12],
  ["Employees Cost", 14], ["General and admin Expenses", 15], ["S&D expenses", 16], ["Other Expenses", 17], ["Depreciation", 20],
  ["Interest on loans other than CC/OD", 22], ["Interest on CC/OD", 23], ["Interest paid to partners/Directors", 24], ["Interest paid to others/Bank charges", 25], ["Extraordinary expense (Income)", 26],
  ["Tax Paid", 28], ["Deferred tax provision", 29], ["Directors Remuneration/ Partners Salary", 31], ["Interest paid to partners/ Directors/Co applicants", 32],
  ["Equity Capital (paid up)", 36], ["Reserves & Surplus", 37], ["Less: Misc Exp", 38], ["Less: Intangible assets", 39], ["Preference Capital", 41], ["Debentures", 42],
  ["Term Loans (Secured)", 43], ["Term Loans (Unsecured)", 44], ["Fixed Deposits", 45], ["CC/OD", 47], ["Other bank Loans", 48], ["Unsec Loans (Non Promoters)", 49],
  ["Unsecured Loan from promoters", 50], ["Deferred tax liability", 51], ["Accounts payable", 54], ["Other Current liabilities/provision", 55],
  ["Land & Building", 62], ["Plant and machinery", 63], ["Other Fixed Assets", 64], ["Investments", 65], ["Deferred tax asset", 66],
  ["Debtors - Greater than 6 months", 69], ["Debtors - Less than 6 months", 70], ["Raw material", 72], ["WIP", 73], ["Finished Goods", 74], ["Cash/Bank", 75],
  ["Loans and advances - Directors/ Partners", 76], ["Loans and advances - Others", 77], ["Other current assets", 78],
];

const finTable = (key: string, label: string): Table =>
  table(key, label, FIN_HEADS.length, [pick("head", "Particulars", FIN_HEADS.map((h) => h[0])), money("y1", "Latest year (₹)"), money("y2", "Year before (₹)"), money("y3", "Two years before (₹)")], "One row per head, in rupees. The Excel shows them in lakhs.");

const staff = { customer: false, families: "all" as const, extra: true };

export const MASTER_SECTIONS: Section[] = [
  {
    ...staff,
    id: "masterCase",
    title: "Case details",
    ask: { title: "Your bank and accountant", fields: ["bankBranch", "collateralType", "caName", "caContact", "caAddress"], tables: [] },
    intro: "Fill only what the rest of the CAM does not already hold.",
    fields: [
      { key: "bankBranch", label: "Bank & branch name", type: "text" },
      { key: "rmName", label: "RM name", type: "text" },
      { key: "collateralType", label: "Collateral type", type: "text" },
      { key: "loanType", label: "Loan type, as written on the sheet", type: "text" },
      { key: "caName", label: "Accountant / CA: name", type: "text" },
      { key: "caContact", label: "Accountant / CA: contact number", type: "text" },
      { key: "caAddress", label: "Accountant / CA: office address", type: "longtext" },
    ],
    tables: [
      table("shares", "Share holding", 5, [pick("who", "Person", ["Applicant", "Co-Applicant 1", "Co-Applicant 2", "Co-Applicant 3", "Co-Applicant 4"]), { key: "share", label: "Share holding %", type: "percent" }]),
      table("properties", "Properties", 4, [pick("property", "Property", ["1", "2", "3", "4"]), text("title", "Property type"), text("address", "Address"), text("note", "Note")]),
      table("valuations", "Valuations", 12, [pick("property", "Property", ["1", "2", "3", "4"]), pick("valuation", "Valuation", ["1", "2", "3"]), text("valuer", "Valuer"), num("carpet", "Carpet area (sq ft)"), num("builtUp", "Built-up area (sq ft)"), money("rate", "Rate per sq ft"), money("parking", "Parking amount"), money("agreement", "Agreement value"), money("market", "Market value, if given as one figure")]),
    ],
  },
  {
    ...staff,
    id: "masterFin",
    title: "Financials: profit and loss and balance sheet",
    ask: { title: "Your business entities and accounts", fields: ["entity2", "entity3", "year1", "year2", "year3", "audited"], tables: [], show: { path: "income.profile", in: ["Self-employed professional", "Self-employed business"] } },
    intro: "Anything typed here replaces what is worked out from the business financials above.",
    fields: [
      { key: "entity2", label: "Second business / entity name", type: "text" },
      { key: "entity3", label: "Third business / entity name", type: "text" },
      { key: "year1", label: "Latest financial year", type: "text" },
      { key: "year2", label: "Year before", type: "text" },
      { key: "year3", label: "Two years before", type: "text" },
      { key: "audited", label: "Audited or provisional", type: "select", options: ["Audited", "Provisional"] },
      { key: "comments", label: "Comments on Financials", type: "longtext" },
    ],
    tables: [finTable("fin1", "Profit and loss and balance sheet: main entity"), finTable("fin2", "Profit and loss and balance sheet: second entity"), finTable("fin3", "Profit and loss and balance sheet: third entity")],
  },
  {
    ...staff,
    id: "masterSales",
    title: "Financial snapshot: sales and returns",
    ask: { title: "Your industry", fields: ["industry"], tables: [], show: { path: "income.profile", in: ["Self-employed professional", "Self-employed business"] } },
    fields: [{ key: "industry", label: "Industry", type: "text" }],
    tables: [
      table("cst", "CST Returns", 12, [text("month", "Month (e.g. Oct 2026)"), money("amount", "Amount (₹)")]),
      table("register", "Sales Register", 12, [text("month", "Month"), money("amount", "Amount (₹)")]),
      table("register2", "Sales Register, second", 12, [text("month", "Month"), money("amount", "Amount (₹)")]),
    ],
  },
  {
    ...staff,
    id: "masterEligibility",
    title: "Eligibility choices",
    fields: [
      { key: "propertyType", label: "Type of Property", type: "select", options: ["SORP", "SOCP", "Alternate Residential", "Rented Commercial"] },
      { key: "professionalType", label: "Type of Professional", type: "select", options: ["Practising Doctor", "Practising Architect", "Practising Chartered Accountant"] },
      { key: "product", label: "Product offered", type: "text" },
      { key: "foirPct", label: "Share of income allowed for EMIs, FOIR (%)", type: "percent" },
    ],
    tables: [],
  },
  {
    ...staff,
    id: "masterBanking",
    title: "Banking: up to 13 accounts",
    intro: "Accounts 1 and 2 are filled from the banking above; type here to add more or to change them.",
    fields: [],
    tables: [
      table("accounts", "Accounts", 13, [pick("no", "Bank number", Array.from({ length: 13 }, (_, i) => String(i + 1))), text("bank", "Bank name"), text("last4", "Account number (last 4)"), text("type", "Type of account"), money("limit", "Limit of account")]),
      table("months", "Month by month", 156, [pick("no", "Bank number", Array.from({ length: 13 }, (_, i) => String(i + 1))), text("month", "Month (e.g. Oct 2026)"), money("bal5", "Balance 5th"), money("bal10", "Balance 10th"), money("bal15", "Balance 15th"), money("bal20", "Balance 20th"), num("debitNo", "Debits: no."), money("debit", "Debits: amount"), num("creditNo", "Gross credits: no."), money("credit", "Gross credits: amount"), num("exceptionNo", "Exceptional credits: no."), money("exception", "Exceptional credits: amount"), num("inward", "Bounce I/W"), num("outward", "Bounce O/W")]),
    ],
  },
  {
    ...staff,
    id: "masterRtr",
    title: "Repayment track record of existing loans",
    fields: [],
    tables: [table("rows", "Extra columns for each loan", 20, [num("sno", "Loan S.No. on the RTR sheet"), text("account", "Loan A/c No."), text("cibil", "CIBIL"), text("banking", "Banking"), text("financials", "Financials"), text("letter", "Letter / Schedule"), date("start", "Loan start date"), num("tenure", "Tenor (months)"), money("amount", "Loan amount"), text("repay", "Repayment from which account")])],
  },
  {
    ...staff,
    id: "masterPd",
    title: "Personal discussion (PD) sheet",
    fields: [
      { key: "personMet", label: "Person Met", type: "text" },
      { key: "location", label: "PD Location", type: "text" },
      { key: "date", label: "Date", type: "date" },
      { key: "doneBy", label: "PD done by", type: "text" },
      { key: "background", label: "Business Background (When, Who, Business model, Business Margin)", type: "longtext" },
      { key: "group", label: "Brief of Group companies (Sister Concern)", type: "longtext" },
      { key: "shareholding", label: "Share Holding Pattern & Directors / Partners Details", type: "longtext" },
      { key: "cibil", label: "CIBIL Clarifications for Applicant / Co-applicants", type: "longtext" },
      { key: "groupCibil", label: "Remarks on CIBIL of Group Concerns / Other Family Members not on loan", type: "longtext" },
      { key: "banking", label: "Banking (Working Capital Limits; % Utilization; Collateral Details; Last Renewal Date)", type: "longtext" },
      { key: "conduct", label: "Banking Conduct (Clarification on Chq bounces, Debits, Credits)", type: "longtext" },
      { key: "turnover", label: "Turnover Validation - Financials / Tax return / Banking", type: "longtext" },
      { key: "emi", label: "Comments on incremental EMI", type: "longtext" },
      { key: "eligibility", label: "Eligibility clarifications", type: "longtext" },
      { key: "endUse", label: "End Use", type: "longtext" },
      { key: "other", label: "Any other clarifications", type: "longtext" },
      { key: "basis", label: "Recommendation Basis / Strength", type: "longtext" },
      { key: "gtiYear1", label: "GTI: latest financial year", type: "text" },
      { key: "gtiYear2", label: "GTI: year before", type: "text" },
    ],
    tables: [
      table("itr", "ITR of Applicant & Co-applicant", 2, [text("name", "Name"), money("gti1", "GTI latest year"), money("gti2", "GTI year before")]),
      table("networth", "Networth Details", 4, [text("property", "Property & Type"), text("year", "Year of acquisition"), money("value", "Market value (₹)"), pick("free", "Free / Finance", ["Free", "Finance"])]),
    ],
  },
  {
    ...staff,
    id: "masterPendency",
    title: "Pending items, customers and suppliers",
    ask: { title: "Your main customers and suppliers", fields: [], tables: ["customers", "suppliers"], show: { path: "income.profile", in: ["Self-employed professional", "Self-employed business"] } },
    fields: [{ key: "pending", label: "Pending items, one on each line", type: "longtext", hint: "Leave blank to list the pending documents and missing details automatically" }],
    tables: [
      table("customers", "Top major direct customers", 8, [text("name", "Name"), text("product", "Products sold"), money("amount", "Sales during previous year"), { key: "share", label: "% of total sales", type: "percent" }, text("place", "Location"), text("since", "Dealing since")]),
      table("suppliers", "Top major suppliers", 2, [text("name", "Name"), text("product", "Raw material / goods purchased"), money("amount", "Purchases during previous year"), { key: "share", label: "% of total purchases", type: "percent" }, text("place", "Location"), text("since", "Dealing since")]),
    ],
  },
  {
    ...staff,
    id: "masterRepayment",
    title: "Repayment schedule: disbursal and first EMI",
    fields: [
      { key: "disbursal", label: "Disbursal Date", type: "date" },
      { key: "firstEmi", label: "First EMI date", type: "date" },
      { key: "fee", label: "Net Processing fees (₹)", type: "money" },
    ],
    tables: [],
  },
];
