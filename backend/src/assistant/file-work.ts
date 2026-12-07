import { crc32, deflateRawSync } from "zlib";
import ExcelJS from "exceljs";
import { isDocx, isOldWord, readDocx } from "../lender-offers/docx-text";
import { isXlsx, readXlsx } from "../lender-offers/xlsx-text";

/** Files Ria can be handed, and the shapes it can hand back. Video (mp4 and kin) is never accepted. */
export const OUTPUT_FORMATS = ["txt", "md", "csv", "json", "xlsx", "docx", "pdf"] as const;
export type OutputFormat = (typeof OUTPUT_FORMATS)[number];

export const LARGE_PAGES = 10;
/** Most text sent to the model: about 6,000 tokens. Anything longer is cut, and the person is told. */
export const MAX_CHARS = 24_000;

const BLOCKED_EXT = /\.(mp4|m4v|mov|avi|mkv|webm|wmv|flv|mpg|mpeg)$/i;

export const isBlockedVideo = (name: string, mime?: string) => BLOCKED_EXT.test(name) || /^video\//i.test(mime ?? "");

export type Prepared =
  | { kind: "text"; text: string; pages: number }
  | { kind: "image"; dataUri: string; pages: 1 };

const IMAGE = /\.(jpe?g|png|webp|gif)$/i;
const TEXTLIKE = /\.(txt|md|csv|tsv|json|xml|html?|log|rtf|yaml|yml|ini|sql|eml)$/i;

const tidy = (s: string) => s.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
const looksBinary = (b: Buffer) => b.subarray(0, 2000).includes(0);

/** Turns the upload into the least text possible: whitespace squeezed, and pictures sent only when there is no text. */
export async function prepare(buf: Buffer, name: string, mime: string): Promise<Prepared> {
  if (buf.subarray(0, 4).toString() === "%PDF") {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pdfParse = require("pdf-parse/lib/pdf-parse.js") as (b: Buffer) => Promise<{ text: string; numpages: number }>;
    const r = await pdfParse(buf).catch(() => null);
    if (!r) throw new Error("That PDF could not be opened.");
    return { kind: "text", text: tidy(r.text), pages: Math.max(1, r.numpages) };
  }
  if (isOldWord(buf)) throw new Error("Old-style Word/Excel files (.doc, .xls) cannot be read. Save as .docx or .xlsx and send that.");
  if (isDocx(buf)) {
    const t = tidy(readDocx(buf).text);
    return { kind: "text", text: t, pages: Math.max(1, Math.ceil(t.split(/\s+/).length / 450)) };
  }
  if (isXlsx(buf)) {
    const t = tidy(readXlsx(buf));
    return { kind: "text", text: t, pages: Math.max(1, Math.ceil(t.split("\n").length / 50)) };
  }
  if (IMAGE.test(name) || /^image\//.test(mime)) {
    if (buf.length > 8 * 1024 * 1024) throw new Error("That picture is over 8 MB. Send a smaller one.");
    return { kind: "image", dataUri: `data:${mime.startsWith("image/") ? mime : "image/jpeg"};base64,${buf.toString("base64")}`, pages: 1 };
  }
  if (TEXTLIKE.test(name) || !looksBinary(buf)) {
    const t = tidy(buf.toString("utf8"));
    return { kind: "text", text: t, pages: Math.max(1, Math.ceil(t.length / 3000)) };
  }
  throw new Error("That file type cannot be read (it is not text, a document, a sheet, a PDF or a picture).");
}

// ---------- building the file that goes back ----------

