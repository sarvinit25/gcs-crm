// Draws a sheet grid as an Excel workbook or a bordered A4 PDF.
import { deflateSync } from "node:zlib";
import { Workbook } from "exceljs";
import { plain, textWidth, wrap } from "../applications/simple-pdf";
import type { Cell, Grid } from "./sheet-build";

const PEACH = "FFFBE4D5";

export async function sheetXlsx(grids: Grid[]): Promise<Buffer> {
  const book = new Workbook();
  for (const g of grids) {
    const ws = book.addWorksheet(g.name, { pageSetup: { paperSize: 9, orientation: g.landscape ? "landscape" : "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.25, right: 0.25, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } } });
    // the grid's widths are relative; this scale gives comfortable columns
    ws.columns = g.widths.map((w) => ({ width: Math.max(6, Math.round(w * 1.3)) }));
    g.rows.forEach((cells, r) => {
      let col = 1;
      let lines = 1;
      for (const c of cells) {
        const span = c.span ?? 1;
        if (span > 1) ws.mergeCells(r + 1, col, r + 1, col + span - 1);
        const cell = ws.getCell(r + 1, col);
        cell.value = c.text;
        cell.font = { name: "Calibri", size: 10, bold: Boolean(c.bold) };
        cell.alignment = { vertical: "middle", horizontal: c.align ?? "left", wrapText: true };
        if (c.fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PEACH } };
        for (let i = 0; i < span; i++) ws.getCell(r + 1, col + i).border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
        const room = g.widths.slice(col - 1, col - 1 + span).reduce((s, w) => s + Math.max(6, Math.round(w * 1.3)), 0);
        lines = Math.max(lines, Math.ceil((c.text.length * 1.05) / room));
        col += span;
      }
      ws.getRow(r + 1).height = Math.max(16, lines * 14);
    });
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}

const MARGIN = 22;
const SIZE = 8;
const LINE = 10;

export function sheetPdf(grids: Grid[]): Buffer {
  const pages: { w: number; h: number; ops: string[] }[] = [];
  for (const g of grids) {
    const [W, H] = g.landscape ? [842, 595] : [595, 842];
    const total = g.widths.reduce((s, w) => s + w, 0);
    const cols = g.widths.map((w) => (w / total) * (W - MARGIN * 2));
    let page = { w: W!, h: H!, ops: [] as string[] };
    pages.push(page);
    let y = H! - MARGIN;
    for (const cells of g.rows) {
      let col = 0;
      const laid = cells.map((c: Cell) => {
        const span = c.span ?? 1;
        const x = MARGIN + cols.slice(0, col).reduce((s, w) => s + w, 0);
        const width = cols.slice(col, col + span).reduce((s, w) => s + w, 0);
        col += span;
        return { c, x, width, lines: c.text ? wrap(c.text, SIZE, width - 6) : [""] };
      });
      const height = Math.max(...laid.map((l) => l.lines.length)) * LINE + 5;
      if (y - height < MARGIN + 10) {
        page = { w: W!, h: H!, ops: [] };
        pages.push(page);
        y = H! - MARGIN;
      }
      for (const { c, x, width, lines } of laid) {
        if (c.fill) page.ops.push(`0.984 0.894 0.835 rg ${x.toFixed(1)} ${(y - height).toFixed(1)} ${width.toFixed(1)} ${height} re f`);
        page.ops.push(`0.25 G 0.5 w ${x.toFixed(1)} ${(y - height).toFixed(1)} ${width.toFixed(1)} ${height} re S`);
        let at = y - (height - lines.length * LINE) / 2 - SIZE;
        for (const line of lines) {
          if (line) {
            const used = textWidth(line, SIZE);
            const left = c.align === "center" ? x + Math.max(3, (width - used) / 2) : c.align === "right" ? x + Math.max(3, width - used - 3) : x + 3;
            page.ops.push(`0 g BT /F${c.bold ? 2 : 1} ${SIZE} Tf ${left.toFixed(1)} ${at.toFixed(1)} Td (${plain(line).replace(/[\\()]/g, "\\$&")}) Tj ET`);
          }
          at -= LINE;
        }
      }
      y -= height;
    }
  }

  const objects: Buffer[] = [];
  const add = (body: string | Buffer) => objects.push(Buffer.isBuffer(body) ? body : Buffer.from(body, "latin1"));
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ")}] >>`);
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  pages.forEach((p, i) => {
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.w} ${p.h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`);
    const data = deflateSync(Buffer.from(p.ops.join("\n"), "latin1"));
    add(Buffer.concat([Buffer.from(`<< /Length ${data.length} /Filter /FlateDecode >>\nstream\n`), data, Buffer.from("\nendstream")]));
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
