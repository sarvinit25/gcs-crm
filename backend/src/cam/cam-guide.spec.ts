import ExcelJS from "exceljs";
import { addGuide, inWords } from "./cam-guide";

function book() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Eligibility");
  ws.getCell("A2").value = "Income a month";
  ws.getCell("B2").value = 100;
  ws.getCell("A3").value = "Running EMIs";
  ws.getCell("B3").value = 20;
  ws.getCell("A4").value = "Repayment share";
  ws.getCell("B4").value = { formula: 'IFERROR(B3/B2,"")' };
  ws.getCell("C4").value = { formula: 'IFERROR(C3/C2,"")' };
  return { wb, ws };
}

describe("the CAM's guide sheet", () => {
  it("says a formula in words", () => {
    const { wb, ws } = book();
    expect(inWords(wb, ws, 'IFERROR(B3/B2,"")')).toBe("[Running EMIs] ÷ [Income a month]");
  });
  it("leaves a stroke inside a name alone", () => {
    const { wb, ws } = book();
    ws.getCell("A5").value = "Cash/Bank";
    ws.getCell("B5").value = 1;
    expect(inWords(wb, ws, "B5/B2")).toBe("[Cash/Bank, Income a month] ÷ [Income a month]".replace(", Income a month", ""));
  });
  it("lists each formula once, with how many cells use it, and comes last", () => {
    const { wb } = book();
    addGuide(wb);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Eligibility", "Guide"]);
    const rows: string[] = [];
    wb.getWorksheet("Guide")!.eachRow((r) => rows.push((r.values as unknown[]).join(" | ")));
    const hit = rows.filter((x) => x.includes("=IFERROR(B3/B2"));
    expect(hit).toHaveLength(1);
    expect(hit[0]).toContain("2 cells");
  });
});
