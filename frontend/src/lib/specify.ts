/** Every "please specify" box carries data-specify. True when one on screen is still empty; it is opened and pointed at. */
export function missingSpecify(root: ParentNode = document): boolean {
  const empty = [...root.querySelectorAll<HTMLInputElement>("input[data-specify]")].find((i) => !i.value.trim());
  if (!empty) return false;
  for (let d = empty.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
  empty.value = "";
  empty.focus();
  empty.reportValidity();
  return true;
}
