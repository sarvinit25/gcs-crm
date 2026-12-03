import { mergeSeed, otherAnswers, questionnaireFromAnswers } from "./questionnaire-from-answers";

describe("questionnaireFromAnswers", () => {
  it("fills the call questionnaire from what the customer answered on the form", () => {
    const q = questionnaireFromAnswers([
      { label: "Is your business registered under GST?", value: "Yes" },
      { label: "Annual turnover (last financial year)", value: "1.2 Cr" },
      { label: "Roughly what is your CIBIL score?", value: "700 to 749" },
      { label: "Location of the property", value: "Thane East" },
      { label: "Total EMIs you pay every month", value: "52000" },
    ], { employmentType: "SALARIED", monthlyIncome: "98000" });
    expect(q.v).toMatchObject({ "1.5": "Salaried", "4A.6": "98000", "5.1": "Yes", "10.1": "700–749", "3A.2": "Thane East", "3C.2": "Thane East", "9.1": "Yes" });
    expect(q.tables.itr?.rows[0]?.to).toBe("12000000");
    expect(q.tables.loans?.rows[0]?.emi).toBe("52000");
  });
  it("keeps staff answers over the customer's, and staff tables whole", () => {
    const m = mergeSeed(
      { v: { "5.1": "No" }, tables: { itr: { cols: [], rows: [{ to: "5" }] } } },
      { v: { "5.1": "Yes", "10.1": "750+" }, tables: { itr: { cols: [], rows: [{ to: "9" }] }, loans: { cols: [], rows: [{ emi: "1" }] } } },
    );
    expect(m.v).toEqual({ "5.1": "No", "10.1": "750+" });
    expect(m.tables.itr?.rows[0]?.to).toBe("5");
    expect(m.tables.loans?.rows[0]?.emi).toBe("1");
  });
  it("gives nothing when nothing was answered", () => {
    expect(questionnaireFromAnswers([])).toEqual({ v: {}, tables: {} });
  });
  it("lists the answers the questionnaire has no place for", () => {
    const rows = [{ label: "Is your business registered under GST?", value: "Yes" }, { label: "Do you have a CA?", value: "Yes, Mr Shah" }, { label: "Anything else?", value: "Not given" }];
    expect(otherAnswers(rows)).toEqual([{ label: "Do you have a CA?", value: "Yes, Mr Shah" }]);
  });
});
