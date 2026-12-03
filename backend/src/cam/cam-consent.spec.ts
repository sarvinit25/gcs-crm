import { questionnaireFromAnswers, otherAnswers } from "../leads/questionnaire-from-answers";
import { missingCore, sectionsFor } from "./cam-schema";
import { customerData, prefillFromLead } from "./cam.service";

const tick = { key: "consent-given", label: "Consent given", value: "yes (wording consent-2026-11-v1, 2026-12-03T20:00:00.000Z)", stage: "home-enquiry" };
const lead = { id: "l1", leadNo: 1, name: "Asha", phone: "9820000000", answers: [tick], questionnaire: null, loanProduct: null } as unknown as Parameters<typeof prefillFromLead>[0];

describe("consent on the CAM", () => {
  it("shows staff what the enquiry form recorded", () => {
    expect(prefillFromLead(lead).consent).toEqual({ given: "Yes", date: "2026-12-04", how: "Website enquiry form" });
  });
  it("never arrives already answered on the customer's own form", () => {
    expect(customerData(prefillFromLead(lead), {}).consent).toBeUndefined();
    expect(customerData(prefillFromLead(lead), { consent: { given: "Yes", date: "2026-12-04", how: "In person" } }).consent).toBeUndefined();
    expect(customerData(prefillFromLead(lead), { consent: { given: "No" } }).consent).toEqual({ given: "No" });
    expect(missingCore("OTHER", customerData(prefillFromLead(lead), {}), true).some((m) => m.section === "Declaration and consent")).toBe(true);
  });
  it("keeps the date and how it was given away from the customer", () => {
    expect(sectionsFor("HOME", true).find((s) => s.id === "consent")!.fields.map((f) => f.key)).toEqual(["given"]);
    expect(sectionsFor("HOME").find((s) => s.id === "consent")!.fields.map((f) => f.key)).toEqual(["given", "date", "how"]);
  });
  it("fills section 13 of the questionnaire", () => {
    expect(questionnaireFromAnswers([tick]).v).toEqual({ "13.1": "Yes", "13.2": "2026-12-04", "13.3": "Website enquiry form" });
    expect(otherAnswers([tick])).toEqual([]);
  });
});
