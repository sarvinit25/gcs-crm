// Puts the sheets of the CRM's own CAM behind the Master CAM's, in one workbook, with their layout and formulas.
import ExcelJS from "exceljs";

const quoted = (name: string) => (/^[A-Za-z0-9_]+$/.test(name) ? name : `'${name}'`);

/**
 * The spreadsheet library writes the outline and fit-to-page settings in an order Excel rejects, so a workbook with both will
 * not open. Nothing here is grouped, so the outline setting goes.
 */
export function dropOutline(ws: ExcelJS.Worksheet) {
  delete (ws.properties as { outlineProperties?: unknown }).outlineProperties;
}

export async function appendSheets(target: ExcelJS.Workbook, source: Buffer) {
  const from = new ExcelJS.Workbook();
  await from.xlsx.load(source as never);
  // a name the Master CAM already uses is changed, in the sheet and in every formula that points at it
  const names = new Map<string, string>();
  const plainPage = (p: Partial<ExcelJS.PageSetup>): Partial<ExcelJS.PageSetup> => ({ paperSize: 9, orientation: p.orientation ?? "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, ...(p.margins && { margins: p.margins }) });
  for (const ws of target.worksheets) {
    ws.pageSetup = plainPage(ws.pageSetup);
    dropOutline(ws);
  }
  for (const ws of from.worksheets) names.set(ws.name, target.getWorksheet(ws.name) ? `${ws.name} (CRM)` : ws.name);
  const renamed = [...names].filter(([a, b]) => a !== b);
  const repoint = (formula: string) =>
    renamed.reduce((f, [old, now]) => f.replace(new RegExp(`(^|[^A-Za-z0-9_' ])(?:'${old}'|${old})!`, "g"), (_, before: string) => `${before}${quoted(now)}!`), formula);

  for (const ws of from.worksheets) {
    // the joined workbook gets one guide of its own, covering every sheet
    if (ws.name === "Guide") continue;
    const copy = target.addWorksheet(names.get(ws.name)!, { properties: { ...ws.properties }, pageSetup: plainPage(ws.pageSetup), views: ws.views });
    dropOutline(copy);
    for (let c = 1; c <= ws.columnCount; c++) if (ws.getColumn(c).width) copy.getColumn(c).width = ws.getColumn(c).width!;
    ws.eachRow({ includeEmpty: true }, (row, r) => {
      const to = copy.getRow(r);
      if (row.height) to.height = row.height;
      row.eachCell({ includeEmpty: true }, (cell, c) => {
        const next = to.getCell(c);
        // a merged cell repeats its first cell's value, which must be written only once
        if (cell.type !== ExcelJS.ValueType.Merge) {
          const v = cell.value as { formula?: string; result?: unknown } | null;
          next.value = v && typeof v === "object" && typeof v.formula === "string" ? ({ formula: repoint(v.formula), result: v.result } as ExcelJS.CellValue) : cell.value;
        }
        next.style = JSON.parse(JSON.stringify(cell.style ?? {})) as ExcelJS.Style;
      });
    });
    for (const range of (ws.model as unknown as { merges?: string[] }).merges ?? []) copy.mergeCells(range);
    for (const rule of (ws as unknown as { conditionalFormattings?: ExcelJS.ConditionalFormattingOptions[] }).conditionalFormattings ?? []) {
      const rules = rule.rules.map((x) => {
        const formulae = (x as { formulae?: unknown[] }).formulae;
        return formulae ? { ...x, formulae: formulae.map((f) => (typeof f === "string" ? repoint(f) : f)) } : x;
      });
      copy.addConditionalFormatting({ ref: rule.ref, rules } as ExcelJS.ConditionalFormattingOptions);
    }
  }
}
