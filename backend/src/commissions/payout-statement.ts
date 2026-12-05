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

export const EDITABLE = ["Customer name", "Branch", "State", "File number", "Product", "GST"];
export const FIRM_COLUMNS = [["Agent name", "agent"], ["PAN no.", "pan"], ["GST no.", "gstin"], ["Account number", "account"], ["IFSC code", "ifsc"]] as const;
const MONEY = ["Total disbursed", "Commission", "GST", "Total bill", "TDS", "Net payable"];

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
  const allowed = new Set([...EDITABLE, ...d.columns]);
  for (const [id, row] of Object.entries(v.cells ?? {}).slice(0, 5000)) {
    const kept = Object.entries(row ?? {}).filter(([c, x]) => allowed.has(c) && text(x) !== "");
    if (kept.length) d.cells[id] = Object.fromEntries(kept.map(([c, x]) => [c, text(x)]));
  }
  return d;
}

export function table(s: StatementSettings, rows: Source[]) {
  const columns = [...FIRM_COLUMNS.map(([label]) => label), "Customer name", "Branch", "State", "File number", "Product", "Disbursement date", "Total disbursed", "Rate %", "Commission", "GST", "Total bill", "TDS", "Net payable", ...s.columns];
  const lines = rows.map((r) => {
    const own = s.cells[r.id] ?? {};
    const typed = own["GST"]?.replace(/,/g, "");
    const gst = typed && Number.isFinite(Number(typed)) ? Number(typed) : Math.round(r.commission * s.gstPercent) / 100;
    const bill = Math.round((r.commission + gst) * 100) / 100;
    // TDS is on the commission, not on the GST, and in whole rupees
    const tds = Math.round((r.commission * s.tdsPercent) / 100);
    const values: Record<string, string | number> = {
      ...Object.fromEntries(FIRM_COLUMNS.map(([label, key]) => [label, s.firm[key]])),
      "Customer name": own["Customer name"] ?? r.customer,
      Branch: own["Branch"] ?? r.branch,
      State: own["State"] ?? r.state,
      "File number": own["File number"] ?? (r.fileNumber || r.applicationNo),
      Product: own["Product"] ?? r.product,
      "Disbursement date": r.disbursedAt.toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" }),
      "Total disbursed": r.disbursed,
      "Rate %": r.rate,
      Commission: r.commission,
      GST: gst,
      "Total bill": bill,
      TDS: tds,
      "Net payable": Math.round((bill - tds) * 100) / 100,
      ...Object.fromEntries(s.columns.map((c) => [c, own[c] ?? ""])),
    };
    return { id: r.id, values };
  });
  const totals = Object.fromEntries(MONEY.map((c) => [c, Math.round(lines.reduce((t, l) => t + Number(l.values[c]), 0) * 100) / 100]));
  return { columns, editable: [...EDITABLE, ...s.columns], lines, totals };
}
