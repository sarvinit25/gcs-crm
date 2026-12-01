import { useState } from "react";
import { RELATIONS } from "../lib/relations";
import { choiceOf } from "../lib/other";
import { OtherInput } from "./other-input";

/**
 * The relationship list the banks use (Father, Mother, Brother, Sister, Spouse...), with a box to say what "Other" is.
 * In a plain form, give it a `name` and it submits the answer under that name; in a controlled one, give it value and onChange.
 */
export function RelationField({ name, value, defaultValue = "", onChange, label = "Relationship", className = "field" }: { name?: string; value?: string; defaultValue?: string; onChange?: (value: string) => void; label?: string; className?: string }) {
  const [own, setOwn] = useState(defaultValue);
  const v = value ?? own;
  const set = (next: string) => { setOwn(next); onChange?.(next); };
  return (
    <div className="grid content-start gap-1.5">
      <select className={className} aria-label={label} value={choiceOf(v)} onChange={(e) => set(e.target.value)}>
        <option value="">{label}…</option>
        {v && !RELATIONS.includes(choiceOf(v)) && <option value={v}>{v}</option>}
        {RELATIONS.map((r) => <option key={r} value={r}>{r}</option>)}
      </select>
      <OtherInput value={v} onChange={set} label={label} />
      {name && <input type="hidden" name={name} value={v} />}
    </div>
  );
}
