import { families, matches, payoutLines, payoutRate, sameLender } from "./payout-match";

describe("partner DSA payout matching", () => {
  it("reads a single rate and leaves fee or slab based payouts to a person", () => {
    expect(payoutRate("1%")).toBe(1);
    expect(payoutRate("0.009")).toBe(0.9);
    expect(payoutRate("1.40% ( 0.11% Additional in Take over cases)")).toBe(1.4);
    expect(payoutRate("85% of PF")).toBeNull();
    expect(payoutRate("100 % OF PF COLLECTED")).toBeNull();
    expect(payoutRate("PF=PAYOUT")).toBeNull();
    expect(payoutRate("Upto 1 Cr- 0.90%")).toBeNull();
  });

  it("matches the same lender spelt differently, and not a sister company", () => {
    expect(sameLender("HDFC BANK LTD", "HDFC Bank")).toBe(true);
    expect(sameLender("L & T", "L&T Finance")).toBe(true);
    expect(sameLender("AU SMALL FINANCE BANK LIMITED", "AU Small Finance Bank")).toBe(true);
    expect(sameLender("ICICI HFC (PRIME LAP)", "ICICI Home Finance")).toBe(true);
    expect(sameLender("AXIS BANK LTD", "Axis Finance")).toBe(false);
    expect(sameLender("HDFC SALES (GROSS PAYOUT- CODE)", "HDFC Bank")).toBe(false);
    expect(sameLender("ICICI BANK LTD", "ICICI Home Finance")).toBe(false);
  });

  it("takes bank rows, keeps the section they sit under, and lets a typed rate win", () => {
    const lines = payoutLines({
      name: "HL",
      columns: ["SR NO", "Bank Name", "Product", "Bank Gross Payout", "Remark", "Rate to use %"],
      rows: [["CAT A", "", "", "", "", ""], ["1", "HDFC BANK LTD", "HL", "1%", "FLAT", ""], ["2", "YES BANK", "HL", "PF=PAYOUT", "", "0.8"]],
    });
    expect(lines.map((l) => [l.group, l.rate])).toEqual([["CAT A", 1], ["CAT A", 0.8]]);
    expect(matches(lines[0], "HDFC Bank", families("Home Loan"))).toBe(true);
    expect(matches(lines[0], "HDFC Bank", families("Loan Against Property"))).toBe(false);
  });
});
