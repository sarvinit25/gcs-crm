import { useState, type SelectHTMLAttributes } from "react";

/** A dropdown in a form that shows a "Please specify" box, named `otherName`, when its Other choice is picked. */
export function SelectWithOther({ otherName, otherDefault, otherValue = "OTHER", className = "field", defaultValue = "", children, onChange, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { otherName: string; otherDefault?: string | null; otherValue?: string }) {
  const [chosen, setChosen] = useState(String(defaultValue));
  return (
    <div className="grid content-start gap-1.5">
      <select {...rest} className={className} defaultValue={defaultValue} onChange={(e) => { setChosen(e.target.value); onChange?.(e); }}>
        {children}
      </select>
      {chosen === otherValue && <input name={otherName} required data-specify className="field font-normal" maxLength={120} defaultValue={otherDefault ?? ""} placeholder="Please specify" aria-label="Please specify" />}
    </div>
  );
}
