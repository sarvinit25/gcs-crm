import type { PrismaService } from "../prisma/prisma.service";
import { cleanSheet, type KpiSheet } from "./marketing-kpi";

// The single sheet used before sheets were kept by month; it is December 2026's.
const OLD_KEY = "marketing.kpi";
const OLD_MONTH = "2026-12";
export const sheetKey = (month: string) => `${OLD_KEY}.${month}`;

/** What was saved for a month, or null. */
export async function savedSheet(prisma: PrismaService, month: string): Promise<KpiSheet | null> {
  const row =
    (await prisma.setting.findUnique({ where: { key: sheetKey(month) } })) ??
    (month === OLD_MONTH ? await prisma.setting.findUnique({ where: { key: OLD_KEY } }) : null);
  return row ? cleanSheet(row.value) : null;
}

/** A month with nothing saved starts with the same rows, weeks and expense heads as before, all blank. */
export async function monthSheet(prisma: PrismaService, month: string): Promise<KpiSheet> {
  const saved = await savedSheet(prisma, month);
  if (saved) return saved;
  const earlier =
    (await prisma.setting.findFirst({ where: { key: { startsWith: `${OLD_KEY}.`, lt: sheetKey(month) } }, orderBy: { key: "desc" } })) ??
    (await prisma.setting.findUnique({ where: { key: OLD_KEY } }));
  const base = cleanSheet(earlier?.value);
  const columns = base.weekly.columns.map(({ id, label }) => ({ id, label }));
  return cleanSheet({ ...base, weekly: { ...base.weekly, columns, cells: {} }, sources: { ...base.sources, cells: {} } });
}
