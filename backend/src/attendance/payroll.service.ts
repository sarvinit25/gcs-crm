import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { AuditAction, PayoutStatus } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { istParts, ymd } from "../common/date.util";
import { SettingsService } from "../settings/settings.service";
import type { AuthUser } from "../auth/auth.decorators";
import { MonthQuery, PayrollStatusDto, SavePayrollDto } from "./dto/attendance.dto";
import { payrollFigures, type DayStatus } from "./payroll-calc";
import { rupeesInWords } from "../invoices/invoice-calc";
import { cleanSettings, SETTINGS_KEY } from "../invoices/invoices.service";

const n = (v: unknown) => (v == null ? 0 : Number(v));
const r2 = (x: number) => Math.round(x * 100) / 100;

export type ExtraLine = { label: string; kind: "EARNING" | "DEDUCTION"; mode: "AMOUNT" | "PERCENT"; value: number };

/** Reads the saved extra lines and works each one out: a percentage is of the monthly salary. */
export function resolveLines(raw: unknown, base: number): (ExtraLine & { amount: number })[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((l): l is ExtraLine => !!l && typeof l === "object" && typeof (l as ExtraLine).label === "string" && Number.isFinite(Number((l as ExtraLine).value)))
    .map((l) => ({ label: l.label.slice(0, 60), kind: l.kind === "DEDUCTION" ? "DEDUCTION" as const : "EARNING" as const, mode: l.mode === "PERCENT" ? "PERCENT" as const : "AMOUNT" as const, value: Math.max(0, Number(l.value)), amount: r2(l.mode === "PERCENT" ? (base * Math.max(0, Number(l.value))) / 100 : Math.max(0, Number(l.value))) }));
}

