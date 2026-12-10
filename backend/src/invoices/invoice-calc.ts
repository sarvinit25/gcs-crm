// The arithmetic of an invoice, kept apart from the screens so it can be tested on its own.

export type LineInput = { commissionId?: string | null; splitId?: string | null; billNo?: string | null; details?: Record<string, string> | null; description: string; loanAmount?: number | null; ratePercent?: number | null; amount?: number | null };

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** A line is loan amount x rate, when both are given; otherwise the amount typed. */
export function lineAmount(l: LineInput): number {
  if (l.loanAmount && l.ratePercent) return round2((l.loanAmount * l.ratePercent) / 100);
  return round2(Number(l.amount) || 0);
}

export type Totals = { subtotal: number; cgst: number; sgst: number; igst: number; total: number; tds: number; net: number };

/**
 * GST is split into CGST and SGST when the invoice is within one state, and charged as IGST across states. Under reverse
 * charge no GST is put on the invoice. TDS is taken on the amount before GST. The net is what is actually paid.
 */
export function totals(opts: { lines: LineInput[]; sameState: boolean; gstRate: number; tdsRate: number; reverseCharge: boolean; cgstShare?: number }): Totals {
  const subtotal = round2(opts.lines.reduce((sum, l) => sum + lineAmount(l), 0));
  const rate = opts.reverseCharge ? 0 : Math.max(0, opts.gstRate);
  const share = Math.min(1, Math.max(0, opts.cgstShare ?? 0.5));
  const gstAmount = round2((subtotal * rate) / 100);
  const cgst = opts.sameState ? round2(gstAmount * share) : 0;
  const sgst = opts.sameState ? round2(gstAmount - cgst) : 0;
  const igst = opts.sameState ? 0 : round2((subtotal * rate) / 100);
  const total = round2(subtotal + cgst + sgst + igst);
  const tds = round2((subtotal * Math.max(0, opts.tdsRate)) / 100);
  return { subtotal, cgst, sgst, igst, total, tds, net: round2(total - tds) };
}

/** Two state codes (the first two digits of a GSTIN, "27" for Maharashtra) match. A missing code is taken as the same state. */
export function sameState(company: string | null | undefined, party: string | null | undefined): boolean {
  const a = (company ?? "").trim().slice(0, 2);
  const b = (party ?? "").trim().slice(0, 2);
  return !a || !b || a === b;
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function below1000(n: number): string {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} Hundred`);
    n %= 100;
  }
  if (n >= 20) parts.push(TENS[Math.floor(n / 10)]! + (n % 10 ? ` ${ONES[n % 10]}` : ""));
  else if (n > 0) parts.push(ONES[n]!);
  return parts.join(" ");
}

/** "Rupees Six Thousand One Hundred Eighty Eight and Fifty Paise Only", in the Indian way (lakh, crore). */
export function rupeesInWords(amount: number): string {
  const value = Math.max(0, round2(amount));
  let rupees = Math.floor(value);
  const paise = Math.round((value - rupees) * 100);
  if (rupees === 0 && paise === 0) return "Rupees Zero Only";
  const out: string[] = [];
  for (const [size, name] of [[10_000_000, "Crore"], [100_000, "Lakh"], [1000, "Thousand"]] as const) {
    if (rupees >= size) {
      out.push(`${below1000(Math.floor(rupees / size))} ${name}`);
      rupees %= size;
    }
  }
  if (rupees > 0) out.push(below1000(rupees));
  const words = out.join(" ");
  return `Rupees ${words || "Zero"}${paise ? ` and ${below1000(paise)} Paise` : ""} Only`;
}
