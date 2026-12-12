import { gzipSync } from "zlib";
import { parseBatchFile } from "./lead-batch";

describe("prepared batch file", () => {
  it("reads one person a line", () => {
    const file = gzipSync('{"name":"Asha","phone":"9876500001","logs":[{"note":"Called","at":"2024-01-02"}]}\n\n{"name":"B Two","phone":"9876500002"}\n');
    expect(parseBatchFile(file).map((r) => r.name)).toEqual(["Asha", "B Two"]);
  });

  it("refuses a file that is not one", () => {
    expect(() => parseBatchFile(Buffer.from("x"))).toThrow(/could not be opened/);
    expect(() => parseBatchFile(gzipSync("{oops"))).toThrow(/not readable/);
    expect(() => parseBatchFile(gzipSync('{"name":"A"}'))).toThrow(/no name or phone/);
    expect(() => parseBatchFile(gzipSync(""))).toThrow(/nobody/);
  });
});
