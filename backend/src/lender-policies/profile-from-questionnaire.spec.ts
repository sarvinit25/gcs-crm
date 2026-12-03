import { fillProfileFromQuestionnaire } from "./profile-from-questionnaire";

describe("fillProfileFromQuestionnaire", () => {
  const today = new Date("2026-12-03T00:00:00Z");
  it("turns the call questionnaire into the match profile", () => {
    const p = fillProfileFromQuestionnaire({ city: "Thane" }, {
      v: { "1.5": "Director", "1.6": "41", "2.2": "7500000", "2.6": "20", "3.1": "Resale Property", "3A.1": "Flat", "3A.11": "9500000", "4B.2": "Pvt Ltd", "4B.9": "2015-06", "4B.3": "Trader", "5.1": "Yes", "9.1": "Yes", "10.1": "700–749" },
      tables: { itr: { cols: [], rows: [{ to: "12000000", np: "1200000" }] }, loans: { cols: [], rows: [{ emi: "52,000" }, { emi: "10000" }] }, rent: { cols: [], rows: [{ rent: "35000" }] } },
    }, today);
    expect(p).toMatchObject({ city: "Thane", employmentType: "SELF_EMPLOYED", age: 41, amount: 7500000, tenureMonths: 240, propertyType: "Residential", propertyValue: 9500000, constitution: "Pvt Ltd", businessVintageMonths: 138, industry: "Trading", gstRegistered: true, annualTurnover: 12000000, annualProfit: 1200000, rentalIncome: 35000, existingEmi: 62000, creditScore: 700 });
  });
  it("uses an exact CIBIL score as it is, and still reads the old bands", () => {
    expect(fillProfileFromQuestionnaire({}, { v: { "10.1": "742" }, tables: {} }, today)).toMatchObject({ creditScore: 742 });
    expect(fillProfileFromQuestionnaire({}, { v: { "10.1": "1200" }, tables: {} }, today)).not.toHaveProperty("creditScore");
    expect(fillProfileFromQuestionnaire({}, { v: { "10.1": "650–699" }, tables: {} }, today)).toMatchObject({ creditScore: 650 });
  });
  it("leaves the profile alone when nothing is filled", () => {
    expect(fillProfileFromQuestionnaire({ amount: 5 }, null, today)).toEqual({ amount: 5 });
  });
  it("says no running EMI when the customer has no loans", () => {
    expect(fillProfileFromQuestionnaire({}, { v: { "9.1": "No" }, tables: {} }, today).existingEmi).toBe(0);
  });
});
