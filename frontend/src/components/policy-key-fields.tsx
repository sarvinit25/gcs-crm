// The policy master sheet's fields (same list as the server's lender-policies/key-fields.ts) and the FOIR and rate by applicant type.
import clsx from "clsx";

type KeyField = { key: string; label: string; priority: boolean };
const f = (key: string, label: string, priority = false): KeyField => ({ key, label, priority });

export const KEY_FIELDS: KeyField[] = [
  f("programType", "Program", true), f("eligibleMonthlyIncome", "Eligible Monthly Income", true), f("foirRule", "FOIR", true),
  f("abb", "ABB", true), f("abbPeriod", "ABB Period", true), f("industry", "Industry", true), f("margin", "Margin", true),
  f("ltvRule", "Indicative LTV", true), f("dpd12", "DPD in last 12 months", true), f("rtrMob", "RTR MOB (Months)", true),
  f("emiMultiplier", "Existing EMI Multiplier", true),
  f("loanPurpose", "Loan Purpose"), f("employmentVintage", "Employment Vintage"), f("rentalIncome", "Rental Income"),
  f("additionalIncome", "Additional Income"), f("existingEmi", "Existing Monthly EMI"), f("proposedEmi", "Proposed EMI"),
  f("bankAccounts", "Bank Accounts"), f("gstTurnover", "Annual GST Turnover"), f("propertyOccupancy", "Property Occupancy"),
  f("marketValue", "Property Market Value"), f("agreementValue", "Agreement Value"), f("legalStatus", "Legal Status"),
  f("technicalStatus", "Technical Status"), f("policyDeviation", "Policy Deviation"), f("deviationApproval", "Deviation Approval"),
  f("policyStatus", "Policy Confirmation Status"), f("loginMode", "Login Mode"),
];
export type KeyValues = Record<string, string>;
export const APPLICANT_TYPES = ["Salaried", "SEP", "SENP", "Self-employed"] as const;
export type ApplicantTerm = { applicantType: string; foirPct: number | null; minRate: number | null; maxRate: number | null };

const COLUMNS = [["foirPct", "FOIR (%)"], ["minRate", "Rate from (%)"], ["maxRate", "Rate up to (%)"]] as const;
const BOX = "field mt-1 font-normal";

/** One line per applicant type. Salaried, SEP and SENP are always there; "Self-employed" only when a page did not split it. */
export function ApplicantTermsEditor({ value, onChange }: { value: ApplicantTerm[]; onChange: (v: ApplicantTerm[]) => void }) {
  const types = APPLICANT_TYPES.filter((t) => t !== "Self-employed" || value.some((r) => r.applicantType === t));
  const set = (type: string, key: "foirPct" | "minRate" | "maxRate", raw: string) => {
    const have = value.find((r) => r.applicantType === type) ?? { applicantType: type, foirPct: null, minRate: null, maxRate: null };
    const next = { ...have, [key]: raw === "" || !Number.isFinite(Number(raw)) ? null : Number(raw) };
    const rest = value.filter((r) => r.applicantType !== type);
    onChange(next.foirPct === null && next.minRate === null && next.maxRate === null ? rest : [...rest, next]);
  };
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="text-left text-muted"><th className="py-1 pr-2 font-semibold">Applicant Type</th>{COLUMNS.map(([, l]) => <th key={l} className="py-1 pr-2 font-semibold">{l}</th>)}</tr>
        </thead>
        <tbody>
          {types.map((type) => (
            <tr key={type}>
              <td className="py-1 pr-2 font-semibold text-navy">{type}</td>
              {COLUMNS.map(([key, label]) => (
                <td key={key} className="py-1 pr-2">
                  <input className={BOX} type="number" step="0.01" min={0} max={100} aria-label={`${type}: ${label}`} value={value.find((r) => r.applicantType === type)?.[key] ?? ""} onChange={(e) => set(type, key, e.target.value)} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The sheet's fields as boxes: the priority ones, or the rest. */
export function KeyFieldsEditor({ value, priority, onChange, className }: { value: KeyValues; priority: boolean; onChange: (v: KeyValues) => void; className?: string }) {
  return (
    <div className={clsx("grid gap-3 sm:grid-cols-2", className)}>
      {KEY_FIELDS.filter((k) => k.priority === priority).map((k) => (
        <label key={k.key} className="block">
          <span className="text-[13px] font-semibold text-navy">{k.label}</span>
          <input
            className={clsx(BOX, priority && "border-amber-300 bg-amber-50")}
            maxLength={700}
            value={value[k.key] ?? ""}
            onChange={(e) => {
              const next = { ...value, [k.key]: e.target.value };
              if (!e.target.value) delete next[k.key];
              onChange(next);
            }}
          />
        </label>
      ))}
    </div>
  );
}

export const applicantLine = (r: ApplicantTerm) =>
  [r.foirPct !== null ? `FOIR ${r.foirPct}%` : null, r.minRate !== null || r.maxRate !== null ? `rate ${r.minRate ?? r.maxRate}%${r.maxRate !== null && r.minRate !== null && r.maxRate !== r.minRate ? ` to ${r.maxRate}%` : ""}` : null].filter(Boolean).join(" · ");

/** The priority fields as read-only lines, every one shown, filled or not; other sheet fields only when filled. */
export function KeyFieldsView({ rows, values, known }: { rows: ApplicantTerm[]; values: KeyValues; known: Record<string, string | null> }) {
  const priority: [string, string | null][] = [
    ...Object.entries(known),
    ...KEY_FIELDS.filter((k) => k.priority).map((k): [string, string | null] => [k.label, values[k.key] ?? null]),
  ];
  const others = KEY_FIELDS.filter((k) => !k.priority && values[k.key]).map((k): [string, string] => [k.label, values[k.key]!]);
  return (
    <div className="grid gap-3">
      <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
        <h3 className="text-sm font-bold text-navy">Priority fields</h3>
        <dl className="mt-2 grid gap-x-4 gap-y-1.5 text-[13px] sm:grid-cols-2">
          {priority.map(([label, v]) => (
            <div key={label}><dt className="text-muted">{label}</dt><dd className={v ? "font-semibold text-navy" : "text-muted"}>{v ?? "Not recorded"}</dd></div>
          ))}
        </dl>
        {rows.length > 0 && (
          <ul className="mt-3 border-t border-amber-200 pt-2 text-[13px]">
            {rows.map((r) => <li key={r.applicantType}><strong className="text-navy">{r.applicantType}:</strong> {applicantLine(r)}</li>)}
          </ul>
        )}
      </div>
      {others.length > 0 && (
        <dl className="grid gap-x-4 gap-y-1.5 text-[13px] sm:grid-cols-2">
          {others.map(([label, v]) => <div key={label}><dt className="text-muted">{label}</dt><dd className="text-navy">{v}</dd></div>)}
        </dl>
      )}
    </div>
  );
}