const csvRows = (text: string) => text.split("\n").filter((l) => l.trim());
const parseCsvLine = (line: string) => {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function zip(files: [string, Buffer][]): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, data] of files) {
    const nm = Buffer.from(name);
    const comp = deflateRawSync(data);
    const crc = crc32(data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(8, 8);
    head.writeUInt32LE(crc, 14); head.writeUInt32LE(comp.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(nm.length, 26);
    parts.push(head, nm, comp);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, nm);
    offset += head.length + nm.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

function docx(text: string): Buffer {
  const body = text.split("\n").map((l) => {
    const h = /^(#{1,3})\s+(.*)$/.exec(l);
    if (h) return `<w:p><w:pPr><w:spacing w:before="200" w:after="80"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="${h[1]!.length === 1 ? 32 : 26}"/></w:rPr><w:t xml:space="preserve">${esc(h[2]!)}</w:t></w:r></w:p>`;
    return `<w:p><w:r><w:t xml:space="preserve">${esc(l.replace(/^[-*]\s+/, "• "))}</w:t></w:r></w:p>`;
  }).join("");
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  return zip([
    ["[Content_Types].xml", Buffer.from('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')],
    ["_rels/.rels", Buffer.from('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')],
    ["word/document.xml", Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><w:document ${ns}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>`)],
  ]);
}

/** A plain, text-only PDF (Helvetica, A4). Characters outside Latin-1 are shown as "?". */
function pdf(text: string): Buffer {
  const clean = text.replace(/^#{1,3}\s+/gm, "").replace(/[^\x20-\x7e\n -ÿ]/g, "?");
  const lines: string[] = [];
  for (const raw of clean.split("\n")) {
    let l = raw;
    while (l.length > 92) { let cut = l.lastIndexOf(" ", 92); if (cut < 40) cut = 92; lines.push(l.slice(0, cut)); l = l.slice(cut).trimStart(); }
    lines.push(l);
  }
  const perPage = 56;
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += perPage) pages.push(lines.slice(i, i + perPage));
  if (!pages.length) pages.push([""]);
  const objs: string[] = [];
  const n = pages.length;
  objs.push("<< /Type /Catalog /Pages 2 0 R >>");
  objs.push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] /Count ${n} >>`);
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  pages.forEach((p, i) => {
    const stream = `BT /F1 10 Tf 14 TL 50 800 Td ${p.map((l) => `(${l.replace(/[\\()]/g, "\\$&")}) Tj T*`).join(" ")} ET`;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`);
    objs.push(`<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`);
  });
  let out = "%PDF-1.4\n";
  const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(Buffer.byteLength(out, "latin1")); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

export async function buildOutput(format: OutputFormat, text: string, baseName: string): Promise<{ buffer: Buffer; mime: string; fileName: string }> {
  const name = `${baseName.replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_").slice(0, 60) || "ria"}-ria.${format}`;
  switch (format) {
    case "xlsx": {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("Ria");
      for (const l of csvRows(text)) ws.addRow(parseCsvLine(l));
      ws.getRow(1).font = { bold: true };
      return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", fileName: name };
    }
    case "docx": return { buffer: docx(text), mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", fileName: name };
    case "pdf": return { buffer: pdf(text), mime: "application/pdf", fileName: name };
    case "csv": return { buffer: Buffer.from("﻿" + text, "utf8"), mime: "text/csv", fileName: name };
    case "json": return { buffer: Buffer.from(text, "utf8"), mime: "application/json", fileName: name };
    case "md": return { buffer: Buffer.from(text, "utf8"), mime: "text/markdown", fileName: name };
    default: return { buffer: Buffer.from(text.replace(/^#{1,3}\s+/gm, ""), "utf8"), mime: "text/plain", fileName: name };
  }
}

/** The one line telling the model what shape to write, so nothing needs re-doing afterwards. */
export const FORMAT_HINT: Record<OutputFormat, string> = {
  txt: "Plain text only.",
  md: "Markdown.",
  csv: "Only CSV: a header row, then one row per line, comma separated, quote fields with commas. No other text.",
  xlsx: "Only CSV rows (header row first) which will become a spreadsheet. No other text.",
  json: "Only valid JSON. No other text.",
  docx: "Plain paragraphs; use '# ' for headings and '- ' for bullets.",
  pdf: "Plain paragraphs; use '# ' for headings and '- ' for bullets.",
};
