import { ASKS_FOR_LIST, coverage, documentMessage, identifyDocument } from "./doc-identify";

describe("knowing what a file is", () => {
  it("reads it from the words, whatever the file is called", () => {
    expect(identifyDocument("INCOME TAX DEPARTMENT Permanent Account Number Card", "whatsapp-2026-11-28.jpg")).toBe("PAN card");
    expect(identifyDocument("Government of India AADHAAR", "IMG_1.jpg")).toBe("Aadhaar card");
    expect(identifyDocument("INDIAN INCOME TAX RETURN Assessment Year Permanent Account Number", "scan.pdf")).toBe("Income tax return");
    expect(identifyDocument("Statement of Account Opening Balance 10.00", "x.pdf")).toBe("Bank statement");
    expect(identifyDocument("Form GSTR-3B", "x.pdf")).toBe("GST return");
    expect(identifyDocument("Consumer IFSC: X CUSTOMER NO 1 Energy Charges 500", "scan.pdf")).toBe("Electricity bill");
    expect(identifyDocument("IFSC: DCBL0 CUSTOMER NAME: X STATEMENT PERIOD: 12-08-2025", "scan.pdf")).toBe("Bank statement");
    expect(identifyDocument("CUSTOMER NO.: 2I3 IFSC CODE: DBSS0", "scan.pdf")).toBe("Bank statement");
    expect(identifyDocument("UDYAM REGISTRATION CERTIFICATE", "x.pdf")).toBe("Udyam certificate");
  });
  it("falls back to the name, and says nothing when neither tells", () => {
    expect(identifyDocument("", "AFS 07 Dec 12 flat.pdf")).toBe("Property agreement");
    expect(identifyDocument("", "whatsapp-2026-11-28.jpg")).toBeNull();
  });
});

describe("what is still wanted", () => {
  const lines = ["PAN card", "Aadhaar card", "Last 1 year bank statement", "GST registration certificate", "Co-applicant: PAN and Aadhaar"];
  it("ticks the lines the files cover, but not a co-applicant's cards", () => {
    expect(coverage(lines, ["PAN card", "Bank statement"])).toEqual({ received: ["PAN card", "Last 1 year bank statement"], missing: ["Aadhaar card", "GST registration certificate", "Co-applicant: PAN and Aadhaar"] });
  });
  it("says what came, what could not be told, and what to send", () => {
    const text = documentMessage(lines, ["PAN card"], ["PAN card", null]);
    expect(text).toContain("Received: PAN card.");
    expect(text).toContain("1 file could not be identified");
    expect(text).toContain("• Aadhaar card");
    expect(text).not.toContain("• PAN card");
  });
  it("answers a question about which documents to send", () => {
    for (const t of ["which documents do you need?", "documents kya chahiye", "कौन से दस्तावेज़ चाहिए", "कोणती कागदपत्रे लागतात"]) expect(ASKS_FOR_LIST.test(t)).toBe(true);
    expect(ASKS_FOR_LIST.test("I need a home loan")).toBe(false);
  });
});
