import { pickedByNumber, plainReply } from "./intake.service";
import { optionsFor } from "./intake.options";

const options = optionsFor("applicant", { kind: "choice", options: [] } as never) ?? optionsFor("more_details")!;

describe("a number typed under a list", () => {
  const shown = ["Choose one.", "", "1. First", "2. Second"].join(String.fromCharCode(10));
  it("is that choice, with or without a dot", () => {
    for (const t of ["1", "1.", " 2) "]) expect(pickedByNumber(t, shown, options)).not.toBeNull();
  });
  it("is left alone without a numbered list, out of range, or inside words", () => {
    expect(pickedByNumber("1", "How much?", options)).toBeNull();
    expect(pickedByNumber("99", shown, options)).toBeNull();
    expect(pickedByNumber("1 lakh", shown, options)).toBeNull();
  });
});

describe("when the writer cannot be reached", () => {
  it("still asks the open question with its choices", () => {
    const r = plainReply({ kind: "ask", ask: [{ key: "applicant", question: "What describes them best", type: "choice" }], left: 0 } as never, options);
    expect(r.text).toContain("What describes you best?");
    expect(r.options).toBeDefined();
  });
  it("closes politely at the end", () => {
    expect(plainReply({ kind: "wrap", declined: false } as never, null).text).toContain("specialist");
  });
});
