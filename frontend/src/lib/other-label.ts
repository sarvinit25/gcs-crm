/** A fixed-list value as words, with what was typed when it is Other. */
export const withNote = (label: string | null | undefined, note: string | null | undefined) => (label && note ? `${label} (${note})` : (label ?? ""));
