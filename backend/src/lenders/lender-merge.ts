import { MAX_NOTES, cleanConditions, cleanPrograms, mergeConditions, mergePrograms, type Conflict } from "../lender-policies/policy-extras";

// What happens to one loan type's policy when a duplicate lender is merged into another. Nothing the kept lender holds is
// replaced unless a person ticked it; blanks are filled; programs and notes are added.

type Row = Record<string, unknown> & { programs?: unknown; conditions?: unknown; notes?: string | null; employmentTypes: string[]; cities: string[]; allIndia: boolean; specialScheme?: string | null };

const SINGLE: [string, string][] = [
  ["minAmount", "Smallest loan"], ["maxAmount", "Largest loan"], ["minRate", "Rate from (%)"], ["maxRate", "Rate up to (%)"],
  ["minTenureMonths", "Shortest tenure (months)"], ["maxTenureMonths", "Longest tenure (months)"], ["rateType", "Rate type"], ["processingFee", "Processing fee"], ["loginFee", "Login fee"],
  ["commissionPercent", "Our commission (%)"], ["minAge", "Minimum age"], ["maxAgeAtApplication", "Maximum age at application"], ["maxAgeAtMaturity", "Maximum age at maturity"],
  ["minMonthlyIncome", "Minimum monthly income"], ["minBusinessVintageMonths", "Business vintage (months)"], ["minAnnualTurnover", "Minimum turnover"],
  ["minAnnualProfit", "Minimum profit"], ["minCreditScore", "Lowest credit score"], ["foirBands", "FOIR"], ["ltvBands", "LTV"],
];

const empty = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length);
/** Money and rates come from the database as decimals: compared and written as plain numbers. */
const plain = (v: unknown): unknown => (v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date) ? Number(String(v)) : v);
const shown = (v: unknown) => (Array.isArray(v) ? v.map((b) => { const x = b as { upTo?: number | null; value?: number }; return x.upTo ? `${x.value}% up to ${x.upTo}` : `${x.value}%`; }).join(", ") : String(v));

export type PolicyMergePlan = { fields: Record<string, unknown>; changes: string[]; conflicts: Conflict[] };

/** `replace` holds the keys a person chose to take from the lender being merged ("field:<name>" or a program's key). */
export function planPolicyMerge(keep: Row, from: Row, replace: ReadonlySet<string>, fromName: string, today: string): PolicyMergePlan {
  const fields: Record<string, unknown> = {};
  const changes: string[] = [];
  const conflicts: Conflict[] = [];
  for (const [k, label] of SINGLE) {
    const mine = plain(keep[k]);
    const theirs = plain(from[k]);
    if (empty(theirs)) continue;
    if (empty(mine)) { fields[k] = theirs; changes.push(`${label} filled: ${shown(theirs)}`); continue; }
    if (shown(mine).toLowerCase() === shown(theirs).toLowerCase()) continue;
    const key = `field:${k}`;
    if (replace.has(key)) { fields[k] = theirs; changes.push(`${label} now ${shown(theirs)}`); }
    else conflicts.push({ key, program: "Whole loan", field: k, label, held: shown(mine), flyer: shown(theirs) });
  }
  // An empty list means "anyone" or "not restricted": adding to it would narrow the lender, so only filled lists grow.
  for (const [k, label] of [["employmentTypes", "Who can apply"], ["cities", "Cities"]] as const) {
    if (!keep[k].length) continue;
    const all = [...new Set([...keep[k], ...from[k]])];
    if (all.length > keep[k].length) { fields[k] = all; changes.push(`${label} added: ${all.slice(keep[k].length).join(", ")}`); }
  }
  if (from.allIndia && !keep.allIndia) { fields.allIndia = true; changes.push("Available all India"); }
  const progs = mergePrograms(cleanPrograms(keep.programs), cleanPrograms(from.programs), replace);
  conflicts.push(...progs.conflicts);
  if (progs.added.length || progs.filled.length || progs.updated.length) {
    fields.programs = progs.programs;
    if (progs.added.length) changes.push(`Programs added: ${progs.added.join(", ")}`);
    if (progs.filled.length) changes.push(`Programs completed: ${progs.filled.join(", ")}`);
    if (progs.updated.length) changes.push(`Programs updated: ${progs.updated.join(", ")}`);
  }
  const conds = mergeConditions(cleanConditions(keep.conditions), cleanConditions(from.conditions));
  if (conds.filled.length) { fields.conditions = conds.conditions; changes.push(`Conditions added: ${conds.filled.join(", ")}`); }
  if (from.notes && !(keep.notes ?? "").includes(from.notes)) {
    const next = [keep.notes, `Moved from ${fromName} on ${today}:\n${from.notes}`].filter(Boolean).join("\n");
    if (next.length <= MAX_NOTES) { fields.notes = next; changes.push("Notes added"); }
    else changes.push(`NOT ADDED: the notes, because they are full. They stay on ${fromName}`);
  }
  return { fields, changes, conflicts };
}
