import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { AuditAction } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { DAY, INACTIVE_DAYS, lendersWithRecords } from "./lender-retention";

/**
 * Clears out lenders that have been switched off for 15 days. One that nothing refers to is deleted together with its
 * loan-type policies, people, codes and branches. One that loan files, outcomes or flyers refer to is kept, and hidden.
 */
@Injectable()
export class LenderRetentionService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger("LenderRetention");
  private timer?: NodeJS.Timeout;

  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
  ) {}

  onModuleInit() {
    // Tests drive tick() themselves with a clock they control.
    if (process.env.NODE_ENV === "test") return;
    this.timer = setInterval(() => void this.tick().catch((e: Error) => this.log.error(e.message)), 60 * 60_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(now: Date = new Date()): Promise<{ deleted: number; hidden: number }> {
    // A lender switched off by some other route (an import, a script) starts its 15 days now.
    await this.prisma.lender.updateMany({ where: { active: false, inactiveSince: null, hiddenAt: null }, data: { inactiveSince: now } });
    const due = await this.prisma.lender.findMany({
      where: { active: false, hiddenAt: null, inactiveSince: { lte: new Date(now.getTime() - INACTIVE_DAYS * DAY) } },
      select: { id: true, name: true, _count: { select: { policies: true, contacts: true, codes: true, branches: true } } },
    });
    const kept = await lendersWithRecords(this.prisma, due.map((l) => l.id));
    const done = { deleted: 0, hidden: 0 };
    for (const l of due) {
      // The conditions are checked again in the same statement: a lender switched back on a moment ago is left alone.
      const still = { id: l.id, active: false, hiddenAt: null };
      const keep = kept.has(l.id);
      const { count } = keep
        ? await this.prisma.lender.updateMany({ where: still, data: { hiddenAt: now, isPublic: false } })
        : await this.prisma.lender.deleteMany({ where: { ...still, applications: { none: {} } } });
      if (!count) continue;
      done[keep ? "hidden" : "deleted"] += 1;
      await this.audit.record({
        actor: { name: "System" },
        action: keep ? AuditAction.UPDATE : AuditAction.DELETE,
        entity: "Lender",
        entityId: l.id,
        entityLabel: `${l.name}: ${keep ? "hidden" : "deleted"} after ${INACTIVE_DAYS} days inactive`,
        changes: keep ? undefined : Object.fromEntries(Object.entries(l._count).map(([k, n]) => [k, { from: n, to: 0 }])),
      });
    }
    if (done.deleted || done.hidden) this.log.log(`Inactive lenders: ${done.deleted} deleted, ${done.hidden} hidden`);
    return done;
  }
}
