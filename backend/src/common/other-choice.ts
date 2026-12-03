/** A list that offers "Other" also keeps what was typed for it, as "Other (what they typed)". */
export const isTypedOther = (value: string, options: readonly string[] = []) => options.includes("Other") && /^Other \(.{0,150}\)$/.test(value);
/** The choice behind a stored value: "Other (a trust)" is "Other". */
export const choiceOf = (value: string) => (/^Other \(.*\)$/.test(value) ? "Other" : value);
