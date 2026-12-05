import { ltvEntries, usageLtv } from "./match-facts";
import { fillProfileFromCam } from "./profile-from-lead";

const rule = "80% for Self Occupied Residential Property; 70% for Self Occupied Commercial; 65% for Rented Residential / Mixed Usage; 60% for Go Down / Vacant Residential; 50% for Vacant Plot / Vacant Commercial; 60% for Schools";

describe("LTV by kind and use of property", () => {
  const p = { keyFields: { ltvRule: rule }, programs: [] };
  it("picks the line for this customer", () => {
    expect(usageLtv(p, { propertyType: "Residential", propertyUsage: "Self-occupied" })!.pct).toBe(80);
    expect(usageLtv(p, { propertyType: "Residential", propertyUsage: "Vacant" })!.pct).toBe(60);
    expect(usageLtv(p, { propertyType: "Commercial", propertyUsage: "Vacant" })!.pct).toBe(50);
  });
  it("says nothing without the use, for a range, or for a case not listed", () => {
    expect(usageLtv(p, { propertyType: "Residential" })).toBeNull();
    expect(usageLtv(p, { propertyType: "Industrial", propertyUsage: "Rented" })).toBeNull();
    expect(ltvEntries({ keyFields: { ltvRule: "60% – 80% for Residential" }, programs: [] })).toEqual([]);
  });
});

describe("profile from the CAM", () => {
  it("brings the details the new rules need", () => {
    const out = fillProfileFromCam({}, {
      income: { profile: "Self-employed professional", industry: "Services" },
      property: { type: "Residential flat", usage: "Rented out" },
      banking: { months: [{ avgBalance: 100000 }, { avgBalance: 200000 }] },
      obligations: { overdue: "No", loans: [{ status: "Live", paid: 14, emi: 5000 }] },
    });
    expect(out).toMatchObject({ employmentType: "SELF_EMPLOYED", applicantCategory: "SEP", industry: "Service", propertyType: "Residential", propertyUsage: "Rented", abb: 150000, dpd12: "No", rtrMonths: 14 });
  });
});
