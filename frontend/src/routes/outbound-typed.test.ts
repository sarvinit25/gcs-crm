import { describe, expect, it } from "vitest";
import { parseTyped } from "./outbound-calls";

describe("numbers typed into the outbound page", () => {
  it("takes just a number", () => {
    expect(parseTyped("9326073629")).toEqual([{ phone: "9326073629" }]);
  });
  it("takes a name, number, city, loan and amount split by commas", () => {
    expect(parseTyped("Bhumi, 9326073629, Pune, Car Loan, 800000")).toEqual([{ phone: "9326073629", name: "Bhumi", city: "Pune", product: "Car Loan", amount: 800000 }]);
  });
  it("finds the number wherever it is, and the amount whichever place it sits", () => {
    expect(parseTyped("Bhumi, Car Loan, 9326073629")).toEqual([{ phone: "9326073629", name: "Bhumi", product: "Car Loan" }]);
    expect(parseTyped("9326073629, Bhumi, 8,00,000")).toEqual([{ phone: "9326073629", name: "Bhumi", amount: 800000 }]);
  });
  it("reads a number with a space-separated name, and a +91 number", () => {
    expect(parseTyped("Bhumi 9326073629")[0]).toMatchObject({ phone: "9326073629", name: "Bhumi" });
    expect(parseTyped("+91 93260 73629")[0]).toMatchObject({ phone: "+91 93260 73629" });
  });
  it("gives one row per line, skips blank lines, and keeps a line with no number so the check can say why", () => {
    expect(parseTyped("9326073629\n\n8828001700\nnot a number")).toEqual([{ phone: "9326073629" }, { phone: "8828001700" }, { phone: "not a number" }]);
  });
});
