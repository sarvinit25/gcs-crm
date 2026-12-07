import { lineAmount, rupeesInWords, sameState, totals } from "./invoice-calc";

describe("invoice arithmetic", () => {
  it("works out a line from the loan amount and the payout rate", () => {
    expect(lineAmount({ description: "x", loanAmount: 687534, ratePercent: 0.9 })).toBe(6187.81);
    expect(lineAmount({ description: "x", amount: 500 })).toBe(500);
  });

  it("splits GST into CGST and SGST in one state, and takes TDS on the amount before GST", () => {
    const t = totals({ lines: [{ description: "a", amount: 10000 }], sameState: true, gstRate: 18, tdsRate: 2, reverseCharge: false });
    expect(t).toEqual({ subtotal: 10000, cgst: 900, sgst: 900, igst: 0, total: 11800, tds: 200, net: 11600 });
  });

  it("charges IGST across states, and no GST under reverse charge", () => {
    const across = totals({ lines: [{ description: "a", amount: 10000 }], sameState: false, gstRate: 18, tdsRate: 0, reverseCharge: false });
    expect(across).toMatchObject({ cgst: 0, sgst: 0, igst: 1800, total: 11800, net: 11800 });
    const reverse = totals({ lines: [{ description: "a", amount: 10000 }], sameState: true, gstRate: 18, tdsRate: 2, reverseCharge: true });
    expect(reverse).toMatchObject({ cgst: 0, sgst: 0, igst: 0, total: 10000, net: 9800 });
  });

  it("compares the first two digits of the state codes", () => {
    expect(sameState("27AAQFG9813K1ZQ", "27")).toBe(true);
    expect(sameState("27", "29")).toBe(false);
    expect(sameState("27", "")).toBe(true);
  });

  it("writes amounts in words the Indian way", () => {
    expect(rupeesInWords(6188)).toBe("Rupees Six Thousand One Hundred Eighty Eight Only");
    expect(rupeesInWords(1250000.5)).toBe("Rupees Twelve Lakh Fifty Thousand and Fifty Paise Only");
    expect(rupeesInWords(0)).toBe("Rupees Zero Only");
  });
});
