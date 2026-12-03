import { Plus, Trash2 } from "lucide-react";
import type { SheetInput, SheetValues } from "../lib/customer-sheet";
import { choiceOf, offersOther } from "../lib/other";
import { OtherInput } from "./other-input";

/** A set of the banker's detail boxes, drawn from the list the server gives. */
export function SheetInputs({ fields, values, onChange, single }: { fields: SheetInput[]; values: SheetValues; onChange: (next: SheetValues) => void; single?: boolean }) {
  return (
    <div className={single ? "grid gap-3" : "grid gap-3 sm:grid-cols-2"}>
      {fields.map((f) => {
        const set = (v: string) => onChange({ ...values, [f.key]: v });
        return (
          <label key={f.key} className={`block font-semibold text-navy ${single ? "text-[13px]" : "text-[12px]"} ${f.type === "long" && !single ? "sm:col-span-2" : ""}`}>
            {f.label}
            {f.type === "choice" ? (
              <>
                <select className="field mt-1 font-normal" value={choiceOf(values[f.key])} onChange={(e) => set(e.target.value)}>
                  <option value="">Choose…</option>
                  {values[f.key] && !f.options?.includes(choiceOf(values[f.key])) && <option value={values[f.key]}>{values[f.key]}</option>}
                  {f.options?.map((o) => <option key={o}>{o}</option>)}
                </select>
                {offersOther(f.options) && <OtherInput value={values[f.key] ?? ""} onChange={set} label={f.label} />}
              </>
            ) : f.type === "long" ? (
              <textarea className="field mt-1 min-h-16 font-normal" maxLength={300} value={values[f.key] ?? ""} onChange={(e) => set(e.target.value)} />
            ) : f.type === "date" ? (
              <input type="date" className="field mt-1 font-normal" value={values[f.key] ?? ""} onChange={(e) => set(e.target.value)} />
            ) : (
              <input className="field mt-1 font-normal" maxLength={120} value={values[f.key] ?? ""} onChange={(e) => set(e.target.value)} />
            )}
          </label>
        );
      })}
    </div>
  );
}

/** The partners, directors or other key persons of the firm or company, as the banks' own forms list them. */
export function SheetParties({ fields, parties, onChange }: { fields: SheetInput[]; parties: SheetValues[]; onChange: (next: SheetValues[]) => void }) {
  return (
    <div className="space-y-3">
      {parties.map((party, i) => (
        <div key={i} className="space-y-2 rounded-lg border border-line p-3">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-bold tracking-wide text-muted uppercase">{party.role || "Partner or director"} {i + 1}</p>
            <button type="button" aria-label={`Remove partner or director ${i + 1}`} className="rounded p-1 text-muted hover:bg-bg-light hover:text-red-600" onClick={() => onChange(parties.filter((_, j) => j !== i))}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          <SheetInputs fields={fields} values={party} onChange={(next) => onChange(parties.map((x, j) => (j === i ? next : x)))} />
        </div>
      ))}
      {parties.length < 12 && (
        <button type="button" className="btn-ghost w-full" onClick={() => onChange([...parties, {}])}>
          <Plus className="h-4 w-4" /> Add {parties.length ? "another" : "a"} partner or director
        </button>
      )}
    </div>
  );
}

/** People applying together with the customer. */
export function SheetPeople({ fields, people, onChange }: { fields: SheetInput[]; people: SheetValues[]; onChange: (next: SheetValues[]) => void }) {
  return (
    <div className="space-y-3">
      {people.map((person, i) => (
        <div key={i} className="space-y-2 rounded-lg border border-line p-3">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-bold tracking-wide text-muted uppercase">Co-applicant {i + 1}</p>
            <button type="button" aria-label={`Remove co-applicant ${i + 1}`} className="rounded p-1 text-muted hover:bg-bg-light hover:text-red-600" onClick={() => onChange(people.filter((_, j) => j !== i))}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          <SheetInputs fields={fields} values={person} onChange={(next) => onChange(people.map((x, j) => (j === i ? next : x)))} />
        </div>
      ))}
      {people.length < 3 && (
        <button type="button" className="btn-ghost w-full" onClick={() => onChange([...people, {}])}>
          <Plus className="h-4 w-4" /> Add {people.length ? "another" : "a"} co-applicant
        </button>
      )}
    </div>
  );
}

/** The running loans the customer lists on the form. */
export function SheetLoans({ fields, loans, onChange }: { fields: SheetInput[]; loans: SheetValues[]; onChange: (next: SheetValues[]) => void }) {
  const all: SheetInput[] = [{ key: "lender", label: "Bank or NBFC" }, { key: "type", label: "Type of loan" }, { key: "emi", label: "Monthly EMI (₹)" }, ...fields];
  return (
    <div className="space-y-3">
      {loans.map((loan, i) => (
        <div key={i} className="space-y-2 rounded-lg border border-line p-3">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-bold tracking-wide text-muted uppercase">Loan {i + 1}</p>
            <button type="button" aria-label={`Remove loan ${i + 1}`} className="rounded p-1 text-muted hover:bg-bg-light hover:text-red-600" onClick={() => onChange(loans.filter((_, j) => j !== i))}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          <SheetInputs fields={all} values={loan} onChange={(next) => onChange(loans.map((x, j) => (j === i ? next : x)))} />
        </div>
      ))}
      {loans.length < 15 && (
        <button type="button" className="btn-ghost w-full" onClick={() => onChange([...loans, {}])}>
          <Plus className="h-4 w-4" /> Add {loans.length ? "another" : "a"} running loan
        </button>
      )}
    </div>
  );
}
