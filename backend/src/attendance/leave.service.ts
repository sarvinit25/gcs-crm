import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { AttendanceStatus, AuditAction, LeaveStatus } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { istParts, ymd } from "../common/date.util";
import type { AuthUser } from "../auth/auth.decorators";

const DAY = 86_400_000;
/** A leave can be asked for up to a few days back (a sick day found out late) and up to four months ahead. */
const BACK_DAYS = 7;
const AHEAD_DAYS = 120;

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Every calendar day from one date to another, both included (dates as YYYY-MM-DD). */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = new Date(`${from}T00:00:00.000Z`).getTime(); t <= new Date(`${to}T00:00:00.000Z`).getTime(); t += DAY) out.push(iso(new Date(t)));
  return out;
}

/** The days a leave takes: Sundays are the week off, so they are not leave. */
export const leaveDays = (from: string, to: string) => daysBetween(from, to).filter((d) => new Date(`${d}T00:00:00.000Z`).getUTCDay() !== 0);

@Injectable()
export class LeaveService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
  ) {}

  private today() {
    return ymd(istParts(new Date()));
  }

  /** An employee asks for leave. It waits for the Super Admin. */
  async request(user: AuthUser, dto: { from: string; to: string; reason: string }, ip?: string) {
    const from = dto.from.slice(0, 10);
    const to = dto.to.slice(0, 10);
    const today = this.today();
    if (to < from) throw new BadRequestException("The last day cannot be before the first day");
    const earliest = iso(new Date(new Date(`${today}T00:00:00.000Z`).getTime() - BACK_DAYS * DAY));
    const latest = iso(new Date(new Date(`${today}T00:00:00.000Z`).getTime() + AHEAD_DAYS * DAY));
    if (from < earliest) throw new BadRequestException(`Leave can be asked for from ${BACK_DAYS} days back at most: ask the Super Admin to mark older days`);
    if (to > latest) throw new BadRequestException("Leave can be asked for up to four months ahead");
    if (!leaveDays(from, to).length) throw new BadRequestException("Those days are all Sundays: nothing to ask for");
    const clash = await this.prisma.leaveRequest.findFirst({
      where: { userId: user.id, status: { in: [LeaveStatus.PENDING, LeaveStatus.APPROVED] }, fromDate: { lte: new Date(to) }, toDate: { gte: new Date(from) } },
      select: { fromDate: true, toDate: true, status: true },
    });
    if (clash) throw new BadRequestException(`You already have ${clash.status === LeaveStatus.PENDING ? "a request waiting" : "an approved leave"} for ${iso(clash.fromDate)} to ${iso(clash.toDate)}`);
    const row = await this.prisma.leaveRequest.create({ data: { userId: user.id, fromDate: new Date(from), toDate: new Date(to), reason: dto.reason.trim() } });
    await this.audit.record({ actor: user, action: AuditAction.CREATE, entity: "LeaveRequest", entityId: row.id, entityLabel: `${user.name} · leave ${from} to ${to}`, changes: { status: { from: null, to: "PENDING" } }, ip });
    return row;
  }

  mine(user: AuthUser) {
    return this.prisma.leaveRequest.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 30, include: { decidedBy: { select: { name: true } } } });
  }

  /** The employee takes back a request that is still waiting. */
  async cancel(user: AuthUser, id: string) {
    const row = await this.prisma.leaveRequest.findFirst({ where: { id, userId: user.id } });
    if (!row) throw new NotFoundException("Leave request not found");
    if (row.status !== LeaveStatus.PENDING) throw new BadRequestException("Only a request that is still waiting can be taken back");
    return this.prisma.leaveRequest.update({ where: { id }, data: { status: LeaveStatus.CANCELLED } });
  }

  /** What the Super Admin sees: those waiting first, then the recent decisions. */
  async queue() {
    const include = { user: { select: { id: true, name: true, designation: true } }, decidedBy: { select: { name: true } } };
    const [pending, recent] = await Promise.all([
      this.prisma.leaveRequest.findMany({ where: { status: LeaveStatus.PENDING }, orderBy: { createdAt: "asc" }, include }),
      this.prisma.leaveRequest.findMany({ where: { status: { in: [LeaveStatus.APPROVED, LeaveStatus.REJECTED] } }, orderBy: { decidedAt: "desc" }, take: 30, include }),
    ]);
    return { pending, recent };
  }

  pendingCount() {
    return this.prisma.leaveRequest.count({ where: { status: LeaveStatus.PENDING } });
  }

  /**
   * The Super Admin approves or rejects. Approving marks each day of the leave in the attendance grid (Sundays are skipped, and a day the
   * person already worked or that is marked as a holiday is left alone). Nothing is marked on a rejection.
   */
  async decide(actor: AuthUser, id: string, decision: "APPROVE" | "REJECT", note: string | undefined, ip?: string) {
    const row = await this.prisma.leaveRequest.findUnique({ where: { id }, include: { user: { select: { id: true, name: true } } } });
    if (!row) throw new NotFoundException("Leave request not found");
    if (row.status !== LeaveStatus.PENDING) throw new BadRequestException(`This request was already ${row.status.toLowerCase()}`);

    let marked = 0;
    let skipped = 0;
    if (decision === "APPROVE") {
      for (const d of leaveDays(iso(row.fromDate), iso(row.toDate))) {
        const date = new Date(d);
        const existing = await this.prisma.attendance.findUnique({ where: { userId_date: { userId: row.userId, date } }, select: { status: true, checkInAt: true } });
        const worked = existing && (existing.status === AttendanceStatus.HOLIDAY || existing.status === AttendanceStatus.PRESENT || existing.status === AttendanceStatus.HALF_DAY || existing.checkInAt);
        if (worked) {
          skipped++;
          continue;
        }
        await this.prisma.attendance.upsert({
          where: { userId_date: { userId: row.userId, date } },
          create: { userId: row.userId, date, status: AttendanceStatus.LEAVE, note: `Leave approved: ${row.reason}`.slice(0, 200) },
          update: { status: AttendanceStatus.LEAVE, note: `Leave approved: ${row.reason}`.slice(0, 200) },
        });
        marked++;
      }
    }
    const status = decision === "APPROVE" ? LeaveStatus.APPROVED : LeaveStatus.REJECTED;
    const saved = await this.prisma.leaveRequest.update({
      where: { id },
      data: { status, decidedById: actor.id, decidedAt: new Date(), decisionNote: note?.trim() || null, daysMarked: marked },
    });
    await this.audit.record({
      actor,
      action: AuditAction.UPDATE,
      entity: "LeaveRequest",
      entityId: id,
      entityLabel: `${row.user.name} · leave ${iso(row.fromDate)} to ${iso(row.toDate)}`,
      changes: { status: { from: "PENDING", to: status }, ...(decision === "APPROVE" && { daysMarked: { from: 0, to: marked } }) },
      ip,
    });
    return { ...saved, marked, skipped };
  }
}
