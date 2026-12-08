import { cleanSheet } from "./marketing-kpi";
import { crmFigures } from "./crm-figures";

describe("the marketing KPI sheet", () => {
  it("starts with the metrics and the standard marketing expense heads", () => {
    const s = cleanSheet(undefined);
    expect(s.weekly.rows.map((r) => r.id)).toEqual(["leads", "applications", "sanctions", "disbursements", "disbursedAmount", "spend"]);
    expect(s.sources.rows.map((r) => r.label)).toEqual(["Facebook Ads", "Instagram Ads", "Google Ads", "Bulk SMS Campaigns", "WhatsApp Marketing", "Other Marketing Activities"]);
  });
  it("drops values belonging to a removed row or column", () => {
    const s = cleanSheet({ weekly: { columns: [{ id: "a", label: "W", date: "2026-12-07" }], rows: [{ id: "r", label: "Leads" }], cells: { "r|a": "5", "gone|a": "9" } } });
    expect(s.weekly.cells).toEqual({ "r|a": "5" });
    expect(s.weekly.columns[0]!.date).toBe("2026-12-07");
  });
});

describe("marketing expenses by week", () => {
  it("uses the weekly table's weeks, and splits an old single figure across them", () => {
    const weekly = { columns: [{ id: "a", label: "W1" }, { id: "b", label: "W2" }, { id: "notes", label: "Notes" }], rows: [{ id: "spend", label: "Spend" }], cells: {} };
    const s = cleanSheet({ weekly, sources: { columns: [{ id: "spend", label: "Spend" }], rows: [{ id: "h", label: "Ads" }], cells: { "h|spend": "5,000" } } });
    expect(s.sources.columns.map((c) => c.id)).toEqual(["a", "b"]);
    expect(s.sources.cells).toEqual({ "h|a|spend": "2500", "h|b|spend": "2500" });
    expect(cleanSheet(s)).toEqual(s);
  });
});

describe("filling the sheet from the CRM", () => {
  it("counts each seven-day week and splits by source", async () => {
    const prisma = {
      lead: { findMany: jest.fn().mockResolvedValue([{ createdAt: new Date("2026-12-01T10:00:00Z"), source: "WHATSAPP" }, { createdAt: new Date("2026-12-08T10:00:00Z"), source: "WHATSAPP" }]) },
      application: { findMany: jest.fn().mockResolvedValue([]) },
      sanction: { findMany: jest.fn().mockResolvedValue([]) },
      disbursement: { findMany: jest.fn().mockResolvedValue([{ disbursedAt: new Date("2026-12-02T00:00:00Z"), amount: 500000, application: { lead: null } }]) },
    };
    const out = await crmFigures(prisma as never, [{ id: "w1", date: "2026-12-01" }]);
    expect(out.weekly.w1).toEqual({ leads: 1, applications: 0, sanctions: 0, disbursements: 1, disbursedAmount: 500000 });
    expect(out.sources).toEqual([{ name: "WhatsApp", values: { leads: 1, applications: 0, sanctions: 0, disbursements: 0 } }, { name: "Unknown", values: { leads: 0, applications: 0, sanctions: 0, disbursements: 1 } }]);
  });
});
