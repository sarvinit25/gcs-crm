import { cleanPhone, phonesOf } from "./offer-extraction";

/** What the reader is told when the upload is a list of people to call, not a lender's offer. */
export const LEADS_PROMPT = `You read a page, photo, message or list that holds details of people who may want a loan, for a loan DSA in Mumbai. The text may be in English, Hindi or Marathi.
Return one JSON object and nothing else: {"leads":[{"name": string, "phone": string, "email": string|null, "city": string|null, "product": string|null, "amount": rupees as a number or null, "notes": string|null, "details": [{"label": short name, "value": string}]}]}
Rules: one entry per person. If the page is a table or a portal screen, every row is one person; facts printed once above or beside the table (branch, user, date) belong in "details" of EVERY row (labels Branch, Date). Put each row's own columns in "details" too (for example Application ID, Signed date, Activity, DSA). A product column is "product". For a credit memo or loan file, "amount" is the loan amount applied for or recommended, "city" comes from the present address, and the memo's own facts (Application ID, Branch, Employer, Monthly income, CIBIL score, EMI, Interest rate, Property value, Property address) go in "details". If the same phone appears on several rows, still return every row. A table may have two number columns (Phone and Mobile): "phone" is the 10-digit mobile starting 6-9, and the other number (a landline or a second mobile) goes in "details" as "Alternate phone". Loan or account numbers (for example PHR0063...), disbursal or sanction dates, loan amount ("amount"), rate of interest and tenure are details of that row. A long list can run over several pages: return every row on every page, never stop early. If the page is a business advertisement or card, "name" is the owner or contact person (the business name when no person is printed), the business name goes in "details" as Company, and each address in "details" as Address (and Branch address for a branch). If it lists several people or branches, return one entry per person, each with their own number and address. Use only what is printed; never guess. Phone is the 10-digit mobile number exactly as printed. Include a person even if only the name or only the phone is printed; use "" for the missing one. "notes" is a few words on what they need. "details" holds EVERY other fact printed about that person, one per entry (for example Employer, Designation, Monthly income, Existing loan, CIBIL score, Address, Alternate phone, Follow-up date).
NEVER return a PAN, Aadhaar, passport, bank account number, card number or OTP, even if printed; leave them out entirely.`;

export const CARDS_PROMPT = `You read a photo or scan of one or more visiting cards (business cards), for a loan DSA in Mumbai. The text may be in English, Hindi or Marathi.
Return one JSON object and nothing else: {"cards":[{"name": the person's name, "designation": string|null, "company": the company or bank name only, as printed, without a product or department, "phone": string|null, "altPhone": string|null, "email": string|null, "city": string|null, "address": the full office address printed on the card or null, "branch": the branch or office name if one is printed or null, "branchAddress": that branch's address if it is printed separately from the main address or null, "products": [every loan product named on the card, each as printed, for example "Loan Against Property", "LAP", "Home Loan", "Business Loan"; an empty list if none]}]}
Rules: one entry per card. Use only what is printed; never guess. A card with two numbers gets the first in "phone" and the second in "altPhone", one number in each. If a card or page lists several people, return one entry for each with their own number and address, repeating the company. If no person is named, use the company name as "name". Skip a card with neither. Keep the address as printed on one line.`;

const text = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export type Detail = { label: string; value: string };
export type LeadDraft = { name: string; phone: string; email?: string; city?: string; product?: string; amount?: number; notes?: string; details?: Detail[] };

// Identity and account numbers are never kept, whatever the reader returned.
const PRIVATE = /\b[A-Za-z]{5}\d{4}[A-Za-z]\b|\b\d{4}[ -]?\d{4}[ -]?\d{4}\b|\b\d{13,19}\b/;
// A loan account number (LAN) is the lender's file number, not the customer's bank account, so it is kept.
const LOAN_LABEL = /\b(loan|lan|file|application|appl|agreement|case)\b/i;
const PRIVATE_LABEL = /\b(pan|aadhaar|aadhar|passport|account|a\/c|card (no|number)|otp|cvv|password)\b/i;

export function cleanDetails(raw: unknown): Detail[] {
  if (!Array.isArray(raw)) return [];
  const out: Detail[] = [];
  for (const d of (raw as Record<string, unknown>[]).slice(0, 30)) {
    const label = text(d?.label, 60);
    const value = text(typeof d?.value === "number" ? String(d.value) : d?.value, 300);
    const loan = LOAN_LABEL.test(label ?? "");
    if (label && value && (loan ? !/\b(pan|aadhaar|aadhar|passport|otp|cvv|password)\b/i.test(label) : !PRIVATE_LABEL.test(label) && !PRIVATE.test(value))) out.push({ label, value });
  }
  return out;
}
export type CardDraft = { name: string; designation: string | null; company: string | null; phone: string | null; altPhone: string | null; email: string | null; city: string | null; address: string | null; branch: string | null; branchAddress: string | null; product: string | null; products: string[] };

