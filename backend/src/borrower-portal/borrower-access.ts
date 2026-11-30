// How a customer names their file when signing in to track it. The GCS ID is not a secret (it is the application number,
// or the lead number given at enquiry); what proves it is them is the access code or an emailed one-time code.

/** The ID as typed, tidied: "gcs 2026 0021", "#70" and "GCS-2026-0021" are all accepted. */
export const tidyGcsId = (typed: string) => String(typed ?? "").trim().toUpperCase().replace(/^#/, "").replace(/[\s/_]+/g, "-").slice(0, 40);

/** An application number ends in its sequence ("GCS-2026-0021"); a bare number is a lead number. */
export function parseGcsId(typed: string): { seq: number } | { leadNo: number } | null {
  const id = tidyGcsId(typed);
  if (/^\d{1,9}$/.test(id)) return { leadNo: Number(id) };
  const m = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-(\d{1,9})$/.exec(id);
  return m ? { seq: Number(m[1]) } : null;
}

/** "ra***@gmail.com": enough to recognise the address, not enough to learn it. */
export function maskedEmail(email: string): string {
  const [name = "", domain = ""] = email.split("@");
  return `${name.slice(0, name.length > 3 ? 2 : 1)}***@${domain}`;
}
