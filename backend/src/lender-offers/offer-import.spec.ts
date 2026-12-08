import { cleanCards, cleanLeads } from "./offer-import";

describe("offer-import cleaners", () => {
  it("keeps anyone with a name or a phone, so halves can be merged on screen", () => {
    const out = cleanLeads({ leads: [{ name: "Ravi Shah", phone: "98200 12345", amount: 500000 }, { name: "No Phone" }, { phone: "9820012345" }] });
    expect(out).toHaveLength(3);
    expect(out[0]).toMatchObject({ name: "Ravi Shah", amount: 500000 });
  });
  it("reads cards, lower-cases email, skips nameless cards", () => {
    const out = cleanCards({ cards: [{ name: "Anita Rao", company: "HDFC Bank", email: "Anita@HDFC.com", phone: "9820012345 / 9820054321" }, { company: "X" }] });
    expect(out).toHaveLength(1);
    expect(out[0]!.email).toBe("anita@hdfc.com");
    expect(out[0]!.phone).toBeTruthy();
  });
  it("returns nothing for junk", () => {
    expect(cleanLeads(null)).toEqual([]);
    expect(cleanCards({ cards: "x" })).toEqual([]);
  });
});
