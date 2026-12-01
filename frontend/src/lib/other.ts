/** A list that offers "Other" also keeps what was typed for it, as "Other (what they typed)". */
export const choiceOf = (value: string | undefined | null) => (value ?? "").replace(/^Other \(.*\)$/, "Other");
export const otherText = (value: string | undefined | null) => /^Other \((.*)\)$/.exec(value ?? "")?.[1] ?? "";
/** Commas would split a many-choice answer apart, so they are typed as spaces. */
export const withOther = (text: string) => (text.trim() ? `Other (${text.replace(/[,;]/g, " ")})` : "Other");
export const offersOther = (options: readonly string[] | undefined | null) => Boolean(options?.includes("Other"));
