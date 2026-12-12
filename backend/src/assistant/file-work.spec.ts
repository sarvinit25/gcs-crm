import ExcelJS from "exceljs";
import { isDocx, readDocx } from "../lender-offers/docx-text";
import { buildOutput, isBlockedVideo, prepare } from "./file-work";

describe("Ria file work", () => {
  it("refuses mp4 and other video", () => {
    expect(isBlockedVideo("clip.MP4")).toBe(true);
    expect(isBlockedVideo("x.bin", "video/mp4")).toBe(true);
    expect(isBlockedVideo("notes.pdf", "application/pdf")).toBe(false);
  });

  it("builds a Word file that reads back, and a PDF that prepares with its page count", async () => {
    const d = await buildOutput("docx", "# Title\nHello & welcome\n- one", "in.txt");
    expect(d.fileName).toBe("in-ria.docx");
    expect(isDocx(d.buffer)).toBe(true);
    expect(readDocx(d.buffer).text).toContain("Hello & welcome");
    const long = Array.from({ length: 200 }, (_, i) => `Line ${i} of the report`).join("\n");
    const p = await buildOutput("pdf", long, "r.pdf");
    const back = await prepare(p.buffer, "r-ria.pdf", "application/pdf");
    expect(back.kind === "text" && back.pages).toBe(4);
    expect(back.kind === "text" && back.text).toContain("Line 199");
  });

  it("builds a spreadsheet from CSV text", async () => {
    const x = await buildOutput("xlsx", 'Name,Amount\n"Rao, A",500', "a.csv");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(x.buffer as never);
    expect(wb.worksheets[0]!.getRow(2).getCell(1).value).toBe("Rao, A");
  });

  it("reads plain text, and rejects unreadable binaries", async () => {
    const t = await prepare(Buffer.from("a   b\n\n\n\nc"), "n.txt", "text/plain");
    expect(t).toMatchObject({ kind: "text", text: "a b\n\nc", pages: 1 });
    await expect(prepare(Buffer.from([0, 1, 2, 3, 0, 5]), "x.bin", "application/octet-stream")).rejects.toThrow();
  });
});
