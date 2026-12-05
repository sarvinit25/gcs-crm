/** The payout statement: one line per recorded commission, in the layout lenders and DSAs send theirs. */

export type StatementSettings = {
  firm: { agent: string; pan: string; gstin: string; account: string; ifsc: string };
  tdsPercent: number;
  gstPercent: number;
  columns: string[]; // the user's own extra columns
  cells: Record<string, Record<string, string>>; // commission id -> column -> what was typed
};

export type Source = {
  id: string;
  customer: string;
  applicationNo: string;
  fileNumber: string;
  branch: string;
  state: string;
  product: string;
  disbursedAt: Date;
  disbursed: number;
  rate: number;
  commission: number;
};

export const FIRM_COLUMNS = [["Agent Name", "agent"], ["PAN NO.", "pan"], ["GST NO.", "gstin"], ["Account Number", "account"], ["IFSC code", "ifsc"]] as const;
// the columns, in the order of the statement the banks use
export const BASE = [...FIRM_COLUMNS.map(([label]) => label), "RECON", "Customer Name", "BRANCH", "State name", "FILE NUMBER", "PRODUCT", "DISB DATE", "TOTAL DISB.", "RATE", "Commission Amount", "GST", "Total Bill", "TDS", "Net Payable"];
export const MONEY = ["TOTAL DISB.", "Commission Amount", "GST", "Total Bill", "TDS", "Net Payable"];

/** A typed figure ("6,188.00", "₹124", "0.90%"), or null when the box does not hold one. */
export const figure = (typed: string | undefined) => {
  const t = (typed ?? "").replace(/[₹,%\s]/g, "");
  return t !== "" && Number.isFinite(Number(t)) ? Number(t) : null;
};
const paise = (n: number) => Math.round(n * 100) / 100;

export const defaults = (): StatementSettings => ({ firm: { agent: "", pan: "", gstin: "", account: "", ifsc: "" }, tdsPercent: 2, gstPercent: 0, columns: [], cells: {} });

export function clean(input: unknown): StatementSettings {
  const d = defaults();
  const v = (input && typeof input === "object" ? input : {}) as Partial<StatementSettings>;
  const text = (x: unknown, max = 200) => String(x ?? "").trim().slice(0, max);
  const percent = (x: unknown, other: number) => (x !== "" && Number.isFinite(Number(x)) && Number(x) >= 0 && Number(x) <= 100 ? Number(x) : other);
  for (const key of Object.keys(d.firm) as (keyof StatementSettings["firm"])[]) d.firm[key] = text(v.firm?.[key]);
  d.tdsPercent = percent(v.tdsPercent, d.tdsPercent);
  d.gstPercent = percent(v.gstPercent, d.gstPercent);
  const taken = new Set(table(d, []).columns.map((c) => c.toLowerCase()));
  d.columns = (Array.isArray(v.columns) ? v.columns : [])
    .map((c) => text(c, 40))
    .filter((c) => c && !taken.has(c.toLowerCase()) && !["__proto__", "constructor"].includes(c) && taken.add(c.toLowerCase()))
    .slice(0, 15);
  const allowed = new Set([...BASE, ...d.columns]);
  for (const [id, row] of Object.entries(v.cells ?? {}).slice(0, 5000)) {
    const kept = Object.entries(row ?? {}).filter(([c, x]) => allowed.has(c) && text(x) !== "");
    if (kept.length) d.cells[id] = Object.fromEntries(kept.map(([c, x]) => [c, text(x)]));
  }
  return d;
}

export function table(s: StatementSettings, rows: Source[]) {
  const columns = [...BASE, ...s.columns];
  const lines = rows.map((r) => {
    const own = s.cells[r.id] ?? {};
    // every box can be typed over; a figure left alone is worked out from the ones before it
    const money = (column: string, otherwise: number) => figure(own[column]) ?? otherwise;
    const disbursed = money("TOTAL DISB.", r.disbursed);
    const commission = money("Commission Amount", r.commission);
    const gst = money("GST", paise((commission * s.gstPercent) / 100));
    const bill = money("Total Bill", paise(commission + gst));
    // TDS is on the commission, not on the GST, and in whole rupees
    const tds = money("TDS", Math.round((commission * s.tdsPercent) / 100));
    const filled: Record<string, string | number> = {
      ...Object.fromEntries(FIRM_COLUMNS.map(([label, key]) => [label, s.firm[key]])),
      RECON: 0,
      "Customer Name": r.customer,
      BRANCH: r.branch,
      "State name": r.state,
      "FILE NUMBER": r.fileNumber || r.applicationNo,
      PRODUCT: r.product,
      "DISB DATE": r.disbursedAt.toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" }).replace(/\//g, "-"),
    };
    const values: Record<string, string | number> = {
      ...Object.fromEntries(columns.map((c) => [c, own[c] ?? filled[c] ?? ""])),
      "TOTAL DISB.": disbursed,
      RATE: money("RATE", r.rate),
      "Commission Amount": commission,
      GST: gst,
      "Total Bill": bill,
      TDS: tds,
      "Net Payable": money("Net Payable", paise(bill - tds)),
    };
    return { id: r.id, values };
  });
  const totals = Object.fromEntries(MONEY.map((c) => [c, paise(lines.reduce((t, l) => t + Number(l.values[c]), 0))]));
  return { columns, lines, totals };
}
