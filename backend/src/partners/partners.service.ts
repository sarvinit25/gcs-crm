import { EventsService } from "../events/events.service";
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { AuditAction, LeadStatus, PartnerApplicationStatus } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService, diff } from "../audit/audit.service";
import { LoginLockService } from "../security/login-lock.service";
import { SettingsService } from "../settings/settings.service";
import type { AuthUser } from "../auth/auth.decorators";
import {
  ApprovePartnerApplicationDto,
  CreatePartnerDto,
  UpdatePartnerApplicationDto,
  UpdatePartnerDto,
} from "./dto/partner.dto";

const ROSTER_SELECT = {
  id: true,
  code: true,
  managerId: true,
  manager: { select: { id: true, name: true } },
  name: true,
  firm: true,
  phone: true,
  email: true,
  city: true,
  state: true,
  pan: true,
  gstin: true,
  bankName: true,
  ifsc: true,
  accountHolder: true,
  // Read so the roster can show the last four digits; withPortalFlag removes the full number before it is sent.
  accountNumber: true,
  commissionRate: true,
  active: true,
  createdAt: true,
  passwordHash: true,
} as const;

const last4 = (v: string | null | undefined) => (v ? `••••${v.slice(-4)}` : v ?? null);

/** Account and PAN numbers are masked in the audit log, so the log can be read without exposing them. */
function maskedChanges(changes: ReturnType<typeof diff>) {
  if (!changes) return changes;
  const out = { ...changes };
  for (const key of ["accountNumber", "pan"] as const) {
    const c = out[key];
    if (c) out[key] = { from: last4(c.from as string | null), to: last4(c.to as string | null) };
  }
  return out;
}

/** Never send the hash to the client — only whether portal access is set up. */
const withPortalFlag = <T extends { passwordHash: string | null; accountNumber: string | null }>({
  passwordHash,
  accountNumber,
  ...rest
}: T) => ({ ...rest, accountLast4: accountNumber ? accountNumber.slice(-4) : null, hasPortalAccess: passwordHash !== null });

const DETAIL_TEXT = ["address", "state", "pincode", "pan", "gstin", "bankName", "accountNumber", "ifsc", "accountHolder", "notes"] as const;

/** A detail left empty on the form is stored as "not recorded", not as an empty string. */
function blankToNull(dto: object) {
  const out: Record<string, null> = {};
  for (const k of DETAIL_TEXT) {
    const v = (dto as Record<string, unknown>)[k];
    if (typeof v === "string" && !v.trim()) out[k] = null;
  }
  return out;
}

