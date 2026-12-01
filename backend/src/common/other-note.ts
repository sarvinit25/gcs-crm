/**
 * What was typed for "Other" in a fixed list. Choosing anything else clears it; when the list itself is not being changed,
 * it is left alone (undefined).
 */
export const otherNote = (chosen: string | null | undefined, typed: string | null | undefined): string | null | undefined => {
  if (chosen === undefined) return undefined;
  if (chosen !== "OTHER" && chosen !== "Other") return null;
  return typed === undefined ? undefined : typed?.trim().slice(0, 120) || null;
};
