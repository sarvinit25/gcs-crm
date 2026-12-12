// The same arithmetic as the server's invoice calculation, so the total on the form is what gets saved.

export type LineInput = { billNo?: string | null; details?: Record<string, string> | null; description: string; loanAmount?: number | null; ratePercent?: number | null; amount?: number | null };

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function lineAmount(l: LineInput): number {
  if (l.loanAmount && l.ratePercent) return round2((l.loanAmount * l.ratePercent) / 100);
  return round2(Number(l.amount) || 0);
}

export function sameState(company: string | null | undefined, party: string | null | undefined): boolean {
  const a = (company ?? "").trim().slice(0, 2);
  const b = (party ?? "").trim().slice(0, 2);
  return !a || !b || a === b;
}

export function totals(opts: { lines: LineInput[]; sameState: boolean; gstRate: number; tdsRate: number; reverseCharge: boolean; cgstShare?: number }) {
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