export function cleanLeads(raw: unknown): LeadDraft[] {
  const list = (raw as { leads?: unknown })?.leads;
  if (!Array.isArray(list)) return [];
  const out: LeadDraft[] = [];
  for (const r of list as Record<string, unknown>[]) {
    const name = text(r?.name, 120);
    const nums = phonesOf(typeof r?.phone === "string" || typeof r?.phone === "number" ? String(r.phone) : null);
    // The mobile (10 digits, starts 6-9) is the lead's number; a landline or a second number is kept as an extra detail.
    const phone = nums.find((n) => /^[6-9]\d{9}$/.test(n)) ?? nums[0] ?? null;
    const spare = nums.filter((n) => n !== phone);
    if (!name && !phone) continue;
    const amount = typeof r.amount === "number" && r.amount > 0 ? r.amount : undefined;
    out.push({ name: name ?? "", phone: phone ?? "", details: [...cleanDetails(r.details), ...(spare.length && !cleanDetails(r.details).some((d) => /alternate/i.test(d.label)) ? [{ label: "Alternate phone", value: spare.join(" / ") }] : [])], email: text(r.email) ?? undefined, city: text(r.city, 80) ?? undefined, product: text(r.product, 80) ?? undefined, amount, notes: text(r.notes, 500) ?? undefined });
  }
  return out;
}

export function cleanCards(raw: unknown): CardDraft[] {
  const list = (raw as { cards?: unknown })?.cards;
  if (!Array.isArray(list)) return [];
  const out: CardDraft[] = [];
  for (const r of list as Record<string, unknown>[]) {
    const name = text(r?.name, 120);
    if (!name) continue;
    const ph = (v: unknown) => (typeof v === "string" || typeof v === "number" ? cleanPhone(String(v)) : null);
    const products = cleanProducts(Array.isArray(r.products) && r.products.length ? r.products : r.product);
    out.push({ name, designation: text(r.designation, 120), company: text(r.company, 160), phone: ph(r.phone), altPhone: ph(r.altPhone), email: text(r.email)?.toLowerCase() ?? null, city: text(r.city, 80), address: text(r.address, 300), branch: text(r.branch, 120), branchAddress: text(r.branchAddress, 300), product: products[0] ?? null, products });
  }
  return out;
}

const ALIASES: Record<string, string> = { lap: "Loan Against Property", hl: "Home Loan", pl: "Personal Loan", bl: "Business Loan", od: "Overdraft" };

/** Product names from a card or a form: trimmed, "LAP" spelled out, no repeats in any case, at most ten. */
export function cleanProducts(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,;\n]/) : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of list) {
    const t0 = text(v, 40);
    const t = (t0 && ALIASES[t0.toLowerCase().replace(/[^a-z]/g, "")]) || t0;
    if (t && !seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); out.push(t); }
  }
  return out.slice(0, 10);
}

/** The same phone on several rows (two applications by one person) becomes one person holding every row's details. */
export function mergeSamePhone(rows: LeadDraft[]): LeadDraft[] {
  const out: LeadDraft[] = [];
  const byPhone = new Map<string, LeadDraft>();
  for (const r of rows) {
    const phone = cleanPhone(r.phone) ?? "";
    const first = phone ? byPhone.get(phone) : undefined;
    if (!first) {
      const copy = { ...r, details: [...(r.details ?? [])] };
      out.push(copy);
      if (phone) byPhone.set(phone, copy);
      continue;
    }
    const seen = new Set(first.details!.map((d) => `${d.label}|${d.value}`));
    for (const d of r.details ?? []) if (!seen.has(`${d.label}|${d.value}`)) first.details!.push(d);
    if (r.product && r.product !== first.product && !seen.has(`Loan asked|${r.product}`)) first.details!.push({ label: "Also applied for", value: r.product });
    first.email ||= r.email;
    first.city ||= r.city;
    first.amount ||= r.amount;
  }
  return out;
}

/** "LAP" or "Loan Against Property" on a card → the lender-contact segment of that name, when Settings has one. */
export function matchSegment(product: string | null, segments: string[]): string | null {
  if (!product) return null;
  const p = product.toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
  const wanted = /\blap\b|against property|property loan|mortgage/.test(p) ? "against property" : /\bhl\b|home loan|housing/.test(p) ? "home loan" : /\bbl\b|business loan/.test(p) ? "business loan" : /\bpl\b|personal loan/.test(p) ? "personal loan" : p;
  return segments.find((x) => x.toLowerCase().includes(wanted)) ?? null;
}
