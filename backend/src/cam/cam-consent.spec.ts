import { questionnaireFromAnswers, otherAnswers } from "../leads/questionnaire-from-answers";
import { answersFor, missingCore, sectionsFor } from "./cam-schema";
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
  });
  it("is no longer asked on the CAM, by staff or the customer", () => {
    expect(sectionsFor("HOME", true).map((x) => x.id)).not.toContain("consent");
    expect(sectionsFor("HOME").map((x) => x.id)).not.toContain("consent");
    expect(missingCore("OTHER", {}, true).some((m) => m.section === "Declaration and consent")).toBe(false);
  });
  it("asks the customer only part of a staff section, and sends back only those answers", () => {
    const secs = sectionsFor("BUSINESS", true);
    expect(secs.find((x) => x.id === "masterCase")!.fields.map((f) => f.key)).toEqual(["bankBranch", "collateralType", "caName", "caContact", "caAddress"]);
    expect(secs.map((x) => x.id)).not.toContain("masterPd");
    expect(answersFor(secs, { masterCase: { caName: "A", rmName: "staff only" }, masterPd: { basis: "x" } })).toEqual({ masterCase: { caName: "A" } });
  });
  it("stays out of the questionnaire", () => {
    expect(questionnaireFromAnswers([tick]).v).toEqual({});
    expect(otherAnswers([tick])).toEqual([]);
  });
});
