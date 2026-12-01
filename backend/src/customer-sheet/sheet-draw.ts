// Draws a sheet grid as an Excel workbook or an A4 PDF, in the company's navy and gold.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { Workbook } from "exceljs";
import { plain, textWidth, wrap } from "../applications/simple-pdf";
import type { Brand, Cell, Grid } from "./sheet-build";

const NAVY = "0B1849";
const GOLD = "E4B028";
const LABEL = "F4F5F9";
const MARK = "FBF0D2";
const LINE_COLOUR = "C9CEDD";
const MUTED = "5B6478";
const SHEET_TITLE = "Customer Details Sheet";

const NO_BRAND: Brand = { company: "Growth Capital Services", contact: "", address: "", reference: "", customer: "", date: "" };
const subtitle = (b: Brand) => [b.customer, b.reference && `Application ${b.reference}`, b.date && `Prepared on ${b.date}`].filter(Boolean).join("   |   ");

export async function sheetXlsx(grids: Grid[], brand: Brand = NO_BRAND): Promise<Buffer> {
  const book = new Workbook();
  book.creator = brand.company;
  const TITLE = brand.title ?? SHEET_TITLE;
  for (const g of grids) {
    const ws = book.addWorksheet(g.name, {
      views: [{ showGridLines: false }],
      pageSetup: { paperSize: 9, orientation: g.landscape ? "landscape" : "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.25, right: 0.25, top: 0.4, bottom: 0.5, header: 0.2, footer: 0.2 } },
      headerFooter: { oddFooter: "&L&8Confidential: for loan assessment only&R&8Page &P of &N" },
    });
    // the grid's widths are relative; this scale gives comfortable columns
    const widths = g.widths.map((w) => Math.max(6, Math.round(w * 1.3)));
    ws.columns = widths.map((width) => ({ width }));
    const banner: [string, number, string, string, boolean, number][] = [
      [brand.company, 16, "FFFFFF", NAVY, true, 28],
      [TITLE, 12, NAVY, GOLD, true, 20],
      [subtitle(brand), 9, MUTED, "FFFFFF", false, 18],
    ];
    banner.forEach(([value, size, colour, fill, bold, height], r) => {
      ws.mergeCells(r + 1, 1, r + 1, widths.length);
      const cell = ws.getCell(r + 1, 1);
      cell.value = value;
      cell.font = { name: "Calibri", size, bold, color: { argb: `FF${colour}` } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${fill}` } };
      cell.alignment = { vertical: "middle", horizontal: "center" };
      ws.getRow(r + 1).height = height;
    });
    const from = banner.length + 1;
    const edge = { style: "thin" as const, color: { argb: `FF${LINE_COLOUR}` } };
    g.rows.forEach((cells, i) => {
      const r = from + i;
      let col = 1;
      let lines = 1;
      for (const c of cells) {
        const span = c.span ?? 1;
        if (span > 1) ws.mergeCells(r, col, r, col + span - 1);
        const cell = ws.getCell(r, col);
        cell.value = c.text;
        cell.font = { name: "Calibri", size: c.fill === "head" ? 11 : 10, bold: Boolean(c.bold), color: { argb: c.fill === "head" ? "FFFFFFFF" : `FF${NAVY}` } };
        cell.alignment = { vertical: "middle", horizontal: c.align ?? "left", wrapText: true, indent: c.align && c.align !== "left" ? 0 : 1 };
        const fill = c.fill === "head" ? NAVY : c.fill === "mark" ? MARK : c.fill === "label" ? LABEL : null;
        if (fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${fill}` } };
        for (let n = 0; n < span; n++) ws.getCell(r, col + n).border = { top: edge, left: edge, bottom: edge, right: edge };
        const room = widths.slice(col - 1, col - 1 + span).reduce((s, w) => s + w, 0);
        lines = Math.max(lines, c.text.split("\n").length, Math.ceil((c.text.length * 1.1) / room));
        col += span;
      }
      ws.getRow(r).height = Math.max(18, lines * 14 + 3);
    });
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}

