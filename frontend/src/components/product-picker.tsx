import { useState } from "react";
import clsx from "clsx";
import { useContactSegments } from "./lender-contacts";

/** Loan products a person handles: tap the usual ones, or type one that is not on the list and add it by hand. */
export function ProductPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const known = useContactSegments();
  const [typed, setTyped] = useState("");
  const has = (p: string) => value.some((v) => v.toLowerCase() === p.toLowerCase());
  const toggle = (p: string) => onChange(has(p) ? value.filter((v) => v.toLowerCase() !== p.toLowerCase()) : [...value, p].slice(0, 10));
  const add = () => {
    const t = typed.trim().slice(0, 40);
    if (t && !has(t)) onChange([...value, t].slice(0, 10));
    setTyped("");
  };
  const all = [...(known.data ?? []), ...value.filter((v) => !(known.data ?? []).some((k) => k.toLowerCase() === v.toLowerCase()))];
  return (
    <fieldset>
      <legend className="text-[13px] font-semibold text-navy">Products they handle</legend>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {all.map((s) => (
          <button type="button" key={s} onClick={() => toggle(s)} aria-pressed={has(s)} className={clsx("rounded-full border px-2.5 py-1 text-[12px] font-semibold transition", has(s) ? "border-navy bg-navy text-white" : "border-line bg-white text-navy hover:border-navy/40")}>
            {s}
          </button>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <input className="field" value={typed} placeholder="Another product, e.g. Loan Against Property" aria-label="Add a product" onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        <button type="button" className="btn-ghost" onClick={add} disabled={!typed.trim()}>Add</button>
      </div>
    </fieldset>
  );
}
