import { cleanRules, rulesText } from "./call-rules";

describe("telecaller call rules", () => {
  it("keeps complete rules and words only the ones switched on", () => {
    const { rules, sendOutbound } = cleanRules({ rules: [
      { type: "IF_THEN", when: "asked the rate", text: "say an expert will confirm" },
      { type: "NEVER", text: "promise approval" },
      { type: "ALWAYS", text: "name the company", on: false },
      { type: "IF_THEN", text: "no condition" },
      { type: "OTHER", text: "x" },
    ] });
    expect(rules).toHaveLength(3);
    expect(sendOutbound).toBe(false);
    const text = rulesText(rules);
    expect(text).toContain("1. If asked the rate: say an expert will confirm");
    expect(text).toContain("2. Never say or do this: promise approval");
    expect(text).not.toContain("name the company");
    expect(rulesText([])).toBe("");
  });
});
