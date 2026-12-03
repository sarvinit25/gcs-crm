// What the CAM cannot be written without, beyond the boxes every application already needs. One list drives the form's
// screen and its check on submit. A question the lead or the CAM has already answered is not asked again.

import { familyOfSlug, type CamData, type Family } from "../cam/cam-schema";
import { camFromFollowUp } from "../cam/cam-from-followup";
import { COURSE, PERSONAL, BUSINESS, PROPERTY, REQUIREMENT_INPUTS, type SheetInput } from "../customer-sheet/sheet-fields";

export type Essential = SheetInput & {
  bag: "applicant" | "property";
  /** The step of the application form it sits on. */
  step: 0 | 1 | 2;
  /** Asked only of people who are self-employed or run a business; everyone when absent. */
  who?: "business";
  hint?: string;
};

type Spec = { bag: Essential["bag"]; key: string; step: Essential["step"]; cam: [string, string]; label?: string; who?: "business"; hint?: string };

const SOURCES: SheetInput[] = [...PERSONAL, ...BUSINESS, ...PROPERTY, ...REQUIREMENT_INPUTS, ...COURSE];
const NOT_DECIDED = "If you have not chosen a property yet, write: Not decided";

const EVERYONE: Spec[] = [
  { bag: "applicant", key: "residenceType", step: 0, cam: ["applicant", "residenceType"], label: "The home you live in now is" },
  { bag: "applicant", key: "bank1Name", step: 1, cam: ["banking", "mainBank"], label: "Your main bank (name)" },
  { bag: "applicant", key: "businessActivity", step: 1, cam: ["income", "nature"], label: "What does your business or practice do?", who: "business" },
  { bag: "applicant", key: "yearsInBusiness", step: 1, cam: ["income", "vintageYears"], label: "Years in this business or profession", who: "business" },
  { bag: "property", key: "missedPayments", step: 2, cam: ["obligations", "overdue"] },
];

const PLACE: Spec[] = [
  { bag: "property", key: "propertyType", step: 2, cam: ["property", "type"], label: "Kind of property" },
  { bag: "property", key: "propertyAddress", step: 2, cam: ["property", "address"] },
  { bag: "property", key: "propertyCity", step: 2, cam: ["property", "city"] },
];

const BY_FAMILY: Record<Family, Spec[]> = {
  HOME: [
    { bag: "property", key: "propertyStatus", step: 2, cam: ["property", "status"] },
    ...PLACE.map((s) => (s.key === "propertyType" ? s : { ...s, hint: NOT_DECIDED })),
    { bag: "property", key: "agreementValue", step: 2, cam: ["property", "agreementValue"], label: "Agreement value or cost of the property (Rs)", hint: NOT_DECIDED },
  ],
  LAP: [...PLACE, { bag: "property", key: "marketValue", step: 2, cam: ["property", "marketValue"], label: "What the property is worth today, roughly (Rs)" }],
  EDUCATION: [
    { bag: "property", key: "studentName", step: 2, cam: ["education", "studentName"] },
    { bag: "property", key: "courseLevel", step: 2, cam: ["education", "level"] },
    { bag: "property", key: "courseName", step: 2, cam: ["education", "course"] },
    { bag: "property", key: "institute", step: 2, cam: ["education", "institute"] },
    { bag: "property", key: "studyCountry", step: 2, cam: ["education", "country"] },
    { bag: "property", key: "courseCost", step: 2, cam: ["education", "tuition"] },
  ],
  BUSINESS: [],
  OTHER: [],
};

const blank = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");

export function essentialsFor(slug: string | null | undefined, rows: { key?: string; value: string }[] = [], cam?: unknown): Essential[] {
  const told = camFromFollowUp(slug, rows);
  const saved = (cam ?? {}) as CamData;
  const known = ([section, key]: [string, string]) => !blank(saved[section]?.[key]) || !blank(told[section]?.[key]);
  return [...EVERYONE, ...BY_FAMILY[familyOfSlug(slug)]]
    .filter((s) => !known(s.cam))
    .map((s) => {
      const source = SOURCES.find((f) => f.key === s.key)!;
      return { key: s.key, bag: s.bag, step: s.step, label: s.label ?? source.label, ...(source.type && { type: source.type }), ...(source.options && { options: source.options }), ...(s.who && { who: s.who }), ...(s.hint && { hint: s.hint }) };
    });
}

/** The name a missing box goes by, so the form can take the customer back to the step it is on. */
export const essentialKey = (e: Pick<Essential, "step" | "bag" | "key">) => `need.${e.step}.${e.bag}.${e.key}`;
