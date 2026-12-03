import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { AttendanceStatus, AuditAction } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { SettingsService } from "../settings/settings.service";
import { istParts, ymd } from "../common/date.util";
import type { AuthUser } from "../auth/auth.decorators";
import { analyseDay, hhmm, istMinuteOfDay, istTimeToDate, type Rules } from "./attendance-analysis";
import {
  MarkAttendanceDto,
  MonthQuery,
  TimesDto,
} from "./dto/attendance.dto";

/** Today's India date (YYYY-MM-DD) and minutes since local midnight. */
function istNow(now = new Date()) {
  const p = istParts(now);
  const shifted = new Date(now.getTime() + 330 * 60_000);
  return { dateStr: ymd(p), minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes() };
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Days counted as worked when tallying a month. */
const WORKED = new Set<AttendanceStatus>([AttendanceStatus.PRESENT, AttendanceStatus.HALF_DAY]);

const monthRange = ({ month, year }: MonthQuery) => ({
  // Month is 1-indexed from the caller; Date wants 0-indexed.
  from: new Date(Date.UTC(year, month - 1, 1)),
  to: new Date(Date.UTC(year, month, 0, 23, 59, 59)),
});

@Injectable()
export class AttendanceService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private settings: SettingsService,
  ) {}

  /** The working-day rules from Settings, for the timing analysis. */
  rules(): Rules {
    return {
      workStart: this.settings.get<string>("attendance.workStart"),
      workEnd: this.settings.get<string>("attendance.workEnd"),
      graceMinutes: this.settings.get<number>("attendance.graceMinutes"),
      fullDayHours: this.settings.get<number>("attendance.fullDayHours"),
    };
  }

  /** The signed-in user's record for today, plus the rules the punch card needs. */
  async today(user: AuthUser) {
    const { dateStr } = istNow();
    const record = await this.prisma.attendance.findUnique({
      where: { userId_date: { userId: user.id, date: new Date(dateStr) } },
    });
    return {
      date: dateStr,
      selfCheckIn: this.settings.get<boolean>("attendance.selfCheckIn"),
      halfDayCutoff: this.settings.get<string>("attendance.halfDayCutoff"),
      workStart: this.settings.get<string>("attendance.workStart"),
      status: record?.status ?? null,
      checkInAt: record?.checkInAt ?? null,
      checkOutAt: record?.checkOutAt ?? null,
    };
  }

  async checkIn(user: AuthUser, ip?: string) {
    if (!this.settings.get<boolean>("attendance.selfCheckIn")) {
      throw new BadRequestException("Self check-in is turned off — ask an admin to mark your attendance");
    }
    const { dateStr, minutes } = istNow();
    const day = new Date(dateStr);
    const existing = await this.prisma.attendance.findUnique({
      where: { userId_date: { userId: user.id, date: day } },
    });
    if (existing?.checkInAt) throw new BadRequestException("You have already checked in today");
    // An admin may have pre-marked leave/holiday; don't silently overturn that.
    if (existing && (existing.status === AttendanceStatus.LEAVE || existing.status === AttendanceStatus.HOLIDAY)) {
      throw new BadRequestException(`Today is marked as ${existing.status.toLowerCase().replace("_", " ")}`);
    }

    const late = minutes > toMinutes(this.settings.get<string>("attendance.halfDayCutoff"));
    const status = late ? AttendanceStatus.HALF_DAY : AttendanceStatus.PRESENT;
    const record = await this.prisma.attendance.upsert({
      where: { userId_date: { userId: user.id, date: day } },
      create: { userId: user.id, date: day, status, checkInAt: new Date() },
      update: { status, checkInAt: new Date() },
    });

    await this.audit.record({
      actor: user,
      action: existing ? AuditAction.UPDATE : AuditAction.CREATE,
      entity: "Attendance",
      entityId: record.id,
      entityLabel: `${user.name} · ${dateStr}`,
      changes: { status: { from: existing?.status ?? null, to: status }, checkIn: { from: null, to: `${hhmm(minutes)} (self)` } },
      ip,
    });
    return this.today(user);
  }

  async checkOut(user: AuthUser, ip?: string) {
    const { dateStr } = istNow();
    const day = new Date(dateStr);
    const existing = await this.prisma.attendance.findUnique({
      where: { userId_date: { userId: user.id, date: day } },
    });
    if (!existing?.checkInAt) throw new BadRequestException("Check in first");
    if (existing.checkOutAt) throw new BadRequestException("You have already checked out today");

    await this.prisma.attendance.update({
      where: { id: existing.id },
      data: { checkOutAt: new Date() },
    });
    await this.audit.record({
      actor: user,
      action: AuditAction.UPDATE,
      entity: "Attendance",
      entityId: existing.id,
      entityLabel: `${user.name} · ${dateStr}`,
      changes: { checkOut: { from: null, to: `${hhmm(istMinuteOfDay(new Date()))} (self)` } },
      ip,
    });
    return this.today(user);
  }

  /** Every active staff member with their marks for the month, for the grid. */
  async month(query: MonthQuery) {
    const { from, to } = monthRange(query);
    const rules = this.rules();
    const paidLeavesPerMonth = this.settings.get<number>("attendance.paidLeavesPerMonth");

    const [staff, marks] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where: { active: true },
        select: { id: true, name: true, designation: true, role: true },
        orderBy: { name: "asc" },
      }),
      this.prisma.attendance.findMany({
        where: { date: { gte: from, lte: to } },
        orderBy: { date: "asc" },
      }),
    ]);

    const byUser = new Map<string, typeof marks>();
    for (const mark of marks) {
      const list = byUser.get(mark.userId) ?? [];
      list.push(mark);
      byUser.set(mark.userId, list);
    }

    return {
      month: query.month,
      year: query.year,
      // Earliest year worth offering in the picker — the year the firm was founded.
      firstYear: Math.min(this.settings.get<number>("org.establishedYear") || query.year, query.year),
      daysInMonth: new Date(Date.UTC(query.year, query.month, 0)).getUTCDate(),
      paidLeavesPerMonth,
      rules,
      staff: staff.map((s) => {
        const own = byUser.get(s.id) ?? [];
        const days = own.map((m) => ({ m, a: analyseDay(m, rules) }));
        const timed = days.filter((d) => d.a.inMin !== null);
        const withOut = days.filter((d) => d.a.outMin !== null);
        const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((t, x) => t + x, 0) / xs.length) : null);
        const leave = own.filter((m) => m.status === AttendanceStatus.LEAVE).length;
        return {
          ...s,
          days: days.map(({ m, a }) => ({
            date: m.date.toISOString().slice(0, 10),
            status: m.status,
            note: m.note,
            checkInAt: m.checkInAt,
            checkOutAt: m.checkOutAt,
            workedMin: a.workedMin,
            lateMin: a.lateMin,
            earlyOutMin: a.earlyOutMin,
            short: a.short,
          })),
          timing: {
            lateDays: days.filter((d) => d.a.lateMin > 0).length,
            earlyOutDays: days.filter((d) => d.a.earlyOutMin > 0).length,
            shortDays: days.filter((d) => d.a.short).length,
            totalMin: days.reduce((t, d) => t + (d.a.workedMin ?? 0), 0),
            avgInMin: avg(timed.map((d) => d.a.inMin!)),
            avgOutMin: avg(withOut.map((d) => d.a.outMin!)),
            noCheckOutDays: days.filter((d) => d.m.checkInAt && !d.m.checkOutAt).length,
          },
          paidLeaveUsed: Math.min(leave, paidLeavesPerMonth),
          unpaidLeave: Math.max(0, leave - paidLeavesPerMonth),
          present: own.filter((m) => m.status === AttendanceStatus.PRESENT).length,
          halfDays: own.filter((m) => m.status === AttendanceStatus.HALF_DAY).length,
          leave: own.filter((m) => m.status === AttendanceStatus.LEAVE).length,
          absent: own.filter((m) => m.status === AttendanceStatus.ABSENT).length,
          worked: own.filter((m) => WORKED.has(m.status)).length,
        };
      }),
    };
  }

  /** One mark per person per day, so setting it again just overwrites. */
  async mark(dto: MarkAttendanceDto, actor: AuthUser, ip?: string) {
    const date = new Date(dto.date);
    if (Number.isNaN(date.getTime())) throw new BadRequestException("Invalid date");

    // Attendance is a record of what happened, not a roster of intentions.
    if (date.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
      throw new BadRequestException("Attendance cannot be marked for a future date");
    }

    const user = await this.prisma.user.findUnique({
      where: { id: dto.userId },
      select: { id: true, name: true },
    });
    if (!user) throw new NotFoundException("Staff member not found");

    const day = new Date(date.toISOString().slice(0, 10));
    const existing = await this.prisma.attendance.findUnique({
      where: { userId_date: { userId: dto.userId, date: day } },
    });

    const record = await this.prisma.attendance.upsert({
      where: { userId_date: { userId: dto.userId, date: day } },
      create: { userId: dto.userId, date: day, status: dto.status, note: dto.note },
      update: { status: dto.status, note: dto.note },
    });

    // Only log real changes — marking a whole month would otherwise flood the trail.
    if (existing?.status !== dto.status) {
      await this.audit.record({
        actor,
        action: existing ? AuditAction.UPDATE : AuditAction.CREATE,
        entity: "Attendance",
        entityId: record.id,
        entityLabel: `${user.name} · ${day.toISOString().slice(0, 10)}`,
        changes: { status: { from: existing?.status ?? null, to: dto.status } },
        ip,
      });
    }

    return record;
  }

  /** Marks every unmarked active staff member present for a day. */
  bulkPresent(dateInput: string, actor: AuthUser, ip?: string) {
    return this.bulkMark(dateInput, AttendanceStatus.PRESENT, actor, ip);
  }

  /**
   * Marks every active staff member who has no mark yet for a day (all present, a holiday, a week off...). A mark someone
   * already set by hand is never overwritten.
   */
  async bulkMark(dateInput: string, status: AttendanceStatus, actor: AuthUser, ip?: string) {
    const day = new Date(new Date(dateInput).toISOString().slice(0, 10));
    if (day.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
      throw new BadRequestException("Attendance cannot be marked for a future date");
    }

    const staff = await this.prisma.user.findMany({
      where: { active: true },
      select: { id: true },
    });
    const already = await this.prisma.attendance.findMany({
      where: { date: day },
      select: { userId: true },
    });
    const marked = new Set(already.map((a) => a.userId));
    // Never overwrite a mark someone already set by hand.
    const missing = staff.filter((s) => !marked.has(s.id));

    if (missing.length) {
      await this.prisma.attendance.createMany({
        data: missing.map((s) => ({
          userId: s.id,
          date: day,
          status,
        })),
      });

      await this.audit.record({
        actor,
        action: AuditAction.CREATE,
        entity: "Attendance",
        entityId: day.toISOString().slice(0, 10),
        entityLabel: `Bulk ${status.toLowerCase().replace("_", " ")} · ${day.toISOString().slice(0, 10)}`,
        changes: { marked: { from: null, to: missing.length } },
        ip,
      });
    }

    return { marked: missing.length, skipped: marked.size };
  }

  /**
   * Corrects the clock times on one day: a check-out entered too early, a forgotten check-in, a wrong time.
   * A time left out is kept, and null clears it (clearing the check-out lets the person check out again).
   * The status follows the check-in time (late is a half day) unless a status is given or the day was marked by hand as something else.
   */
  async setTimes(dto: TimesDto, actor: AuthUser, ip?: string) {
    const dateStr = new Date(dto.date).toISOString().slice(0, 10);
    if (Number.isNaN(new Date(dateStr).getTime())) throw new BadRequestException("Invalid date");
    if (dateStr > istNow().dateStr) throw new BadRequestException("Times cannot be set for a future date");
    const user = await this.prisma.user.findUnique({ where: { id: dto.userId }, select: { id: true, name: true } });
    if (!user) throw new NotFoundException("Staff member not found");
    const day = new Date(dateStr);
    const before = await this.prisma.attendance.findUnique({ where: { userId_date: { userId: dto.userId, date: day } } });

    const pick = (given: string | null | undefined, current: Date | null | undefined) => (given === undefined ? (current ?? null) : given === null ? null : istTimeToDate(dateStr, given));
    const checkInAt = pick(dto.checkIn, before?.checkInAt);
    const checkOutAt = pick(dto.checkOut, before?.checkOutAt);
    if (checkOutAt && !checkInAt) throw new BadRequestException("Set a check-in time before a check-out time");
    if (checkInAt && checkOutAt && checkOutAt <= checkInAt) throw new BadRequestException("The check-out time must be after the check-in time");

    const cutoff = this.settings.get<string>("attendance.halfDayCutoff");
    const derived = checkInAt && istMinuteOfDay(checkInAt) > toMinutes(cutoff) ? AttendanceStatus.HALF_DAY : AttendanceStatus.PRESENT;
    const inChanged = dto.checkIn !== undefined && checkInAt?.getTime() !== before?.checkInAt?.getTime();
    const status = dto.status ?? (!before ? derived : checkInAt && inChanged && (before.status === AttendanceStatus.PRESENT || before.status === AttendanceStatus.HALF_DAY) ? derived : before.status);
    const note = dto.note !== undefined ? dto.note || null : (before?.note ?? null);

    const record = await this.prisma.attendance.upsert({
      where: { userId_date: { userId: dto.userId, date: day } },
      create: { userId: dto.userId, date: day, status, note, checkInAt, checkOutAt },
      update: { status, note, checkInAt, checkOutAt },
    });

    const t = (d: Date | null | undefined) => (d ? hhmm(istMinuteOfDay(d)) : null);
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    if (t(before?.checkInAt) !== t(checkInAt)) changes.checkIn = { from: t(before?.checkInAt), to: t(checkInAt) };
    if (t(before?.checkOutAt) !== t(checkOutAt)) changes.checkOut = { from: t(before?.checkOutAt), to: t(checkOutAt) };
    if (before?.status !== status) changes.status = { from: before?.status ?? null, to: status };
    if (Object.keys(changes).length) {
      await this.audit.record({ actor, action: before ? AuditAction.UPDATE : AuditAction.CREATE, entity: "Attendance", entityId: record.id, entityLabel: `${user.name} · ${dateStr} (times edited)`, changes, ip });
    }
    return { ...record, ...analyseDay(record, this.rules()) };
  }

  /** Paid leave used and left this month, for the person asking. Leave in excess of the allowance is unpaid. */
  async leaveBalance(user: AuthUser) {
    const { dateStr } = istNow();
    const [y, m] = dateStr.split("-").map(Number) as [number, number];
    const allowance = this.settings.get<number>("attendance.paidLeavesPerMonth");
    const used = await this.prisma.attendance.count({ where: { userId: user.id, status: AttendanceStatus.LEAVE, date: { gte: new Date(Date.UTC(y, m - 1, 1)), lte: new Date(Date.UTC(y, m, 0)) } } });
    return { month: m, year: y, allowance, used, left: Math.max(0, allowance - used), unpaid: Math.max(0, used - allowance) };
  }
}
