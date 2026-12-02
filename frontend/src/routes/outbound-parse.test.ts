import { describe, expect, it } from "vitest";
import { parseTyped } from "./outbound-calls";

describe("parseTyped", () => {
  it("takes a loan typed after the name as the loan, not the city", () => {
    expect(parseTyped("9326073629,Bhumi,car loan")).toEqual([{ phone: "9326073629", name: "Bhumi", product: "car loan" }]);
  });
  it("still reads name, city, loan in order", () => {
    expect(parseTyped("Bhumi, 9326073629, Pune, Car Loan, 800000")).toEqual([{ phone: "9326073629", name: "Bhumi", city: "Pune", product: "Car Loan", amount: 800000 }]);
  });
  it("accepts a bare number", () => {
    expect(parseTyped("8828001700")).toEqual([{ phone: "8828001700" }]);
  });
});
