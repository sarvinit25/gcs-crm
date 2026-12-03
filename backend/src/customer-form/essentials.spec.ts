import { camFromSheet } from "../cam/cam-from-sheet";
import { missingCore, type CamData } from "../cam/cam-schema";
import { cleanFormSheet } from "../customer-sheet/sheet-fields";
import { slug } from "../leads/lead-answers";
import { INTAKE_GUIDE } from "../whatsapp/intake/intake-guide";
import { essentialKey, essentialsFor } from "./essentials";
import { formProblems } from "./form-rules";

const keys = (s: string, rows: { key: string; value: string }[] = [], cam?: unknown) => essentialsFor(s, rows, cam).map((e) => e.key);

/** What a person would type into each box. */
const TYPED: Record<string, string> = {
  residenceType: "Rented", bank1Name: "HDFC Bank", businessActivity: "Cloth trading", yearsInBusiness: "6", missedPayments: "No",
  propertyStatus: "Resale", propertyType: "Residential", propertyAddress: "Sunrise Towers, Thane", propertyCity: "Thane", agreementValue: "90,00,000", marketValue: "1.2 crore",
  studentName: "Riya Shah", courseLevel: "Postgraduate", courseName: "MS Data Science", institute: "TU Delft", studyCountry: "Netherlands", courseCost: "45,00,000",
};
const typed = (s: string) => {
  const sheet: Record<"applicant" | "property", Record<string, string>> = { applicant: {}, property: {} };
  for (const e of essentialsFor(s)) sheet[e.bag][e.key] = TYPED[e.key]!;
  return sheet;
};

describe("essentialsFor", () => {
  it("asks what each kind of loan needs for its CAM", () => {
    expect(keys("personal-loan")).toEqual(["residenceType", "bank1Name", "businessActivity", "yearsInBusiness", "missedPayments"]);
    expect(keys("home-loan")).toEqual(expect.arrayContaining(["propertyStatus", "propertyType", "propertyAddress", "propertyCity", "agreementValue"]));
    expect(keys("loan-against-property")).toEqual(expect.arrayContaining(["propertyType", "propertyAddress", "propertyCity", "marketValue"]));
    expect(keys("loan-against-property")).not.toContain("propertyStatus");
    expect(keys("education-loan")).toEqual(expect.arrayContaining(["studentName", "courseLevel", "courseName", "institute", "studyCountry", "courseCost"]));
  });

  it("keeps every box when the form is saved", () => {
    for (const s of ["home-loan", "loan-against-property", "education-loan"]) expect(cleanFormSheet(typed(s))).toMatchObject(typed(s));
  });

  it("does not ask again what the second form or the CAM already holds", () => {
    const field = INTAKE_GUIDE["loan-against-property"]!.fields.find((f) => f.key === "residenceType")!;
    expect(keys("loan-against-property", [{ key: slug(field.label), value: "Rented" }])).not.toContain("residenceType");
    expect(keys("loan-against-property", [], { banking: { mainBank: "Axis" } })).not.toContain("bank1Name");
  });

  it("holds the form back until they are filled, the business ones only for a business", () => {
    const essentials = essentialsFor("home-loan");
    const problems = (employmentType: "SALARIED" | "BUSINESS", sheet?: ReturnType<typeof typed>) =>
      Object.keys(formProblems({ employmentType, sheet: sheet && { ...sheet, loans: [], coApplicants: [], parties: [] } }, { referencesRequired: 0, today: "2026-12-04", essentials })).filter((k) => k.startsWith("need."));
    const business = essentials.filter((e) => e.who === "business").map(essentialKey);
    expect(business).toHaveLength(2);
    expect(problems("BUSINESS")).toEqual(essentials.map(essentialKey));
    expect(problems("SALARIED")).toEqual(essentials.map(essentialKey).filter((k) => !business.includes(k)));
    expect(problems("BUSINESS", typed("home-loan"))).toEqual([]);
  });
});

describe("what is typed reaches the CAM", () => {
  const cam = (s: string): CamData => camFromSheet(typed(s).applicant, typed(s).property, s, new Date("2026-12-04"));

  it("fills the home-loan boxes", () => {
    expect(cam("home-loan")).toMatchObject({
      applicant: { residenceType: "Rented" },
      income: { nature: "Cloth trading", vintageYears: 6 },
      banking: { mainBank: "HDFC Bank" },
      obligations: { overdue: "No" },
      property: { status: "Resale", type: "Residential flat", address: "Sunrise Towers, Thane", city: "Thane", agreementValue: 9000000 },
    });
  });

  it("knows a loan against property is on a property already owned", () => {
    expect(cam("loan-against-property").property).toMatchObject({ status: "Already owned (for LAP)", marketValue: 12000000 });
  });

  it("fills the course", () => {
    expect(cam("education-loan").education).toEqual({ studentName: "Riya Shah", level: "Post-graduate", course: "MS Data Science", institute: "TU Delft", country: "Netherlands", tuition: 4500000 });
  });

  it("leaves nothing of the property or course missing that the form asked", () => {
    const missing = (family: "HOME" | "EDUCATION", s: string) => missingCore(family, cam(s)).filter((m) => /^(Property|Course)/.test(m.section)).map((m) => m.label);
    expect(missing("HOME", "home-loan")).toEqual([]);
    expect(missing("EDUCATION", "education-loan")).toEqual([]);
  });

  it("takes 'Not decided' as no answer", () => {
    expect(camFromSheet({}, { propertyAddress: "Not decided", agreementValue: "not decided" })).toEqual({});
  });
});
