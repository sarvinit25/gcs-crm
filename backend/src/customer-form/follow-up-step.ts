// The website's second form, as the "More details" step of the application form: only what has not been answered already,
// whether on the website, on WhatsApp, by staff or on the earlier steps of this form.

import { slug as answerSlug } from "../leads/lead-answers";
import { answersByKey, checkAnswer, constitutionSeed, incomeTypeSeed, shownFields, withSeeds, type Answers } from "../whatsapp/intake/intake.engine";
import { INTAKE_GUIDE } from "../whatsapp/intake/intake-guide";
import type { FormData } from "./form-rules";

export const FOLLOW_UP_PREFIX = "fq:";
export const hasFollowUp = (slug: string | null | undefined): slug is string => Boolean(slug && INTAKE_GUIDE[slug]);

/** Consent is the declaration ticked on the last step, so it is not asked twice. */
const NEVER = new Set(["consent"]);

/** Second-form questions that the earlier steps of the application form have already answered. */
function fromForm(form: FormData): Answers {
  const sheet = form.sheet;
  const a = sheet?.applicant ?? {};
  const p = sheet?.property ?? {};
  const co = sheet?.coApplicants?.find((c) => c.name?.trim());
  const pairs: Record<string, unknown> = {
    location: form.city,
    age: form.dateOfBirth,
    employerName: form.employerName,
    netSalary: form.employmentType === "SALARIED" ? form.monthlyIncome : undefined,
    endUse: form.purpose,
    maritalStatus: a.maritalStatus,
    dependants: a.dependants,
    education: a.education,
    residenceType: a.residenceType,
    yearsAtResidence: a.yearsAtResidence,
    designation: a.designation,
    staffCount: a.employees,
    yearsInBusiness: a.yearsInBusiness,
    totalExperience: a.totalExperience,
    annualTurnover: a.annualTurnover,
    annualProfit: a.netProfit,
    propertyArea: p.propertyAddress,
    propertyAge: p.propertyAge,
    areaSqft: p.propertyArea || p.carpetArea,
    propertyValue: p.marketValue,
    agreementValue: p.agreementValue,
    builderName: p.builderName,
    coApplicantName: co?.name,
    coApplicantRelation: co?.relation,
    coApplicantMobile: co?.phone,
    primaryBank: a.bank1Name,
    businessType: a.businessActivity,
    level: p.courseLevel,
    courseName: p.courseName,
    institution: p.institute,
    country: p.studyCountry,
    totalCost: p.courseCost,
  };
  const out: Answers = {};
  for (const [k, v] of Object.entries(pairs)) if (v !== undefined && v !== null && String(v).trim()) out[k] = String(v);
  return out;
}

function known(slug: string, rows: { key: string; value: string }[], form: FormData): Answers {
  const loan = INTAKE_GUIDE[slug]!;
  const out: Answers = { ...fromForm(form), ...answersByKey(slug, rows) };
  const who = form.employmentType === "SALARIED" ? "Salaried" : form.employmentType === "SELF_EMPLOYED" || form.employmentType === "BUSINESS" ? "Business Owner" : (rows.find((r) => r.key === answerSlug("You are"))?.value ?? null);
  for (const seed of [incomeTypeSeed(loan, who), constitutionSeed(loan, who)]) if (seed && !out[seed.key]) out[seed.key] = seed.value;
  const co = form.sheet?.coApplicants?.some((c) => c.name?.trim());
  const yes = loan.fields.find((f) => f.key === "coApplicant")?.options?.find((o) => /^yes/i.test(o));
  if (co && yes && !out.coApplicant) out.coApplicant = yes;
  return withSeeds(loan, out);
}

const mine = (draft: Answers): Answers => Object.fromEntries(Object.entries(draft).filter(([k]) => k.startsWith(FOLLOW_UP_PREFIX)).map(([k, v]) => [k.slice(FOLLOW_UP_PREFIX.length), v]));

function open(slug: string, rows: { key: string; value: string }[], form: FormData, draft: Answers) {
  const before = known(slug, rows, form);
  return shownFields(slug, { ...before, ...mine(draft) }).filter((f) => !before[f.key] && !NEVER.has(f.key));
}

const KIND: Record<string, string> = { amount: "money", percent: "percent", choice: "choice", multi: "multi" };

/** In the shape the form's "More details" step already draws. */
export function followUpShape(slug: string, rows: { key: string; value: string }[], form: FormData, draft: Answers) {
  const fields = open(slug, rows, form, draft).map((f) => ({
    id: `${FOLLOW_UP_PREFIX}${f.key}`, num: "", section: f.section ?? INTAKE_GUIDE[slug]!.title, label: f.label, ask: f.label,
    kind: KIND[f.kind] ?? "text", options: f.options ?? null, hint: f.help ?? null, optional: true, min: null, max: null,
  }));
  return { fields, answers: Object.fromEntries(Object.entries(draft).filter(([k]) => k.startsWith(FOLLOW_UP_PREFIX))) };
}

/** Reads one typed answer by the same rules as on WhatsApp and the staff side; null when the question is not on the form. */
export function readFollowUp(slug: string, id: string, raw: string) {
  const field = INTAKE_GUIDE[slug]!.fields.find((f) => `${FOLLOW_UP_PREFIX}${f.key}` === id);
  return field ? checkAnswer(field, raw) : null;
}

/** The answers as rows for the lead, under the question's own wording like every other channel. */
export function followUpRows(slug: string, draft: Answers) {
  return INTAKE_GUIDE[slug]!.fields.flatMap((f) => {
    const value = draft[`${FOLLOW_UP_PREFIX}${f.key}`];
    return value ? [{ stage: "application", key: answerSlug(f.label), label: f.label.slice(0, 80), value: value.slice(0, 500) }] : [];
  });
}
