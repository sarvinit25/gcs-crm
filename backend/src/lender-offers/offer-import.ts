import { cleanPhone } from "./offer-extraction";

/** What the reader is told when the upload is a list of people to call, not a lender's offer. */
export const LEADS_PROMPT = `You read a page, photo, message or list that holds details of people who may want a loan, for a loan DSA in Mumbai. The text may be in English, Hindi or Marathi.
Return one JSON object and nothing else: {"leads":[{"name": string, "phone": string, "email": string|null, "city": string|null, "product": string|null, "amount": rupees as a number or null, "notes": string|null}]}
Rules: one entry per person. Use only what is printed; never guess. Phone is the 10-digit mobile number exactly as printed. Skip anyone with no name or no phone. "notes" is anything else useful in a few words (employer, need, follow-up date).
NEVER return a PAN, Aadhaar, passport, bank account number, card number or OTP, even if printed; leave them out entirely.`;

export const CARDS_PROMPT = `You read a photo or scan of one or more visiting cards (business cards), for a loan DSA in Mumbai. The text may be in English, Hindi or Marathi.
Return one JSON object and nothing else: {"cards":[{"name": the person's name, "designation": string|null, "company": the company or bank name only, as printed, without a product or department, "phone": string|null, "altPhone": string|null, "email": string|null, "city": string|null}]}
Rules: one entry per card. Use only what is printed; never guess. A card with two numbers gets the first in "phone" and the second in "altPhone", one number in each. Skip a card with no person's name.`;

const text = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export type LeadDraft = { name: string; phone: string; email?: string; city?: string; product?: string; amount?: number; notes?: string };
export type CardDraft = { name: string; designation: string | null; company: string | null; phone: string | null; altPhone: string | null; email: string | null; city: string | null };

export function cleanLeads(raw: unknown): LeadDraft[] {
  const list = (raw as { leads?: unknown })?.leads;
  if (!Array.isArray(list)) return [];
  const out: LeadDraft[] = [];
  for (const r of list as Record<string, unknown>[]) {
    const name = text(r?.name, 120);
    const phone = cleanPhone(typeof r?.phone === "string" || typeof r?.phone === "number" ? String(r.phone) : null);
    if (!name || !phone) continue;
    const amount = typeof r.amount === "number" && r.amount > 0 ? r.amount : undefined;
    out.push({ name, phone, email: text(r.email) ?? undefined, city: text(r.city, 80) ?? undefined, product: text(r.product, 80) ?? undefined, amount, notes: text(r.notes, 500) ?? undefined });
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
    out.push({ name, designation: text(r.designation, 120), company: text(r.company, 160), phone: ph(r.phone), altPhone: ph(r.altPhone), email: text(r.email)?.toLowerCase() ?? null, city: text(r.city, 80) });
  }
  return out;
}
