/** A CA, legal or CIBIL enquiry on a lead: what the questionnaire and the website form say about it. */
export type Service = { division: "CA" | "Legal"; title: string };
export type LeadService = { serviceDivision: string | null; serviceName: string | null };

/** The services on the website: the built-in ones (with staff's edits), plus those added in the CRM, less the hidden. */
export function serviceList(builtIn: unknown, content: unknown): Service[] {
  const { custom = [], hidden = [] } = (content ?? {}) as { custom?: { slug: string; division: string; title: string }[]; hidden?: string[] };
  const all = [
    ...Object.entries((builtIn ?? {}) as Record<string, { division?: string; title?: string }>).map(([slug, s]) => ({ slug, division: s.division ?? "", title: s.title ?? "" })),
    ...custom,
  ];
  return all
    .filter((s) => s.title && !hidden.includes(s.slug))
    .map((s) => ({ division: s.division.startsWith("Legal") ? ("Legal" as const) : ("CA" as const), title: s.title }));
}

const otherText = (v: string) => /^Other \((.*)\)$/.exec(v)?.[1] ?? v;

/**
 * What the call questionnaire says (question 2.0 and the two under it). Undefined when it was never asked, so an enquiry
 * that came in from the website is left as it is.
 */
export function serviceFromAnswers(v: Record<string, string>): LeadService | undefined {
  const kind = v["2.0"];
  if (!kind) return undefined;
  if (kind === "Loan") return { serviceDivision: null, serviceName: null };
  const picked = v["2.0a"] === "Other" ? "" : otherText(v["2.0a"] ?? "");
  const typed = (v["2.0b"] ?? "").trim();
  return {
    serviceDivision: kind.startsWith("Legal") ? "Legal" : kind.startsWith("CIBIL") ? "CIBIL" : "CA",
    serviceName: [picked, typed].filter(Boolean).join(": ").slice(0, 200) || null,
  };
}

/** The website's CA & Legal form writes "Service: <title>" into its details when the page was about one service. */
export function serviceFromDetail(detail: string | null | undefined, list: Service[]): LeadService {
  const title = /Service:\s*([^\n]+)/.exec(detail ?? "")?.[1]?.trim() ?? null;
  const known = list.find((s) => s.title.toLowerCase() === title?.toLowerCase());
  return { serviceDivision: known?.division ?? "CA & Legal", serviceName: title?.slice(0, 200) ?? null };
}

/** The website's two CIBIL forms. */
export const CIBIL_FORMS: Record<string, string> = { "cibil-report-request": "Credit report (CIBIL or other bureau)", "cibil-advisory": "CIBIL advisory" };

const CA_CATEGORIES = ["Tax & Income Tax", "GST & Compliance", "Accounting & Audit", "Business Registration"];

/** The tag for what WhatsApp or a phone call understood was asked about. */
export function serviceFromCategories(categories: string[]): LeadService {
  const divisions = new Set(categories.map((c) => (c === "CA & Legal" ? c : CA_CATEGORIES.includes(c) ? "CA" : "Legal")));
  const only = divisions.size === 1 ? [...divisions][0]! : "CA & Legal";
  const named = categories.filter((c) => c !== "CA & Legal").join(", ");
  return { serviceDivision: only, serviceName: named.slice(0, 200) || null };
}
