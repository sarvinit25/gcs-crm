import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { ApplicationStatus, AuditAction, LeadStatus, Prisma, Role } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { LoginLockService } from "../security/login-lock.service";
import { AuthService } from "../auth/auth.service";
import { AuditService, diff } from "../audit/audit.service";
import { SettingsService } from "../settings/settings.service";
import type { AuthUser } from "../auth/auth.decorators";
import { CreateUserDto, UpdateUserDto } from "./dto/team.dto";
import { istToday } from "../common/date.util";
import { MailService } from "../alerts/mail.service";
import { welcomeEmail } from "./welcome-email";

const PUBLIC_FIELDS = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  designation: true,
  active: true,
  createdAt: true,
  employeeCode: true,
  dateOfBirth: true,
  joinedAt: true,
  commissionPercent: true,
  reportsToId: true,
  reportsTo: { select: { id: true, name: true } },
  team: { select: { id: true, name: true } },
  totpEnabledAt: true,
  takesNewLeads: true,
  riaFiles: true,
  leadView: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class TeamService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private settings: SettingsService,
    private locks: LoginLockService,
    private mail: MailService,
  ) {}

  private assertPasswordPolicy(password: string) {
    const min = this.settings.get<number>("security.minPasswordLength");
    if (password.length < min) {
      throw new BadRequestException(`Password must be at least ${min} characters`);
    }
  }

  /** Assignment dropdowns need this, so any signed-in user may read it. */
  findAssignable() {
    return this.prisma.user.findMany({
      where: { active: true },
      select: { id: true, name: true, role: true, designation: true },
      orderBy: { name: "asc" },
    });
  }

  /** Leads and files still being worked: a converted or lost lead, a disbursed, rejected or withdrawn file, and anything archived is finished. */
  private static readonly OPEN_LEAD = { status: { notIn: [LeadStatus.CONVERTED, LeadStatus.LOST] }, archivedAt: null } satisfies Prisma.LeadWhereInput;
  private static readonly OPEN_APP = { status: { notIn: [ApplicationStatus.DISBURSED, ApplicationStatus.REJECTED, ApplicationStatus.WITHDRAWN] }, archivedAt: null } satisfies Prisma.ApplicationWhereInput;

  /** What each person is holding right now: open leads, open files, active partners they look after, teams they lead. */
  private async workloads() {
    const [leads, apps, partners, teams] = await Promise.all([
      this.prisma.lead.groupBy({ by: ["assignedOfficerId"], where: { ...TeamService.OPEN_LEAD, assignedOfficerId: { not: null } }, _count: { _all: true }, orderBy: { assignedOfficerId: "asc" } }),
      this.prisma.application.groupBy({ by: ["ownerId"], where: { ...TeamService.OPEN_APP, ownerId: { not: null } }, _count: { _all: true }, orderBy: { ownerId: "asc" } }),
      this.prisma.sourcingPartner.groupBy({ by: ["managerId"], where: { active: true, managerId: { not: null } }, _count: { _all: true }, orderBy: { managerId: "asc" } }),
      this.prisma.team.groupBy({ by: ["leadId"], where: { active: true, leadId: { not: null } }, _count: { _all: true }, orderBy: { leadId: "asc" } }),
    ]);
    const m = (rows: { _count: { _all: number } }[], key: string) => new Map(rows.map((r) => [(r as unknown as Record<string, string>)[key], r._count._all]));
    return { leads: m(leads, "assignedOfficerId"), apps: m(apps, "ownerId"), partners: m(partners, "managerId"), teams: m(teams, "leadId") };
  }

  async findAll(includeInactive: boolean) {
    const [rows, w] = await Promise.all([
      this.prisma.user.findMany({
        where: includeInactive ? {} : { active: true },
        select: PUBLIC_FIELDS,
        orderBy: [{ active: "desc" }, { name: "asc" }],
      }),
      this.workloads(),
    ]);
    return rows.map((u) => ({ ...u, workload: { openLeads: w.leads.get(u.id) ?? 0, openApplications: w.apps.get(u.id) ?? 0, partners: w.partners.get(u.id) ?? 0, teamsLed: w.teams.get(u.id) ?? 0 } }));
  }

  /**
   * Moves everything a person is holding to someone else: open leads, open files, the partners they look after and the teams
   * they lead. Used before deactivating them, so nothing is left waiting on an account that no one opens.
   */
  async handover(id: string, toUserId: string, actor: AuthUser, ip?: string) {
    if (id === toUserId) throw new BadRequestException("Choose someone else to take over");
    const [from, to] = await Promise.all([
      this.prisma.user.findUnique({ where: { id }, select: { id: true, name: true } }),
      this.prisma.user.findUnique({ where: { id: toUserId }, select: { id: true, name: true, active: true } }),
    ]);
    if (!from) throw new NotFoundException("Staff member not found");
    if (!to || !to.active) throw new BadRequestException("The person taking over must be an active staff member");

    const [leads, applications, partners, teams] = await this.prisma.$transaction([
      this.prisma.lead.updateMany({ where: { ...TeamService.OPEN_LEAD, assignedOfficerId: id }, data: { assignedOfficerId: toUserId } }),
      this.prisma.application.updateMany({ where: { ...TeamService.OPEN_APP, ownerId: id }, data: { ownerId: toUserId } }),
      this.prisma.sourcingPartner.updateMany({ where: { managerId: id }, data: { managerId: toUserId } }),
      this.prisma.team.updateMany({ where: { leadId: id }, data: { leadId: toUserId } }),
    ]);
    const moved = { leads: leads.count, applications: applications.count, partners: partners.count, teams: teams.count };
    await this.audit.record({
      actor,
      action: AuditAction.UPDATE,
      entity: "User",
      entityId: id,
      entityLabel: `${from.name} → ${to.name}`,
      changes: { handover: { from: from.name, to: `${to.name}: ${moved.leads} leads, ${moved.applications} files, ${moved.partners} partners, ${moved.teams} teams` } },
      ip,
    });
    return moved;
  }

  private async nextEmployeeCode() {
    const codes = await this.prisma.user.findMany({
      where: { employeeCode: { not: null } },
      select: { employeeCode: true },
    });
    const max = codes.reduce((m, c) => Math.max(m, Number(c.employeeCode!.split("-").pop()) || 0), 0);
    return `GCS-EMP-${String(max + 1).padStart(3, "0")}`;
  }

  /** A reporting line that loops back on itself would make the hierarchy unresolvable. */
  private async assertNoReportingLoop(id: string, reportsToId: string) {
    if (reportsToId === id) throw new BadRequestException("A staff member cannot report to themselves");
    let cursor: string | null = reportsToId;
    for (let hops = 0; cursor && hops < 50; hops++) {
      if (cursor === id) throw new BadRequestException("That reporting line would create a loop");
      const next: { reportsToId: string | null } | null = await this.prisma.user.findUnique({
        where: { id: cursor },
        select: { reportsToId: true },
      });
      cursor = next?.reportsToId ?? null;
    }
  }

  async create(dto: CreateUserDto, actor: AuthUser, ip?: string) {
    this.assertPasswordPolicy(dto.password);
    const email = dto.email.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) {
      throw new ConflictException("A staff member with this email already exists");
    }

    const user = await this.prisma.user.create({
      data: {
        name: dto.name.trim(),
        email,
        phone: dto.phone,
        role: dto.role,
        designation: dto.designation,
        employeeCode: await this.nextEmployeeCode(),
        dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : undefined,
        joinedAt: new Date(dto.joinedAt ?? istToday()),
        commissionPercent: dto.commissionPercent,
        reportsToId: dto.reportsToId || undefined,
        passwordHash: await AuthService.hashPassword(dto.password),
        mustChangePassword: true,
        riaFiles: dto.riaFiles ?? false,
      },
      select: PUBLIC_FIELDS,
    });

    await this.audit.record({
      actor,
      action: AuditAction.CREATE,
      entity: "User",
      entityId: user.id,
      entityLabel: user.name,
      changes: { role: { from: null, to: user.role } },
      ip,
    });

    // The welcome mail never blocks creating the account: if mail is off or fails, the admin still has the password to pass on.
    try {
      if (this.mail.enabled) await this.mail.send({ to: user.email, ...welcomeEmail({ name: user.name, email: user.email, role: user.role, password: dto.password }) });
    } catch {
      /* the mail service records why it could not send */
    }

    return user;
  }

  async update(id: string, dto: UpdateUserDto, actor: AuthUser, ip?: string) {
    const before = await this.prisma.user.findUnique({ where: { id }, select: PUBLIC_FIELDS });
    if (!before) throw new NotFoundException("Staff member not found");

    // Locking yourself out, or demoting yourself out of admin, needs another admin.
    if (id === actor.id) {
      if (dto.active === false) throw new BadRequestException("You cannot deactivate your own account");
      if (dto.role && dto.role !== Role.ADMIN) {
        throw new BadRequestException("You cannot change your own role away from admin");
      }
    }

    if (dto.email && dto.email.toLowerCase() !== before.email) {
      const clash = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
      if (clash) throw new ConflictException("A staff member with this email already exists");
    }

    if (dto.reportsToId) await this.assertNoReportingLoop(id, dto.reportsToId);

    const { dateOfBirth, joinedAt, reportsToId, ...rest } = dto;
    const data = {
      ...rest,
      ...(dto.leadView !== undefined && { leadView: dto.leadView || null }),
      ...(dto.email && { email: dto.email.toLowerCase() }),
      ...(dateOfBirth !== undefined && { dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null }),
      ...(joinedAt !== undefined && { joinedAt: joinedAt ? new Date(joinedAt) : null }),
      ...(reportsToId !== undefined && { reportsToId: reportsToId || null }),
    };
    const user = await this.prisma.user.update({ where: { id }, data, select: PUBLIC_FIELDS });

    await this.audit.recordUpdate({
      actor,
      entity: "User",
      entityId: id,
      entityLabel: user.name,
      changes: diff(before, data),
      ip,
    });

    return user;
  }

  /** For a lost or replaced phone: turns two-step login off so the person can sign in and set it up again. */
  async resetTwoFactor(id: string, actor: AuthUser, ip?: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, select: PUBLIC_FIELDS });
    if (!user) throw new NotFoundException("Staff member not found");
    await this.prisma.user.update({
      where: { id },
      data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null, totpChallengeJti: null, tokenVersion: { increment: 1 } },
    });
    await this.locks.clear(`staff-2fa:${id}`);
    await this.audit.record({
      actor,
      action: AuditAction.UPDATE,
      entity: "User",
      entityId: id,
      entityLabel: user.name,
      changes: { twoStepLogin: { from: Boolean(user.totpEnabledAt), to: false } },
      ip,
    });
    return { ok: true };
  }

  async resetPassword(id: string, password: string, actor: AuthUser, ip?: string) {
    this.assertPasswordPolicy(password);
    const user = await this.prisma.user.findUnique({ where: { id }, select: PUBLIC_FIELDS });
    if (!user) throw new NotFoundException("Staff member not found");

    await this.prisma.user.update({
      where: { id },
      // Bumping the version signs the person out everywhere; clearing the locks lets them back in with the new password.
      data: { passwordHash: await AuthService.hashPassword(password), mustChangePassword: true, tokenVersion: { increment: 1 } },
    });
    await this.locks.clear(`staff:${user.email.toLowerCase()}`);
    await this.locks.clear(`staff-pw:${id}`);
    await this.locks.clear(`staff-2fa:${id}`);

    // The new password is never recorded — only the fact that it was reset.
    await this.audit.record({
      actor,
      action: AuditAction.UPDATE,
      entity: "User",
      entityId: id,
      entityLabel: user.name,
      changes: { password: { from: "«hidden»", to: "«reset»" } },
      ip,
    });

    return { ok: true };
  }
}