@Injectable()
export class PartnersService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private settings: SettingsService,
    private locks: LoginLockService,
    private events: EventsService,
  ) {}

  private assertPasswordPolicy(password: string) {
    const min = this.settings.get<number>("security.minPasswordLength");
    if (password.length < min) {
      throw new BadRequestException(`Password must be at least ${min} characters`);
    }
  }

  /** Names for the referral dropdown on a lead — any signed-in user may read it. */
  findAssignable() {
    return this.prisma.sourcingPartner.findMany({
      where: { active: true },
      select: { id: true, name: true, firm: true, commissionRate: true },
      orderBy: { name: "asc" },
    });
  }

  /**
   * The roster, with each partner's referral record alongside it — a commission
   * rate means little without knowing what the partner actually brings in.
   */
  async findAll(includeInactive: boolean) {
    const partners = await this.prisma.sourcingPartner.findMany({
      where: includeInactive ? {} : { active: true },
      orderBy: [{ active: "desc" }, { name: "asc" }],
      select: ROSTER_SELECT,
    });
    // A partner who came in through the website's Freelance Associate form carries that tag.
    const freelancers = new Set(
      (await this.prisma.partnerApplication.findMany({ where: { kind: "freelancer", partnerId: { not: null } }, select: { partnerId: true } })).map((a) => a.partnerId),
    );

    const [leadCounts, convertedCounts] = await this.prisma.$transaction([
      this.prisma.lead.groupBy({
        by: ["sourcingPartnerId"],
        where: { sourcingPartnerId: { not: null } },
        _count: true,
        orderBy: { sourcingPartnerId: "asc" },
      }),
      this.prisma.lead.groupBy({
        by: ["sourcingPartnerId"],
        where: { sourcingPartnerId: { not: null }, status: LeadStatus.CONVERTED },
        _count: true,
        orderBy: { sourcingPartnerId: "asc" },
      }),
    ]);

    const leads = new Map(leadCounts.map((r) => [r.sourcingPartnerId, r._count]));
    const converted = new Map(convertedCounts.map((r) => [r.sourcingPartnerId, r._count]));

    return partners.map((p) => ({
      ...withPortalFlag(p),
      freelancer: freelancers.has(p.id),
      leadCount: leads.get(p.id) ?? 0,
      convertedCount: converted.get(p.id) ?? 0,
    }));
  }

  private async nextCode() {
    const rows = await this.prisma.sourcingPartner.findMany({
      where: { code: { not: null } },
      select: { code: true },
    });
    const max = rows.reduce((m, r) => Math.max(m, Number(r.code!.split("-").pop()) || 0), 0);
    return `GCS-BSA-${String(max + 1).padStart(3, "0")}`;
  }

  async create(dto: CreatePartnerDto, actor: AuthUser, ip?: string) {
    const existing = await this.prisma.sourcingPartner.findFirst({ where: { phone: dto.phone } });
    if (existing) {
      throw new BadRequestException(`${existing.name} is already registered on this number`);
    }

    const { password, ...rest } = dto;
    if (password) this.assertPasswordPolicy(password);

    const partner = await this.prisma.sourcingPartner.create({
      data: {
        ...rest,
        ...blankToNull(rest),
        managerId: rest.managerId || undefined,
        code: await this.nextCode(),
        passwordHash: password ? await bcrypt.hash(password, 10) : undefined,
      },
      select: ROSTER_SELECT,
    });

    await this.audit.record({
      actor,
      action: AuditAction.CREATE,
      entity: "SourcingPartner",
      entityId: partner.id,
      entityLabel: partner.name,
      changes: {
        commissionRate: { from: null, to: dto.commissionRate },
        portalAccess: { from: null, to: Boolean(password) },
      },
      ip,
    });

    // they are emailed their Partner ID
    this.events.emit("PARTNER_CREATED", { partnerId: partner.id });

    return withPortalFlag(partner);
  }

  /** Website sign-ups, newest first. Pass a status to see only those. */
  async applications(status?: string) {
    const valid =
      status && (Object.values(PartnerApplicationStatus) as string[]).includes(status)
        ? (status as PartnerApplicationStatus)
        : undefined;
    return this.prisma.partnerApplication.findMany({
      where: valid ? { status: valid } : {},
      orderBy: { createdAt: "desc" },
      take: 300,
      include: {
        lead: { select: { id: true, leadNo: true } },
        partner: { select: { id: true, name: true, code: true } },
      },
    });
  }

  async updateApplication(id: string, dto: UpdatePartnerApplicationDto, actor: AuthUser, ip?: string) {
    const app = await this.prisma.partnerApplication.findUnique({ where: { id } });
    if (!app) throw new NotFoundException("Application not found");
    if (app.status === PartnerApplicationStatus.APPROVED) {
      throw new BadRequestException("This application is already approved");
    }
    const rejected = dto.status === "REJECTED";
    const updated = await this.prisma.partnerApplication.update({
      where: { id },
      data: { ...dto, ...(rejected && { decidedAt: new Date() }), ...(dto.status && !rejected && { decidedAt: null }) },
    });
    await this.audit.record({
      actor,
      action: AuditAction.UPDATE,
      entity: "PartnerApplication",
      entityId: id,
      entityLabel: `#${app.applicationNo} ${app.name}`,
      changes: { status: { from: app.status, to: updated.status } },
      ip,
    });
    return updated;
  }

  /** Turns a sign-up into a partner on the roster. Portal access is given separately, as for any partner. */
  async approveApplication(id: string, dto: ApprovePartnerApplicationDto, actor: AuthUser, ip?: string) {
    const app = await this.prisma.partnerApplication.findUnique({ where: { id } });
    if (!app) throw new NotFoundException("Application not found");
    if (app.status === PartnerApplicationStatus.APPROVED) {
      throw new BadRequestException("This application is already approved");
    }
    const partner = await this.create(
      {
        name: app.name,
        phone: app.phone,
        commissionRate: dto.commissionRate,
        ...(app.organisation && { firm: app.organisation }),
        ...(app.email && { email: app.email }),
        ...(app.city && { city: app.city }),
        ...(dto.managerId && { managerId: dto.managerId }),
      },
      actor,
      ip,
    );
    await this.prisma.partnerApplication.update({
      where: { id },
      data: { status: PartnerApplicationStatus.APPROVED, partnerId: partner.id, decidedAt: new Date() },
    });
    return partner;
  }

  async setPassword(id: string, password: string, actor: AuthUser, ip?: string) {
    this.assertPasswordPolicy(password);
    const partner = await this.prisma.sourcingPartner.findUnique({ where: { id } });
    if (!partner) throw new NotFoundException("Sourcing partner not found");

    await this.prisma.sourcingPartner.update({
      where: { id },
      data: { passwordHash: await bcrypt.hash(password, 10), tokenVersion: { increment: 1 } },
    });
    await this.locks.clear(`partner:${partner.phone}`);

    // The password itself is never recorded — only that portal access was set.
    await this.audit.record({
      actor,
      action: AuditAction.UPDATE,
      entity: "SourcingPartner",
      entityId: id,
      entityLabel: partner.name,
      changes: { portalAccess: { from: partner.passwordHash !== null, to: true } },
      ip,
    });

    return { ok: true };
  }

  async update(id: string, dto: UpdatePartnerDto, actor: AuthUser, ip?: string) {
    const before = await this.prisma.sourcingPartner.findUnique({ where: { id } });
    if (!before) throw new NotFoundException("Sourcing partner not found");

    const partner = await this.prisma.sourcingPartner.update({
      where: { id },
      data: { ...dto, ...blankToNull(dto), ...(dto.managerId !== undefined && { managerId: dto.managerId || null }) },
      select: ROSTER_SELECT,
    });

    // A rate change decides what this partner is paid on every case that follows.
    await this.audit.recordUpdate({
      actor,
      entity: "SourcingPartner",
      entityId: id,
      entityLabel: partner.name,
      changes: maskedChanges(diff(before as unknown as Record<string, unknown>, dto as Record<string, unknown>)),
      ip,
    });

    return withPortalFlag(partner);
  }

  async findOne(id: string) {
    const partner = await this.prisma.sourcingPartner.findUnique({
      where: { id },
      include: {
        leads: {
          select: {
            id: true,
            leadNo: true,
            name: true,
            status: true,
            createdAt: true,
            loanProduct: { select: { name: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 50,
        },
      },
    });
    if (!partner) throw new NotFoundException("Sourcing partner not found");
    const { passwordHash, ...rest } = partner;
    return { ...rest, accountLast4: rest.accountNumber ? rest.accountNumber.slice(-4) : null, hasPortalAccess: passwordHash !== null };
  }
}
