/** Reading a partner DSA's payout grid: which rows are for a lender and loan type, and what GCS would get. */

export type Grid = { name: string; columns: string[]; rows: string[][] };
export type Family = "home" | "lap" | "lrd" | "wc" | "las" | "personal" | "business" | "education" | "vehicle" | "machine";
export type PayoutLine = { sheet: string; group: string | null; lender: string; product: string; payout: string; remark: string; rate: number | null };

export const OVERRIDE_COLUMN = "Rate to use %";

export function families(text: string): Family[] {
  const t = text.toLowerCase();
  if (/securities|security\b.*loan|loan against security/.test(t)) return ["las"];
  if (/\blrd\b|lease rental/.test(t)) return ["lrd"];
  if (/balance transfer|top-?up/.test(t)) return ["home", "lap"];
  if (/working capital|\bwc\b|cash credit|bank guarantee|letter of credit|bill disc|overdraft limit|msme loan amount|cgtmse/.test(t)) return ["wc"];
  if (/education/.test(t)) return ["education"];
  if (/car\b|vehicle/.test(t)) return ["vehicle"];
  if (/machine/.test(t)) return ["machine"];
  if (/personal|consolidation/.test(t)) return ["personal"];
  if (/\blap\b|[a-z]lap\b|against property|\bdod\b|dlod|\bstsl\b|drop-?line/.test(t)) return ["lap"];
  if (/\bhl\b|home|housing/.test(t)) return ["home"];
  if (/business|professional|unsecured/.test(t)) return ["business"];
  return [];
}

const ALIASES: [RegExp, string][] = [
  [/^scb$/, "standard chartered"],
  [/^l ?& ?t( finance)?$/, "l&t finance"],
  [/^(bob( etb)?|bank of baroda)$/, "bank of baroda"],
  [/^(pnb( bank)?|punjab national bank)$/, "punjab national bank"],
  [/^(kotak|kotak bank|kotak mahindra|kotak mahindra bank)$/, "kotak mahindra bank"],
  [/^(indusind|indusind bank)$/, "indusind bank"],
  [/^(idbi|idbi bank)$/, "idbi bank"],
  [/^(dcb|dcb bank)$/, "dcb bank"],
  [/^(rbl|rbl bank)$/, "rbl bank"],
  [/^(chola|cholamandalam)$/, "cholamandalam"],
  [/^(fedfina|fedbank financial services)$/, "fedbank financial services"],
  [/^edelweiss.*/, "edelweiss"],
  [/^(jio finance|jio credit)$/, "jio credit"],
  [/^(indiabulls.*|sammaan capital)$/, "sammaan capital"],
  [/^icici (hfc|home finance)$/, "icici home finance"],
  [/^gic (hfl|housing finance)$/, "gic housing finance"],
  [/^(bajaj finserve?|bajaj finance)$/, "bajaj finserv"],
  [/^bajaj housing( finance)?$/, "bajaj housing"],
  [/^smfg (india home finance|grihashakti).*/, "smfg grihashakti"],
  [/^tata capital( housing)?( finance)?$/, "tata capital"],
  [/^aditya birla( housing)?( finance| capital)?$/, "aditya birla"],
  [/^(aavas financiers|aavas financers)$/, "aavas"],
  [/^(catholic syrian bank.*|csb bank)$/, "csb bank"],
  [/^(saraswat( co-?operative)? bank)$/, "saraswat bank"],
  [/^(poonawalla|poonawala) fincorp$/, "poonawalla fincorp"],
  [/^(sitara|sitaara) housing finance$/, "sitara housing finance"],
  [/^(suryoday|suryodaya) (small finance )?bank$/, "suryoday bank"],
  [/^(truhome|truhome finance)$/, "truhome finance"],
  [/^piramal( housing)?( finance)?$/, "piramal finance"],
  [/^iifl( finance)?$/, "iifl finance"],
  [/^shubham( housing( development)?( finance)?)?$/, "shubham housing"],
  [/^(tyger (home|capital).*|adani housing finance)$/, "adani housing finance"],
  [/^union bank( of india)?$/, "union bank"],
  [/^vastu housing finance( company)?$/, "vastu housing finance"],
  [/^capri global( capital| housing finance)?$/, "capri global"],
  [/^sbm bank( india)?$/, "sbm bank"],
  [/^unico (hfc|housing finance)$/, "unico housing finance"],
  [/^jm (finance|financial)$/, "jm financial"],
  [/^kifs (hfl|housing finance)$/, "kifs housing finance"],
  [/^incred.*/, "incred"],
  [/^ugro.*/, "ugro capital"],
  [/^protium( finance)?$/, "protium"],
  [/^clix capital.*/, "clix capital"],
  [/^ramkrishna.*/, "ramkrishna"],
  [/^mas (financial services|finance)$/, "mas finance"],
  [/^auxilo.*/, "auxilo"],
  [/^kogta (finance|financial)$/, "kogta financial"],
  [/^ambit( finvest)?$/, "ambit"],
];

