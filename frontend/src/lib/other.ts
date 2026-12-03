/** A list that offers "Other" also keeps what was typed for it, as "Other (what they typed)". */
export const choiceOf = (value: string | undefined | null) => (value ?? "").replace(/^Other \(.*\)$/, "Other");
export const otherText = (value: string | undefined | null) => /^Other \((.*)\)$/.exec(value ?? "")?.[1] ?? "";
/** Commas would split a many-choice answer apart, so they are typed as spaces. */
export const withOther = (text: string) => (text.trim() ? `Other (${text.replace(/[,;]/g, " ")})` : "Other");
export const offersOther = (options: readonly string[] | undefined | null) => Boolean(options?.includes("Other"));

const plain = (s: string) => s.toLowerCase().replace(/\s*\/\s*/g, " or ").replace(/\s+/g, " ").trim();
/**
 * The listed choice an answer saved earlier stands for, even when the list has since been reworded or is a shorter one:
 * "Residential (flat / house)" is "Residential (flat or house)" and, on a list that only says "Residential", "Residential".
 */
export function closestOption(value: string, options: string[]): string | null {
  if (!value) return null;
  if (options.includes(value)) return value;
  const v = plain(value);
  const same = options.find((o) => plain(o) === v);
  if (same) return same;
  const starts = options.filter((o) => v.startsWith(plain(o)) || plain(o).startsWith(v.replace(/\s*\(.*$/, "")));
  return starts.length === 1 ? starts[0]! : null;
}
