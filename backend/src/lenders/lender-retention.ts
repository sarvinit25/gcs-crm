import type { PrismaService } from "../prisma/prisma.service";

/** How long a switched-off lender stays in the Inactive list before it leaves the CRM. */
export const INACTIVE_DAYS = 15;
export const DAY = 24 * 60 * 60 * 1000;

export const removalDate = (inactiveSince: Date) => new Date(inactiveSince.getTime() + INACTIVE_DAYS * DAY);

const istDay = (d: Date) => Math.floor((d.getTime() + 330 * 60_000) / DAY);

/** Calendar days (India time) until it is removed, so the count always agrees with the date shown beside it. 0 = today. */
export const daysLeft = (inactiveSince: Date, now: Date = new Date()) => Math.min(INACTIVE_DAYS, Math.max(0, istDay(removalDate(inactiveSince)) - istDay(now)));

/** The lenders that loan files, case outcomes or flyers still refer to. These are never deleted, only hidden. */
export async function lendersWithRecords(prisma: PrismaService, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const [files, outcomes, flyers] = await Promise.all([
    prisma.application.findMany({ where: { lenderId: { in: ids } }, select: { lenderId: true }, distinct: ["lenderId"] }),
    prisma.caseOutcome.findMany({ where: { lenderId: { in: ids } }, select: { lenderId: true }, distinct: ["lenderId"] }),
    prisma.lenderOffer.findMany({ where: { appliedLenderId: { in: ids } }, select: { appliedLenderId: true }, distinct: ["appliedLenderId"] }),
  ]);
  const found = [...files.map((r) => r.lenderId), ...outcomes.map((r) => r.lenderId), ...flyers.map((r) => r.appliedLenderId)];
  return new Set(found.filter((id): id is string => Boolean(id)));
}
