import { CONSENT_LABEL, SECOND_FORM_CONSENT, consentFrom, isConsentRow } from "./consent";

const row = (label: string, value: string, stage?: string, updatedAt?: string) => ({ label, value, stage, updatedAt });
const TICK = "yes (wording consent-2026-11-v1, 2026-12-03T20:00:00.000Z)";

describe("consentFrom", () => {
  it("reads the tick on a website enquiry form, with the day in India", () => {
    expect(consentFrom([row("Consent given", TICK, "home-enquiry")])).toEqual({ given: "Yes", date: "2026-12-04", how: "Website enquiry form" });
    expect(consentFrom([row("Agreed to be contacted", TICK, "loan-advisor")])?.given).toBe("Yes");
  });
  it("takes the customer's latest word", () => {
    const rows = [row("Consent given", TICK), row(SECOND_FORM_CONSENT, "No", "form-2", "2026-12-05T06:00:00.000Z")];
    expect(consentFrom(rows)).toEqual({ given: "No", date: "2026-12-05", how: "Website second form" });
    expect(consentFrom([...rows, row(CONSENT_LABEL, "Yes", "application", "2026-12-06T06:00:00.000Z")])).toEqual({ given: "Yes", date: "2026-12-06", how: "Application form" });
  });
  it("never counts consent to be contacted", () => {
    expect(consentFrom([row("Consent to be contacted", "Given on WhatsApp by continuing the chat"), row("Agreed to answer more questions", "Yes"), row("Consent given", "yes")])).toBeNull();
    expect(isConsentRow(row("Consent to be contacted", "Yes"))).toBe(false);
  });
});
