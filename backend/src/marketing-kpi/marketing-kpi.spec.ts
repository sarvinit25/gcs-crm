import { cleanSheet } from "./marketing-kpi";

describe("the marketing KPI sheet", () => {
  it("starts with the metrics and no lead sources", () => {
    const s = cleanSheet(undefined);
    expect(s.weekly.rows.length).toBe(12);
    expect(s.sources.rows).toEqual([]);
  });
  it("drops values belonging to a removed row or column", () => {
    const s = cleanSheet({ weekly: { columns: [{ id: "a", label: "W", date: "2026-12-07" }], rows: [{ id: "r", label: "Leads" }], cells: { "r|a": "5", "gone|a": "9" } } });
    expect(s.weekly.cells).toEqual({ "r|a": "5" });
    expect(s.weekly.columns[0]!.date).toBe("2026-12-07");
  });
});