export function lenderKey(name: string): string {
  let s = name.toLowerCase().replace(/ /g, " ").replace(/\([^)]*\)?/g, " ");
  s = s.split(/\s+-\s*|-\s+/)[0];
  s = s.replace(/\b(ltd|limited|pvt|private|co)\b\.?/g, " ").replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
  s = s.replace(/\bsmall finance( bank)?$/, "bank").replace(/\bsfb$/, "bank");
  for (let before = ""; before !== s; ) {
    before = s;
    s = s.replace(/ (prime|primelap|small|micro|lap|affordable|asha|dod|phl|afhl|b2b\/t6p)$/, "");
  }
  return ALIASES.find(([re]) => re.test(s))?.[1] ?? s;
}

export function sameLender(a: string, b: string): boolean {
  const [short, long] = [lenderKey(a), lenderKey(b)].sort((x, y) => x.length - y.length);
  if (!short) return false;
  if (short === long) return true;
  // "Repco Home" and "Repco Home Finance" are one lender; "Axis Bank" and "Axis Finance" are not.
  if (short.endsWith("bank") || !long.startsWith(`${short} `)) return false;
  return short.includes(" ") && /^(finance|housing finance|home finance|hfl|capital|fincorp|financial services|finance corporation)$/.test(long.slice(short.length + 1));
}

/** The one percentage a cell states, or null when it depends on a fee, a slab or something else a person must read. */
export function payoutRate(cell: string): number | null {
  const text = cell.trim();
  const plain = /^\d+(\.\d+)?$/.exec(text);
  const lead = /^(\d+(?:\.\d+)?)\s*%/.exec(text);
  if (!plain && !lead) return null;
  if (lead && /\bpf\b|fee|slab|upto|up to/i.test(text)) return null;
  const n = Number(plain ? text : lead![1]);
  // a bare 0.009 is how a spreadsheet holds 0.9%
  const rate = plain && n < 0.05 ? n * 100 : n;
  return rate > 0 && rate <= 10 ? Math.round(rate * 10000) / 10000 : null;
}

export function columnRoles(columns: string[]) {
  const find = (re: RegExp, not?: RegExp) => columns.findIndex((c) => re.test(c) && !not?.test(c));
  return {
    bank: find(/bank|nbfc|lender/i, /payout|code/i),
    product: find(/product|loan type/i),
    payout: find(/payout|commission|\brate\b/i, /remark|rate to use/i),
    remark: find(/remark|note|condition/i),
    override: find(/rate to use/i),
  };
}

export function payoutLines(grid: Grid): PayoutLine[] {
  const at = columnRoles(grid.columns);
  if (at.bank < 0 || (at.payout < 0 && at.override < 0)) return [];
  const cell = (row: string[], i: number) => (i < 0 ? "" : (row[i] ?? "").trim());
  const lines: PayoutLine[] = [];
  let group: string | null = null;
  for (const row of grid.rows) {
    const filled = row.filter((c) => c?.trim());
    if (filled.length === 1) {
      group = filled[0].trim();
      continue;
    }
    const lender = cell(row, at.bank);
    const payout = cell(row, at.payout);
    const override = cell(row, at.override);
    if (!lender || (!payout && !override) || /bank.*name/i.test(lender)) continue;
    lines.push({
      sheet: grid.name,
      group,
      lender,
      product: cell(row, at.product),
      payout: payout || `${override}%`,
      remark: cell(row, at.remark),
      rate: override ? payoutRate(override.endsWith("%") ? override : `${override}%`) : payoutRate(payout),
    });
  }
  return lines;
}

export function matches(line: PayoutLine, lender: string, wanted: Family[]): boolean {
  if (!sameLender(line.lender, lender)) return false;
  if (!wanted.length) return true;
  const own = families(line.product);
  const found = own.length ? own : families(line.sheet);
  return found.some((f) => wanted.includes(f));
}
