import { prefillFromQuestionnaire } from "./cam-from-questionnaire";

describe("prefillFromQuestionnaire", () => {
  it("lays the call questionnaire out as CAM answers", () => {
    const cam = prefillFromQuestionnaire({
      v: { "2.2": "7500000", "4B.1": "Shree Traders", "4B.2": "Proprietorship", "5.1": "Yes", "9.1": "Yes", "3A.1": "Flat", "3A.11": "9500000", "6.1": "Yes", "10.2": "Yes", "10.3": "EMI Delay, Overdue", "10.4": "two EMIs late" },
      tables: { loans: { cols: [], rows: [{ bank: "HDFC Bank", type: "LAP", out: "4200000", emi: "52000" }] }, co: { cols: [], rows: [{ net: "72000" }] }, itr: { cols: [], rows: [{ year: "2025-26", to: "12000000", np: "1200000" }] } },
    });
    expect(cam.loanRequest).toMatchObject({ amount: 7500000, coApplicant: "Yes", coApplicantIncome: 72000 });
    expect(cam.income).toMatchObject({ businessName: "Shree Traders", constitution: "Proprietorship", gstRegistered: "Yes", financials: [{ year: "2025-26", turnover: 12000000, netProfit: 1200000 }] });
    expect(cam.obligations).toMatchObject({ loans: [{ lender: "HDFC Bank", type: "Loan against property", outstanding: 4200000, emi: 52000, status: "Live" }], overdue: "Yes", overdueDetails: "EMI Delay, Overdue: two EMIs late" });
    expect(cam.property).toMatchObject({ type: "Residential flat", marketValue: 9500000 });
  });
  it("gives nothing for an empty questionnaire", () => {
    expect(prefillFromQuestionnaire(null)).toEqual({});
  });

  it("counts only the co-applicants who are earning members", () => {
    const cam = prefillFromQuestionnaire({
      v: { "6.1": "Yes" },
      tables: { co: { cols: [], rows: [{ name: "Wife", earn: "Yes", net: "40000" }, { name: "Father", earn: "No", net: "99999" }, { name: "Brother", net: "10000" }] } },
    }) as { loanRequest?: { coApplicantIncome?: number } };
    expect(cam.loanRequest?.coApplicantIncome).toBe(50000);
  });
});