const MARGIN = 30;
const SIZE = 8.5;
const LINE = 10.5;
const FOOT = 40;

const rgb = (hex: string) => [0, 2, 4].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(" ");
const esc = (s: string) => s.replace(/[\\()]/g, "\\$&");

export type Logo = { data: Buffer; width: number; height: number } | null;
export type PdfPage = { w: number; h: number; ops: string[] };

/** The logo as a JPEG, with its size read from the file. A sheet is still made if it cannot be read. */
export function readLogo(): Logo {
  try {
    const data = readFileSync(join(__dirname, "..", "..", "assets", "sheet-logo.jpg"));
    for (let at = 2; at + 9 < data.length; at += 2 + data.readUInt16BE(at + 2)) {
      const marker = data[at + 1]!;
      if (marker >= 0xc0 && marker <= 0xc2) return { data, height: data.readUInt16BE(at + 5), width: data.readUInt16BE(at + 7) };
    }
    return null;
  } catch {
    return null;
  }
}

export function sheetPdf(grids: Grid[], brand: Brand = NO_BRAND): Buffer {
  const logo = readLogo();
  const TITLE = brand.title ?? SHEET_TITLE;
  const pages: { w: number; h: number; ops: string[] }[] = [];
  const write = (ops: string[], s: string, x: number, y: number, size: number, bold: boolean, colour: string) =>
    ops.push(`${rgb(colour)} rg BT /F${bold ? 2 : 1} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${esc(plain(s))}) Tj ET`);
  const box = (ops: string[], x: number, y: number, w: number, h: number, colour: string) => ops.push(`${rgb(colour)} rg ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);

  for (const g of grids) {
    const [W, H] = (g.landscape ? [842, 595] : [595, 842]) as [number, number];
    const total = g.widths.reduce((s, w) => s + w, 0);
    const cols = g.widths.map((w) => (w / total) * (W - MARGIN * 2));
    let ops: string[] = [];
    let y = 0;
    /** A new page: the full letterhead on a sheet's first page, a slim one after that. */
    const open = (first: boolean) => {
      ops = [];
      pages.push({ w: W, h: H, ops });
      y = H - MARGIN;
      if (first) {
        const tall = 50;
        if (logo) ops.push(`q ${((tall * logo.width) / logo.height).toFixed(1)} 0 0 ${tall} ${MARGIN} ${y - tall} cm /Logo Do Q`);
        else write(ops, brand.company, MARGIN, y - 28, 15, true, NAVY);
        write(ops, TITLE, W - MARGIN - textWidth(TITLE, 17), y - 20, 17, true, NAVY);
        const contact = plain(brand.contact);
        if (contact) write(ops, contact, W - MARGIN - textWidth(contact, 8), y - 36, 8, false, MUTED);
        y -= tall + 8;
        box(ops, MARGIN, y, W - MARGIN * 2, 2.5, GOLD);
        const line = plain(subtitle(brand));
        if (line) {
          y -= 15;
          write(ops, line, MARGIN, y, 9, true, NAVY);
        }
        y -= 10;
      } else {
        write(ops, `${brand.company}  |  ${TITLE}`, MARGIN, y - 8, 8.5, true, NAVY);
        const right = plain([brand.customer, brand.reference].filter(Boolean).join("  |  "));
        if (right) write(ops, right, W - MARGIN - textWidth(right, 8), y - 8, 8, false, MUTED);
        y -= 14;
        box(ops, MARGIN, y, W - MARGIN * 2, 1.2, GOLD);
        y -= 10;
      }
    };
    open(true);

    const lay = (cells: Cell[]) => {
      let col = 0;
      const laid = cells.map((c) => {
        const span = c.span ?? 1;
        const x = MARGIN + cols.slice(0, col).reduce((s, w) => s + w, 0);
        const width = cols.slice(col, col + span).reduce((s, w) => s + w, 0);
        col += span;
        const lines = c.text ? c.text.split("\n").flatMap((part) => wrap(part, SIZE, width - 12)) : [""];
        return { c, x, width, lines };
      });
      return { laid, height: Math.max(...laid.map((l) => l.lines.length)) * LINE + 5.5 };
    };

    let columnHeading: Cell[] | null = null;
    g.rows.forEach((cells, i) => {
      const isSection = cells[0]?.fill === "head";
      if (cells[0]?.fill === "mark") columnHeading = cells;
      if (isSection) columnHeading = null;
      const { laid, height } = lay(cells);
      // a section bar never sits alone at the foot of a page
      const need = isSection ? height + 8 + g.rows.slice(i + 1, i + 3).reduce((s, r) => s + lay(r).height, 0) : height;
      if (y - need < FOOT) {
        open(false);
        if (columnHeading && columnHeading !== cells) draw(lay(columnHeading));
      } else if (isSection && i > 0) y -= 8;
      draw({ laid, height });
    });

    function draw({ laid, height }: ReturnType<typeof lay>) {
      for (const { c, x, width, lines } of laid) {
        const fill = c.fill === "head" ? NAVY : c.fill === "mark" ? MARK : c.fill === "label" ? LABEL : null;
        if (fill) box(ops, x, y - height, width, height, fill);
        ops.push(`${rgb(LINE_COLOUR)} RG 0.6 w ${x.toFixed(1)} ${(y - height).toFixed(1)} ${width.toFixed(1)} ${height} re S`);
        let at = y - (height - lines.length * LINE) / 2 - SIZE;
        for (const line of lines) {
          if (line) {
            const used = textWidth(line, SIZE);
            const left = c.align === "center" ? x + Math.max(6, (width - used) / 2) : c.align === "right" ? x + Math.max(6, width - used - 6) : x + 6;
            write(ops, line, left, at, c.fill === "head" ? 9.5 : SIZE, Boolean(c.bold), c.fill === "head" ? "FFFFFF" : NAVY);
          }
          at -= LINE;
        }
      }
      y -= height;
    }
  }

  pages.forEach((p, i) => {
    box(p.ops, MARGIN, 30, p.w - MARGIN * 2, 0.8, GOLD);
    write(p.ops, "Confidential: for loan assessment only", MARGIN, 19, 7.5, false, MUTED);
    const number = `Page ${i + 1} of ${pages.length}`;
    write(p.ops, number, p.w - MARGIN - textWidth(number, 7.5), 19, 7.5, false, MUTED);
    const address = plain(brand.address);
    if (address) wrap(address, 7, p.w - MARGIN * 2).slice(0, 1).forEach((line) => write(p.ops, line, MARGIN, 9, 7, false, MUTED));
  });

  return assemblePdf(pages, logo);
}

/** The drawn pages as a PDF file, with Helvetica, Helvetica-Bold and the logo. */
export function assemblePdf(pages: PdfPage[], logo: Logo): Buffer {
  const objects: Buffer[] = [];
  const add = (body: string | Buffer) => objects.push(Buffer.isBuffer(body) ? body : Buffer.from(body, "latin1"));
  const stream = (head: string, data: Buffer) => Buffer.concat([Buffer.from(`<< ${head} /Length ${data.length} >>\nstream\n`), data, Buffer.from("\nendstream")]);
  const first = logo ? 6 : 5; // the first page's object number
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${first + i * 2} 0 R`).join(" ")}] >>`);
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  if (logo) add(stream(`/Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, logo.data));
  pages.forEach((p, i) => {
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.w} ${p.h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${logo ? " /XObject << /Logo 5 0 R >>" : ""} >> /Contents ${first + 1 + i * 2} 0 R >>`);
    add(stream("/Filter /FlateDecode", deflateSync(Buffer.from(p.ops.join("\n"), "latin1"))));
  });
  const chunks: Buffer[] = [Buffer.from("%PDF-1.5\n")];
  let at = chunks[0]!.length;
  const offsets = objects.map((o, i) => {
    const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from("\nendobj\n")]);
    chunks.push(chunk);
    const start = at;
    at += chunk.length;
    return start;
  });
  chunks.push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${at}\n%%EOF\n`));
  return Buffer.concat(chunks);
}
