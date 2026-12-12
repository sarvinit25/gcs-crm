import { Readable } from "stream";
import ExcelJS from "exceljs";
import { BadRequestException } from "@nestjs/common";
import { phonesOf } from "../lender-offers/offer-extraction";

/** One company row from a data-bank sheet, ready to become a lead. */
export type CityRow = { name: string; phone: string; email?: string; city: string; address?: string; notes: string };
export type CitySheet = { name: string; rows: number; usable: number; cities: { city: string; rows: number; usable: number }[] };

const key = (v: unknown) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const ALIAS: Record<string, string> = {
  companyname: "name", name: "name", customername: "name", company: "name",
  city: "city", add: "address", address: "address", pincode: "pin", pin: "pin", state: "state",
  phone1: "phone1", phone2: "phone2", mobile1: "mobile1", mobile2: "mobile2", mobile: "mobile1", phone: "phone1",
  email1: "email", email: "email", email2: "email2", web: "web", website: "web", businesstype: "type", businessdetails: "details",
};

const text = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") {
    const o = v as { text?: unknown; result?: unknown; richText?: { text: string }[] };
    if (o.richText) return o.richText.map((t) => t.text).join("").trim();
    if (o.text !== undefined) return text(o.text);
    if (o.result !== undefined) return text(o.result);
  }
  return String(v).replace(/\s+/g, " ").trim();
};

/** "  Mumbai ", "MUMBAI" and "Navimumbai" all land on one spelling, so a city is ticked once. */
export function cleanCity(raw: unknown): string {
  const t = text(raw);
  if (!t) return "";
  const joined = t.toLowerCase().replace(/[^a-z]/g, "");
  if (joined === "navimumbai") return "Navi Mumbai";
  return t.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/** The 10-digit mobile (starts 6-9) from any of the number columns, and every other number left over. */
export function pickNumbers(cells: unknown[]): { mobile: string | null; spare: string[] } {
  const all = cells.flatMap((c) => phonesOf(text(c)));
  const mobile = all.find((n) => /^[6-9]\d{9}$/.test(n)) ?? null;
  return { mobile, spare: [...new Set(all.filter((n) => n !== mobile))] };
}

function rowToLead(get: (k: string) => string): CityRow | null {
  const name = get("name");
  if (name.length < 2) return null;
  const { mobile, spare } = pickNumbers([get("mobile1"), get("mobile2"), get("phone1"), get("phone2")]);
  const notes = [
    get("type") && `Business type: ${get("type")}`,
    get("details") && `About: ${get("details").slice(0, 600)}`,
    get("web") && `Website: ${get("web")}`,
    spare.length && `Other numbers: ${spare.join(" / ")}`,
    get("email2") && `Second email: ${get("email2")}`,
  ].filter(Boolean).join("\n").slice(0, 2000);
  const email = get("email").toLowerCase();
  return { name: name.slice(0, 120), phone: mobile ?? "", email: /^\S+@\S+\.\S+$/.test(email) ? email.slice(0, 160) : undefined, city: cleanCity(get("city")), address: [get("address").replace(/[\s,]+$/, ""), get("pin")].filter(Boolean).join(" - ").slice(0, 300) || undefined, notes };
}

type Line = { sheet: string; values: unknown[] };

/** Reads the sheets one row at a time, so a file of 80,000 companies does not have to sit in memory as a whole. */
async function* streamLines(buffer: Buffer): AsyncGenerator<Line> {
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(Readable.from(buffer), { sharedStrings: "cache", worksheets: "emit", styles: "ignore", hyperlinks: "ignore" });
  for await (const ws of reader) {
    const sheet = String((ws as unknown as { name?: string }).name ?? "");
    for await (const r of ws) yield { sheet, values: r.values as unknown[] };
  }
}

/** The slower road for a file the streaming reader cannot follow (its sheet list comes after the sheets). */
async function* loadedLines(buffer: Buffer): AsyncGenerator<Line> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  for (const ws of wb.worksheets) {
    for (let n = 1; n <= ws.rowCount; n++) yield { sheet: ws.name, values: ws.getRow(n).values as unknown[] };
  }
}

async function* lines(buffer: Buffer): AsyncGenerator<Line> {
  let started = false;
  try {
    for await (const l of streamLines(buffer)) { started = true; yield l; }
  } catch (err) {
    if (started) throw err;
    yield* loadedLines(buffer);
  }
}

async function* eachRow(buffer: Buffer): AsyncGenerator<{ sheet: string; row: CityRow | null }> {
  let current = "";
  let cols: Record<number, string> | null = null;
  for await (const { sheet, values } of lines(buffer)) {
    if (sheet !== current) { current = sheet; cols = null; }
    if (!cols) {
      const found: Record<number, string> = {};
      values.forEach((v, i) => { const a = ALIAS[key(text(v))]; if (a && !Object.values(found).includes(a)) found[i] = a; });
      // The first row that names a company and a city is the header; anything above it is skipped.
      if (Object.values(found).includes("name") && Object.values(found).includes("city")) cols = found;
      continue;
    }
    const byName: Record<string, string> = {};
    for (const [i, a] of Object.entries(cols)) byName[a] = text(values[Number(i)]);
    if (!Object.values(byName).some(Boolean)) continue;
    yield { sheet, row: rowToLead((k) => byName[k] ?? "") };
  }
}

/** Every sheet that looks like a company list, with how many rows each city has and how many of those have a mobile. */
export async function scanCityFile(buffer: Buffer): Promise<CitySheet[]> {
  const sheets = new Map<string, { rows: number; usable: number; cities: Map<string, { rows: number; usable: number }> }>();
  for await (const { sheet, row } of eachRow(buffer)) {
    if (!row) continue;
    const s = sheets.get(sheet) ?? { rows: 0, usable: 0, cities: new Map() };
    sheets.set(sheet, s);
    const c = s.cities.get(row.city) ?? { rows: 0, usable: 0 };
    s.cities.set(row.city, c);
    s.rows++; c.rows++;
    if (row.phone) { s.usable++; c.usable++; }
  }
  if (!sheets.size) throw new BadRequestException("No sheet with a Company Name and a City column was found.");
  return [...sheets].map(([name, s]) => ({ name, rows: s.rows, usable: s.usable, cities: [...s.cities].map(([city, c]) => ({ city, ...c })).sort((a, b) => b.rows - a.rows) }));
}

/** Only the rows of the chosen sheet and cities that have a mobile number. */
export async function readCityRows(buffer: Buffer, sheet: string, cities: string[]): Promise<{ rows: CityRow[]; noMobile: number }> {
  const want = new Set(cities);
  const rows: CityRow[] = [];
  let noMobile = 0;
  for await (const r of eachRow(buffer)) {
    if (r.sheet !== sheet || !r.row || !want.has(r.row.city)) continue;
    if (r.row.phone) rows.push(r.row); else noMobile++;
  }
  return { rows, noMobile };
}
