import { sanitiseQuestionnaire } from "./questionnaire-data";

describe("sanitiseQuestionnaire", () => {
  it("keeps answers and tables, trims and drops blanks", () => {
    const r = sanitiseQuestionnaire({ v: { "1.1": " Rahul ", "1.2": "", "2.2": 7500000 }, tables: { loans: { cols: [{ key: "x", label: "Pending EMI" }], rows: [{ bank: "HDFC", emi: "", x: "5" }] } } });
    expect(r.v).toEqual({ "1.1": "Rahul", "2.2": "7500000" });
    expect(r.tables.loans).toEqual({ cols: [{ key: "x", label: "Pending EMI" }], rows: [{ bank: "HDFC", x: "5" }] });
  });
  it("survives rubbish", () => {
    expect(sanitiseQuestionnaire(null)).toEqual({ v: {}, tables: {} });
    expect(sanitiseQuestionnaire("x")).toEqual({ v: {}, tables: {} });
    expect(sanitiseQuestionnaire({ v: [1], tables: { a: 5 } }).tables.a).toEqual({ cols: [], rows: [] });
  });
  it("limits the rows", () => {
    const rows = Array.from({ length: 100 }, () => ({ a: "1" }));
    expect(sanitiseQuestionnaire({ tables: { t: { cols: [], rows } } }).tables.t!.rows).toHaveLength(40);
  });
});
