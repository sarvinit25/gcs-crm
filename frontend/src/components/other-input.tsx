import { choiceOf, otherText, withOther } from "../lib/other";

/** The box that appears under a list when "Other" is chosen. With `onBlurOnly` it saves when the box is left. */
export function OtherInput({ value, onChange, label, onBlurOnly, className = "" }: { value: string; onChange: (value: string) => void; label: string; onBlurOnly?: boolean; className?: string }) {
  if (choiceOf(value) !== "Other") return null;
  const shared = { required: true, "data-specify": true, className: `field mt-1.5 font-normal ${className}`, maxLength: 120, placeholder: "Please specify", "aria-label": `${label}: please specify` };
  if (onBlurOnly) return <input key={value} {...shared} defaultValue={otherText(value)} onBlur={(e) => { const next = withOther(e.target.value.trim()); if (next !== value) onChange(next); }} />;
  return <input {...shared} value={otherText(value)} onChange={(e) => onChange(withOther(e.target.value))} />;
}
