import type { PrismaService } from "../prisma/prisma.service";
import { sourceLabel } from "../dashboard/dashboard-analytics";

type Week = { id: string; date: string };

/** Each week is the seven India-time days starting on its date. Archived leads and files are not counted. */
export async function crmFigures(prisma: PrismaService, weeks: Week[]) {
  const ranges = weeks.map((w) => {
    const from = new Date(`${w.date}T00:00:00+05:30`);
    return { id: w.id, from, to: new Date(from.getTime() + 7 * 86_400_000) };
  });
  const span = { gte: new Date(Math.min(...ranges.map((r) => r.from.getTime()))), lt: new Date(Math.max(...ranges.map((r) => r.to.getTime()))) };
  const file = { select: { lead: { select: { source: true } } } };
  const [leads, applications, sanctions, disbursements] = await Promise.all([
    prisma.lead.findMany({ where: { archivedAt: null, createdAt: span }, select: { createdAt: true, source: true } }),
    prisma.application.findMany({ where: { archivedAt: null, bankLoginAt: span }, select: { bankLoginAt: true, ...file.select } }),
    prisma.sanction.findMany({ where: { sanctionDate: span, application: { archivedAt: null } }, select: { sanctionDate: true, application: file } }),
    prisma.disbursement.findMany({ where: { disbursedAt: span, application: { archivedAt: null } }, select: { disbursedAt: true, amount: true, application: file } }),
  ]);

  const inWeek = (at: Date | null, r: (typeof ranges)[number]) => !!at && at >= r.from && at < r.to;
  const weekly = Object.fromEntries(
    ranges.map((r) => {
      const paid = disbursements.filter((d) => inWeek(d.disbursedAt, r));
      return [r.id, {
        leads: leads.filter((l) => inWeek(l.createdAt, r)).length,
        applications: applications.filter((a) => inWeek(a.bankLoginAt, r)).length,
        sanctions: sanctions.filter((s) => inWeek(s.sanctionDate, r)).length,
        disbursements: paid.length,
        disbursedAmount: Math.round(paid.reduce((t, d) => t + Number(d.amount), 0) * 100) / 100,
      }];
    }),
  );

  const sources = new Map<string, { leads: number; applications: number; sanctions: number; disbursements: number }>();
  const add = (source: string | null | undefined, at: Date | null, key: "leads" | "applications" | "sanctions" | "disbursements") => {
    if (!ranges.some((r) => inWeek(at, r))) return;
    const name = sourceLabel(source);
    const row = sources.get(name) ?? { leads: 0, applications: 0, sanctions: 0, disbursements: 0 };
    row[key]++;
    sources.set(name, row);
  };
  for (const l of leads) add(l.source, l.createdAt, "leads");
  for (const a of applications) add(a.lead?.source, a.bankLoginAt, "applications");
  for (const s of sanctions) add(s.application.lead?.source, s.sanctionDate, "sanctions");
  for (const d of disbursements) add(d.application.lead?.source, d.disbursedAt, "disbursements");

  return { weekly, sources: [...sources].sort((a, b) => b[1].leads - a[1].leads).map(([name, values]) => ({ name, values })) };
}
