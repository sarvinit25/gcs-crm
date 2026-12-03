import { followUpRows, followUpShape, readFollowUp } from "./follow-up-step";

const slug = "loan-against-property";
const ids = (r: ReturnType<typeof followUpShape>) => r.fields.map((f) => f.id);

describe("second form inside the application form", () => {
  it("asks what is open and leaves out what the lead or the form already holds", () => {
    const all = ids(followUpShape(slug, [], {}, {}));
    expect(all).toContain("fq:maritalStatus");
    expect(all).toContain("fq:propertyValue");
    expect(all).not.toContain("fq:consent");
    const some = ids(followUpShape(slug, [{ key: "marital-status", value: "Married" }], { sheet: { applicant: {}, property: { marketValue: "9000000" }, loans: [], coApplicants: [], parties: [] } }, {}));
    expect(some).not.toContain("fq:maritalStatus");
    expect(some).not.toContain("fq:propertyValue");
  });
  it("keeps an answered question on the form and opens what depends on it", () => {
    const r = followUpShape(slug, [], {}, { "fq:hasLoans": "Yes" });
    expect(ids(r)).toEqual(expect.arrayContaining(["fq:hasLoans", "fq:loan1Bank"]));
  });
  it("checks the answer and files it under the question's wording", () => {
    expect(readFollowUp(slug, "fq:propertyValue", "90 lakh")).toEqual({ ok: true, value: "₹90,00,000" });
    expect(readFollowUp(slug, "fq:nope", "x")).toBeNull();
    expect(followUpRows(slug, { "fq:maritalStatus": "Married", "lp-age": "30" })).toEqual([{ stage: "application", key: "marital-status", label: "Marital status", value: "Married" }]);
  });
});
