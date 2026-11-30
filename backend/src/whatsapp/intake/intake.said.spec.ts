import { readChange, saidApplicant, SAME_AS_BEFORE } from "./intake.said";

describe("reading a change to the basics", () => {
  it("takes a new loan amount", () => {
    expect(readChange("make the amount 70 lakh", "Pune")).toEqual({ kind: "amount", value: 7_000_000 });
    expect(readChange("Please change my loan amount to 1 crore", "Pune")).toEqual({ kind: "amount", value: 10_000_000 });
    expect(readChange("increase the loan to ₹80,00,000", null)).toEqual({ kind: "amount", value: 8_000_000 });
  });
  it("leaves other figures alone", () => {
    for (const t of ["70 lakh", "my EMI is 25000", "change the tenure to 20 years", "can you change the amount to 70 lakh?"]) expect(readChange(t, "Pune")).toBeNull();
  });
  it("changes a city said outright, and asks first about one said in passing", () => {
    expect(readChange("my city is nashik", "Pune")).toEqual({ kind: "city", value: "Nashik", sure: true });
    expect(readChange("change the city to Navi Mumbai.", "Pune")).toEqual({ kind: "city", value: "Navi Mumbai", sure: true });
    expect(readChange("i am in Nashik", "Pune")).toEqual({ kind: "city", value: "Nashik", sure: false });
    expect(readChange("I live in Thane", "Pune")).toEqual({ kind: "city", value: "Thane", sure: false });
  });
  it("says nothing for the same city, a first city, or words that are not a place", () => {
    expect(readChange("i live in Pune", "Pune")).toBeNull();
    expect(readChange("i am in Nashik", null)).toBeNull();
    for (const t of ["i am in business", "i am in a hurry", "i am in private job", "i am salaried"]) expect(readChange(t, "Pune")).toBeNull();
  });
});

describe("other things said in passing", () => {
  it("hears what they are", () => {
    expect(saidApplicant("50 lakh, i live in Thane and i am salaried")).toBe("Salaried");
    expect(saidApplicant("I'm a proprietor")).toBe("Business Owner");
    expect(saidApplicant("my wife is salaried")).toBeNull();
    for (const t of ["i am a doctor", "I'm a CA", "my name is X, i am in Mumbai, i am an architect"]) expect(saidApplicant(t)).toBe("Professional");
    expect(saidApplicant("i am a car dealer")).toBeNull();
  });
  it("knows 'same as before'", () => {
    for (const t of ["same as before", "same", "wahi", "as I said"]) expect(SAME_AS_BEFORE.test(t)).toBe(true);
    expect(SAME_AS_BEFORE.test("same day disbursal possible")).toBe(false);
  });
});
