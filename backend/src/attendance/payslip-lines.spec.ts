import { resolveLines } from "./payroll.service";

describe("extra payslip lines", () => {
  it("takes a percentage on the monthly salary and keeps a fixed amount as typed", () => {
    const out = resolveLines([{ label: "PF", kind: "DEDUCTION", mode: "PERCENT", value: 12 }, { label: "Allowance", kind: "EARNING", mode: "AMOUNT", value: 1500 }, { label: "", kind: "x" }], 20000);
    expect(out.map((l) => [l.label, l.kind, l.amount])).toEqual([["PF", "DEDUCTION", 2400], ["Allowance", "EARNING", 1500]]);
  });
  it("ignores anything that is not a list", () => {
    expect(resolveLines(null, 100)).toEqual([]);
  });
});
