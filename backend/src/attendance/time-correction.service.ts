import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { AuditAction, LeaveStatus } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { istParts, ymd } from "../common/date.util";
import type { AuthUser } from "../auth/auth.decorators";
import { AttendanceService } from "./attendance.service";

const DAY = 86_400_000;
/** A correction can be asked for today or up to a few days back. */
const BACK_DAYS = 3;
const iso = (d: Date) => d.toISOString().slice(0, 10);

@Injectable()
export class TimeCorrectionService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private attendance: AttendanceService,
  ) {}

  /** A staff member asks for the times of a day to be set right. It waits for the Super Admin. */
  async request(user: AuthUser, dto: { date?: string; from: string; to: string; reason: string }, ip?: string) {
    const today = ymd(istParts(new Date()));
    const date = dto.date ? dto.date.slice(0, 10) : today;
    if (date > today) throw new BadRequestException("A correction cannot be asked for a future day");
    const earliest = iso(new Date(new Date(`${today}T00:00:00.000Z`).getTime() - BACK_DAYS * DAY));
    if (date < earliest) throw new BadRequestException(`A correction can be asked for from ${BACK_DAYS} days back at most: ask the Super Admin to edit older days`);
    if (dto.to <= dto.from) throw new BadRequestException("The “to” time must be after the “from” time");
    const waiting = await this.prisma.timeCorrectionRequest.findFirst({ where: { userId: user.id, date: new Date(date), status: LeaveStatus.PENDING }, select: { id: true } });
    if (waiting) throw new BadRequestException("You already have a correction waiting for that day");
    const row = await this.prisma.timeCorrectionRequest.create({ data: { userId: user.id, date: new Date(date), fromTime: dto.from, toTime: dto.to, reason: dto.reason.trim() } });
    await this.audit.record({ actor: user, action: AuditAction.CREATE, entity: "TimeCorrectionRequest", entityId: row.id, entityLabel: `${user.name} · times ${date} ${dto.from}–${dto.to}`, changes: { status: { from: null, to: "PENDING" } }, ip });
    return row;
  }

  mine(user: AuthUser) {
    return this.prisma.timeCorrectionRequest.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 20, include: { decidedBy: { select: { name: true } } } });
  }

  /** The staff member takes back a request that is still waiting. */
  async cancel(user: AuthUser, id: string) {
    const row = await this.prisma.timeCorrectionRequest.findFirst({ where: { id, userId: user.id } });
    if (!row) throw new NotFoundException("Request not found");
    if (row.status !== LeaveStatus.PENDING) throw new BadRequestException("Only a request that is still waiting can be taken back");
    return this.prisma.timeCorrectionRequest.update({ where: { id }, data: { status: LeaveStatus.CANCELLED } });
  }

  /** What the Super Admin sees: those waiting first, then the recent decisions. */
  async queue() {
    const include = { user: { select: { id: true, name: true, designation: true } }, decidedBy: { select: { name: true } } };
    const [pending, recent] = await Promise.all([
      this.prisma.timeCorrectionRequest.findMany({ where: { status: LeaveStatus.PENDING }, orderBy: { createdAt: "asc" }, include }),
      this.prisma.timeCorrectionRequest.findMany({ where: { status: { in: [LeaveStatus.APPROVED, LeaveStatus.REJECTED] } }, orderBy: { decidedAt: "desc" }, take: 20, include }),
    ]);
    return { pending, recent };
  }

  pendingCount() {
    return this.prisma.timeCorrectionRequest.count({ where: { status: LeaveStatus.PENDING } });
  }

  /** The Super Admin approves (the times are set on that day) or rejects (nothing changes). */
  async decide(actor: AuthUser, id: string, decision: "APPROVE" | "REJECT", note: string | undefined, ip?: string) {
    const row = await this.prisma.timeCorrectionRequest.findUnique({ where: { id }, include: { user: { select: { id: true, name: true } } } });
    if (!row) throw new NotFoundException("Request not found");
    if (row.status !== LeaveStatus.PENDING) throw new BadRequestException(`This request was already ${row.status.toLowerCase()}`);
    if (decision === "APPROVE") {
      await this.attendance.setTimes({ userId: row.userId, date: iso(row.date), checkIn: row.fromTime, checkOut: row.toTime }, actor, ip);
    }
    const status = decision === "APPROVE" ? LeaveStatus.APPROVED : LeaveStatus.REJECTED;
    const saved = await this.prisma.timeCorrectionRequest.update({ where: { id }, data: { status, decidedById: actor.id, decidedAt: new Date(), decisionNote: note?.trim() || null } });
    await this.audit.record({ actor, action: AuditAction.UPDATE, entity: "TimeCorrectionRequest", entityId: id, entityLabel: `${row.user.name} · times ${iso(row.date)} ${row.fromTime}–${row.toTime}`, changes: { status: { from: "PENDING", to: status } }, ip });
    return saved;
  }
}