/** Payroll: each month's pay worked out from attendance, plus incentives and other deductions the Super Admin adds. */
@Injectable()
export class PayrollService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private settings: SettingsService,
  ) {}

  private paidLeaves() {
    return this.settings.get<number>("attendance.paidLeavesPerMonth");
  }

  private today() {
    return ymd(istParts(new Date()));
  }

  private async marksFor(userIds: string[], { month, year }: MonthQuery) {
    const rows = await this.prisma.attendance.findMany({
      where: { userId: { in: userIds }, date: { gte: new Date(Date.UTC(year, month - 1, 1)), lte: new Date(Date.UTC(year, month, 0)) } },
      select: { userId: true, date: true, status: true },
    });
    const by = new Map<string, Map<string, DayStatus>>();
    for (const r of rows) {
      const m = by.get(r.userId) ?? new Map<string, DayStatus>();
      m.set(r.date.toISOString().slice(0, 10), r.status as DayStatus);
      by.set(r.userId, m);
    }
    return by;
  }

  /** Everyone's month: salary, attendance summary, the saved payslip if any, and what it would come to now. */
  async month(query: MonthQuery) {
    const staff = await this.prisma.user.findMany({
      where: { active: true },
      select: { id: true, name: true, designation: true, monthlySalary: true },
      orderBy: { name: "asc" },
    });
    const [records, marks] = await Promise.all([
      this.prisma.payrollRecord.findMany({ where: { month: query.month, year: query.year } }),
      this.marksFor(staff.map((s) => s.id), query),
    ]);
    const byUser = new Map(records.map((r) => [r.userId, r]));
    const shares = await this.commissionShares(staff.map((s) => s.id), query);
    const today = this.today();
    const monthOver = this.monthOver(query, today);
    const rows = staff.map((s) => {
      const salary = s.monthlySalary == null ? null : n(s.monthlySalary);
      const figures = salary == null ? null : payrollFigures(salary, query.year, query.month, marks.get(s.id) ?? new Map(), today, this.paidLeaves());
      const record = byUser.get(s.id) ?? null;
      // Saved figures that no longer match attendance or salary (a day was marked or changed since).
      const stale = !!record && record.status !== PayoutStatus.PAID && !!figures && (n(record.lossOfPay) !== figures.lossOfPay || n(record.baseSalary) !== salary);
      return {
        stale,
        id: s.id,
        name: s.name,
        designation: s.designation,
        monthlySalary: salary,
        commissionShare: shares.get(s.id) ?? 0,
        figures,
        payroll: record && { ...record, incentives: n(record.incentives), deductions: n(record.deductions), lossOfPay: n(record.lossOfPay), baseSalary: n(record.baseSalary), netPay: n(record.netPay), otherDeductions: n(record.otherCut), lines: resolveLines(record.extraLines, n(record.baseSalary)) },
      };
    });
    const paid = rows.filter((r) => r.payroll?.status === PayoutStatus.PAID);
    return {
      rows,
      monthOver,
      totals: {
        salaries: r2(rows.reduce((t, r) => t + (r.monthlySalary ?? 0), 0)),
        net: r2(rows.reduce((t, r) => t + (r.payroll?.netPay ?? 0), 0)),
        paid: r2(paid.reduce((t, r) => t + (r.payroll?.netPay ?? 0), 0)),
        withoutSalary: rows.filter((r) => r.monthlySalary == null).length,
        unmarkedDays: rows.reduce((t, r) => t + (r.figures?.unmarked ?? 0), 0),
      },
    };
  }

  private monthOver({ month, year }: MonthQuery, today = this.today()) {
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return today > `${year}-${String(month).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
  }

  /** What each person was given as their share of commission on files disbursed in the month, to help set their incentive. */
  private async commissionShares(userIds: string[], { month, year }: MonthQuery) {
    const start = new Date(`${year}-${String(month).padStart(2, "0")}-01T00:00:00+05:30`);
    const end = new Date(Date.UTC(year, month, 1) - 5.5 * 3_600_000);
    const rows = await this.prisma.commissionSplit.findMany({
      where: { userId: { in: userIds }, commission: { disbursement: { disbursedAt: { gte: start, lt: end } } } },
      select: { userId: true, amount: true },
    });
    const out = new Map<string, number>();
    for (const r of rows) if (r.userId) out.set(r.userId, r2((out.get(r.userId) ?? 0) + n(r.amount)));
    return out;
  }

  /** One month's payslip as a document: the person's own, or any person's for an admin. */
  async payslip(id: string, actor: AuthUser) {
    const rec = await this.prisma.payrollRecord.findUnique({ where: { id }, include: { user: { select: { id: true, name: true, designation: true, employeeCode: true, joinedAt: true } } } });
    if (!rec) throw new NotFoundException("Payslip not found");
    if (actor.role !== "ADMIN" && (rec.userId !== actor.id || rec.status !== PayoutStatus.PAID)) throw new NotFoundException("Payslip not found");
    const company = cleanSettings((await this.prisma.setting.findUnique({ where: { key: SETTINGS_KEY } }))?.value);
    const net = n(rec.netPay);
    return {
      id: rec.id, month: rec.month, year: rec.year, status: rec.status, paidAt: rec.paidAt, note: rec.note,
      employee: { name: rec.user.name, designation: rec.user.designation, employeeCode: rec.user.employeeCode, joinedAt: rec.user.joinedAt },
      company: { name: company.companyName, address: company.address, pan: company.pan },
      baseSalary: n(rec.baseSalary), incentives: n(rec.incentives), lossOfPay: n(rec.lossOfPay), otherDeductions: n(rec.otherCut), lines: resolveLines(rec.extraLines, n(rec.baseSalary)),
      netPay: net, payableDays: rec.payableDays == null ? null : n(rec.payableDays), unpaidDays: rec.unpaidDays == null ? null : n(rec.unpaidDays),
      words: rupeesInWords(net),
    };
  }

  async setSalary(userId: string, monthlySalary: number | null, actor: AuthUser, ip?: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, monthlySalary: true } });
    if (!user) throw new NotFoundException("Staff member not found");
    await this.prisma.user.update({ where: { id: userId }, data: { monthlySalary } });
    await this.audit.record({ actor, action: AuditAction.UPDATE, entity: "User", entityId: userId, entityLabel: `${user.name} · monthly salary`, changes: { monthlySalary: { from: user.monthlySalary?.toString() ?? null, to: monthlySalary } }, ip });
    return { id: userId, monthlySalary };
  }

  /** Works out one person's payslip from attendance and saves it. A paid month is locked: reopen it first. */
  private async compute(userId: string, query: MonthQuery, extra: { incentives?: number; otherDeductions?: number; note?: string | null; lines?: ExtraLine[] }, actor: AuthUser, ip?: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, monthlySalary: true } });
    if (!user) throw new NotFoundException("Staff member not found");
    if (user.monthlySalary == null) throw new BadRequestException(`Set ${user.name}'s monthly salary first`);
    const key = { userId_month_year: { userId, month: query.month, year: query.year } };
    const before = await this.prisma.payrollRecord.findUnique({ where: key });
    if (before?.status === PayoutStatus.PAID) throw new BadRequestException("This month is already paid. Reopen it to change it");

    const marks = (await this.marksFor([userId], query)).get(userId) ?? new Map();
    const base = n(user.monthlySalary);
    const f = payrollFigures(base, query.year, query.month, marks, this.today(), this.paidLeaves());
    const incentives = extra.incentives ?? n(before?.incentives);
    const other = extra.otherDeductions ?? n(before?.otherCut);
    const lines = resolveLines(extra.lines ?? before?.extraLines, base);
    const extraEarn = r2(lines.filter((l) => l.kind === "EARNING").reduce((t, l) => t + l.amount, 0));
    const extraCut = r2(lines.filter((l) => l.kind === "DEDUCTION").reduce((t, l) => t + l.amount, 0));
    const deductions = r2(f.lossOfPay + other + extraCut);
    const netPay = r2(base + incentives + extraEarn - deductions);
    if (netPay < 0) throw new BadRequestException("Deductions are more than the salary and incentives");
    const data = { baseSalary: base, incentives, deductions, otherCut: other, extraLines: lines.map(({ amount: _a, ...l }) => l), lossOfPay: f.lossOfPay, netPay, payableDays: f.payableDays, unpaidDays: f.unpaidDays, note: extra.note === undefined ? (before?.note ?? null) : extra.note || null };
    const record = await this.prisma.payrollRecord.upsert({ where: key, create: { userId, month: query.month, year: query.year, ...data }, update: data });
    if (!before || n(before.netPay) !== netPay) {
      await this.audit.record({ actor, action: before ? AuditAction.UPDATE : AuditAction.CREATE, entity: "Payroll", entityId: record.id, entityLabel: `${user.name} · ${query.month}/${query.year}`, changes: { netPay: { from: before?.netPay?.toString() ?? null, to: netPay } }, ip });
    }
    return record;
  }

  save(dto: SavePayrollDto, actor: AuthUser, ip?: string) {
    return this.compute(dto.userId, dto, { incentives: dto.incentives, otherDeductions: dto.otherDeductions, note: dto.note, lines: dto.lines }, actor, ip);
  }

  /** Works out everyone with a salary set, leaving paid months and each person's incentives and other deductions as they are. */
  async generate(query: MonthQuery, actor: AuthUser, ip?: string) {
    const staff = await this.prisma.user.findMany({ where: { active: true, monthlySalary: { not: null } }, select: { id: true } });
    let done = 0;
    let skipped = 0;
    for (const s of staff) {
      try {
        await this.compute(s.id, query, {}, actor, ip);
        done++;
      } catch {
        skipped++;
      }
    }
    return { done, skipped };
  }

  async setStatus(id: string, dto: PayrollStatusDto, actor: AuthUser, ip?: string) {
    const before = await this.prisma.payrollRecord.findUnique({ where: { id }, include: { user: { select: { name: true } } } });
    if (!before) throw new NotFoundException("Payroll record not found");
    if (dto.status === PayoutStatus.PAID && !this.monthOver(before)) throw new BadRequestException("This month is not over yet, so the pay is not final. Mark it paid after the last day");
    const record = await this.prisma.payrollRecord.update({ where: { id }, data: { status: dto.status, paidAt: dto.status === PayoutStatus.PAID ? (dto.paidAt ?? new Date()) : null } });
    await this.audit.record({ actor, action: AuditAction.UPDATE, entity: "Payroll", entityId: id, entityLabel: `${before.user.name} · ${before.month}/${before.year}`, changes: { status: { from: before.status, to: dto.status } }, ip });
    return record;
  }

  /** The signed-in person's own payslips, once paid. */
  async mine(user: AuthUser) {
    const rows = await this.prisma.payrollRecord.findMany({ where: { userId: user.id, status: PayoutStatus.PAID }, orderBy: [{ year: "desc" }, { month: "desc" }], take: 24 });
    return rows.map((r) => ({ id: r.id, month: r.month, year: r.year, baseSalary: n(r.baseSalary), incentives: n(r.incentives), lossOfPay: n(r.lossOfPay), otherDeductions: n(r.otherCut), lines: resolveLines(r.extraLines, n(r.baseSalary)), netPay: n(r.netPay), payableDays: r.payableDays == null ? null : n(r.payableDays), unpaidDays: r.unpaidDays == null ? null : n(r.unpaidDays), paidAt: r.paidAt, note: r.note }));
  }
}
