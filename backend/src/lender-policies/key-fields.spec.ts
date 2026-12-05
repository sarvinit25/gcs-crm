import { applicantTypeOf, cleanApplicantTerms, keyFieldsFromText, mergeApplicantTerms, propertyTypesFromText } from "./key-fields";

describe("applicant types", () => {
  it("keeps SEP, SENP and salaried apart", () => {
    expect(["SENP", "Self-employed Non-Professional", "Self employed professional", "Salaried"].map(applicantTypeOf)).toEqual(["SENP", "SENP", "SEP", "Salaried"]);
    expect(cleanApplicantTerms([{ applicantType: "SENP", minRate: 10 }, { applicantType: "Salaried", foirPct: 60, minRate: 9 }, { applicantType: "SENP", foirPct: 80, minRate: 9.5 }])).toEqual([
      { applicantType: "Salaried", foirPct: 60, minRate: 9, maxRate: null },
      { applicantType: "SENP", foirPct: 80, minRate: 9.5, maxRate: null },
    ]);
  });
  it("only fills blanks when merging", () => {
    const held = cleanApplicantTerms([{ applicantType: "Salaried", foirPct: 55 }]);
    expect(mergeApplicantTerms(held, cleanApplicantTerms([{ applicantType: "Salaried", foirPct: 70, minRate: 9 }])).rows).toEqual([{ applicantType: "Salaried", foirPct: 55, minRate: 9, maxRate: null }]);
  });
});

describe("propertyTypesFromText", () => {
  it("reads a labelled list and shares of value", () => {
    expect(propertyTypesFromText("Property: Residential, Commercial, Industrial, Plots")).toEqual(["Residential", "Commercial", "Industrial", "Plot / land"]);
    expect(propertyTypesFromText("*LTV*\nResidential- 75%\nCommercial- 65%\nIndustrial- 55%")).toEqual(["Residential", "Commercial", "Industrial"]);
    expect(propertyTypesFromText("Residential 75%, Commercial 65%")).toEqual(["Residential", "Commercial"]);
    expect(propertyTypesFromText("Eligible properties: Residential and Commercial")).toEqual(["Residential", "Commercial"]);
  });
  it("never leaves out a kind the page mentions, or says land only", () => {
    expect(propertyTypesFromText("Property: Plots\nResidential self occupied and commercial also done")).toEqual(["Residential", "Commercial", "Plot / land"]);
    expect(propertyTypesFromText("Property types accepted: Plots")).toEqual([]);
  });
  it("says nothing from a passing mention or a refusal", () => {
    expect(propertyTypesFromText("Commercial purchase up to 70%\nLoans to Non-Residential Indians")).toEqual([]);
    expect(propertyTypesFromText("Property types not accepted: Industrial, Hotel")).toEqual([]);
  });
});

describe("keyFieldsFromText", () => {
  it("copies the lines that speak of a field", () => {
    const k = keyFieldsFromText("Banking Program: ABB of last 12 months | No DPD in last 12 months; RTR with 12 MOB");
    expect(k).toMatchObject({ programType: "Banking, RTR", abbPeriod: "Banking Program: ABB of last 12 months", dpd12: "No DPD in last 12 months", rtrMob: "RTR with 12 MOB" });
  });
});
