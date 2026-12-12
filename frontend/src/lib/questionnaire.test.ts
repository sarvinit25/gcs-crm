import { describe, expect, it } from "vitest";
import { SEGMENTS } from "./questionnaire-def";
import { TABLES, questionShows, segmentApplies, segmentTitle, shownNo, subApplies, autoValue, yearsReadout, progress, type QData } from "./questionnaire";

const q = (no: string) => SEGMENTS.flatMap((s) => s.qs).find((x) => x.no === no)!;
const empty: QData = { v: {}, tables: {} };

describe("questionnaire", () => {
  it("has segments 1 to 11 and the product questions as 12, and no slash in any wording", () => {
    expect(SEGMENTS.map((s) => s.no)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    for (const s of SEGMENTS) for (const x of s.qs) expect(x.label).not.toMatch(/ \/ |\//);
  });
  it("shows the property segment only for property loans", () => {
    const seg3 = SEGMENTS.find((s) => s.no === 3)!;
    expect(segmentApplies(seg3, {})).toBe(true);
    expect(segmentApplies(seg3, { "2.1": "Home Loan (HL)" })).toBe(true);
    expect(segmentApplies(seg3, { "2.1": "Personal Loan (PL)" })).toBe(false);
  });
  it("shows only the chosen product's own questions", () => {
    const seg12 = SEGMENTS.find((s) => s.no === 12)!;
    expect(segmentApplies(seg12, {})).toBe(false);
    expect(segmentTitle(seg12, { "2.1": "Loan Against Property (LAP)" })).toBe("Loan against property: specific questions");
    expect(shownNo("12AB.3")).toBe("12.3");
    const options = SEGMENTS[1]!.qs.find((x) => x.no === "2.1")!.options!;
    for (const s of seg12.subs) expect(options.filter((o) => subApplies(s.id, { "2.1": o }))).toHaveLength(1);
    expect(questionShows(q("12P.2"), { "2.1": "Working Capital" })).toBe(true);
    expect(questionShows(q("12P.2"), { "2.1": "CC" })).toBe(false);
  });
  it("picks 3A, 3B or 3C by transaction type and 4A or 4B by profile", () => {
    expect(subApplies("3B", { "3.1": "Builder Purchase" })).toBe(true);
    expect(subApplies("3A", { "3.1": "Builder Purchase" })).toBe(false);
    expect(subApplies("4A", { "1.5": "Salaried" })).toBe(true);
    expect(subApplies("4B", { "1.5": "Salaried" })).toBe(false);
    expect(subApplies("4B", { "1.5": "Director" })).toBe(true);
    expect(subApplies("3C", { "3.1": "Self-Owned Property (LAP)" })).toBe(true);
  });
  it("shows follow-up questions only after the Yes", () => {
    expect(questionShows(q("5.2"), {})).toBe(false);
    expect(questionShows(q("5.2"), { "5.1": "Yes" })).toBe(true);
    expect(questionShows(q("10.3"), { "10.2": "No" })).toBe(false);
    expect(questionShows(q("10.3"), { "10.2": "Yes" })).toBe(true);
    expect(questionShows(q("3B.2"), { "3.1": "Builder Purchase", "3B.1": "Under Construction" })).toBe(true);
  });
  it("adds up rent, EMI and outstanding", () => {
    const data: QData = { v: {}, tables: { loans: { cols: [], rows: [{ emi: "52,000", out: "4200000" }, { emi: "10000", out: "100000" }] }, rent: { cols: [], rows: [{ rent: "35000" }] } } };
    expect(autoValue("9.2", data)).toBe("₹ 62,000");
    expect(autoValue("9.3", data)).toBe("₹ 43,00,000");
    expect(autoValue("8.2", data)).toBe("₹ 35,000");
  });
  it("reads decimal years as years and months", () => {
    expect(yearsReadout("12.5")).toBe("12 yr 6 mo");
    expect(yearsReadout("2")).toBe("2 yr 0 mo");
    expect(yearsReadout("")).toBe("");
  });
  it("counts answers per segment", () => {
    expect(progress(SEGMENTS[0]!, { v: { "1.1": "A", "1.2": "9" }, tables: {} }, {})).toEqual({ done: 2, total: 8 });
    expect(TABLES.map((t) => t.id)).toEqual(["itr", "co", "props", "rent", "loans"]);
  });
});

import { parseAmountShorthand as shorthand, num as numOf } from "./questionnaire";
describe("amount shorthand", () => {
  it("reads lakh, crore and thousand", () => {
    expect(shorthand("5L")).toBe(500000);
    expect(shorthand("2.5 lakh")).toBe(250000);
    expect(shorthand("1.2cr")).toBe(12000000);
    expect(shorthand("50k")).toBe(50000);
    expect(shorthand("₹ 7,50,000")).toBe(750000);
    expect(shorthand("abc")).toBeNull();
    expect(numOf("5L")).toBe(500000);
  });
});

import { loanTimes, rowsOf } from "./questionnaire";
describe("loan times", () => {
  const now = new Date(2026, 11, 3);
  it("works out months completed and remaining from start date and tenure in months", () => {
    expect(loanTimes("2023-02-05", "180", now)).toEqual({ ran: "45", left: "135" });
    expect(loanTimes("2024-09-03", "60", now)).toEqual({ ran: "27", left: "33" });
    expect(loanTimes("2024-09-20", "60", now)).toEqual({ ran: "26", left: "34" });
    expect(loanTimes("2020-01-01", "36", now).left).toBe("0");
    expect(loanTimes("", "60", now)).toEqual({ ran: "", left: "" });
  });
  it("turns tenure saved earlier into months", () => {
    const loans = TABLES.find((x) => x.id === "loans")!;
    const read = (orig: string) => rowsOf(loans, { v: {}, tables: { loans: { cols: [], rows: [{ orig }] } } })[0];
    expect(read("2.5")).toEqual({ months: "30" });
    expect(read("180")).toEqual({ months: "180" });
  });
});

describe("rent follow-ups", () => {
  it("shows rent boxes only when rented, and factory questions only when a factory is entered", () => {
    const base = { "1.5": "Proprietor" };
    expect(questionShows(q("4B.6a"), { ...base, "4B.6": "Owned" })).toBe(false);
    expect(questionShows(q("4B.6a"), { ...base, "4B.6": "Rented" })).toBe(true);
    expect(questionShows(q("3C.5a"), { "3C.5": "Rented", "3.1": "Self-Owned Property (LAP)" })).toBe(true);
    expect(questionShows(q("4B.8a"), base)).toBe(false);
    expect(questionShows(q("4B.8a"), { ...base, "4B.8": "Bhiwandi" })).toBe(true);
    expect(questionShows(q("4B.8b"), { ...base, "4B.8": "Bhiwandi", "4B.8a": "Rented" })).toBe(true);
    expect(questionShows(q("4B.8b"), { ...base, "4B.8": "Bhiwandi", "4B.8a": "Owned" })).toBe(false);
  });
});

import { cellApplies } from "./questionnaire";
describe("co-applicant columns", () => {
  it("hides salary boxes for business owners and turnover boxes for salaried", () => {
    expect(cellApplies("co", "gross", { profile: "Salaried" })).toBe(true);
    expect(cellApplies("co", "to", { profile: "Salaried" })).toBe(false);
    expect(cellApplies("co", "gross", { profile: "Proprietor" })).toBe(false);
    expect(cellApplies("co", "np", { profile: "Director" })).toBe(true);
    expect(cellApplies("co", "gross", {})).toBe(true);
    expect(cellApplies("itr", "to", { profile: "Salaried" })).toBe(true);
  });
});

import { cibilBand } from "./questionnaire";
describe("cibil band", () => {
  it("names the range for an exact score", () => {
    expect(cibilBand("742")).toMatch(/^700 to 749/);
    expect(cibilBand("812")).toMatch(/^750/);
    expect(cibilBand("640")).toMatch(/^Below 650/);
    expect(cibilBand("12")).toBe("");
    expect(cibilBand("1200")).toBe("");
  });
});
