import { BadRequestException, Injectable, NotFoundException, OnModuleInit, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AuditAction } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { SettingsService } from "../settings/settings.service";
import { EventsService } from "../events/events.service";
import { AlertsService } from "../alerts/alerts.service";
import type { AuthUser } from "../auth/auth.decorators";
import { maskedEmail } from "../borrower-portal/borrower-access";

const words = (s: string) => s.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/**
 * What a partner is told by email: their Partner ID when they join, each case credited to them, and each time such a
 * case's file moves. Only the customer's name, the loan and the stage go to them.
 */
@Injectable()
export class PartnerMail implements OnModuleInit {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private settings: SettingsService,
    private events: EventsService,
    private alerts: AlertsService,
    private config: ConfigService,
  ) {}

  onModuleInit() {
    this.events.on("PARTNER_CREATED", async (p) => void (await this.welcome(String(p.partnerId))));
    this.events.on("LEAD_CREATED", (p) => this.caseAssigned(String(p.leadId)));
    this.events.on("PARTNER_ASSIGNED", (p) => this.caseAssigned(String(p.leadId)));
    this.events.on("FILE_STAGE_CHANGED", (p) => this.stageChanged(String(p.applicationId)));
    this.events.on("FILE_REJECTED", (p) => this.stageChanged(String(p.applicationId)));
  }

  private link(code: string | null) {
    const base = (this.config.get<string>("CRM_PUBLIC_URL")?.trim() || "https://crm.growthcapitalservices.in/crm").replace(/\/+$/, "");
    return `${base}/partner-login${code ? `?id=${encodeURIComponent(code)}` : ""}`;
  }

  /** The Partner ID and how to sign in. */
  async welcome(partnerId: string): Promise<{ sent: true; to: string } | { sent: false; why: "no-email" | "mail-failed" | "no-partner" }> {
    const p = await this.prisma.sourcingPartner.findUnique({ where: { id: partnerId }, select: { name: true, email: true, code: true, active: true } });
    if (!p?.active || !p.code) return { sent: false, why: "no-partner" };
    const to = p.email?.trim();
    if (!to) return { sent: false, why: "no-email" };
    const ok = await this.alerts.partnerAccessEmail(to, { name: p.name.split(/\s+/)[0] ?? "there", partnerId: p.code, url: this.link(p.code) });
    return ok ? { sent: true, to: maskedEmail(to) } : { sent: false, why: "mail-failed" };
  }

  async welcomeFromStaff(partnerId: string, user: AuthUser, ip?: string) {
    const p = await this.prisma.sourcingPartner.findUnique({ where: { id: partnerId }, select: { name: true } });
    if (!p) throw new NotFoundException("Sourcing partner not found");
    const result = await this.welcome(partnerId);
    if (!result.sent) {
      if (result.why === "mail-failed") throw new ServiceUnavailableException("The email could not be sent. Check the mail settings.");
      throw new BadRequestException(result.why === "no-email" ? "Add the partner's email first." : "This partner is switched off.");
    }
    await this.audit.record({ actor: user, action: AuditAction.UPDATE, entity: "SourcingPartner", entityId: partnerId, entityLabel: `${p.name} · Partner ID emailed`, ip });
    return result;
  }

  private async partnerOf(leadId: string) {
    const lead = await this.prisma.lead.findUnique({
      where: { id: leadId },
      select: { leadNo: true, name: true, loanProduct: { select: { name: true } }, sourcingPartner: { select: { name: true, email: true, code: true, active: true } } },
    });
    const partner = lead?.sourcingPartner;
    return lead && partner?.active && partner.email?.trim() ? { lead, partner, to: partner.email.trim() } : null;
  }

  private async caseAssigned(leadId: string) {
    const found = await this.partnerOf(leadId);
    if (!found) return;
    const { lead, partner, to } = found;
    await this.alerts.partnerCaseEmail(to, { name: partner.name.split(/\s+/)[0] ?? "there", title: "A case has been added to your account", rows: [["Case", `Lead #${lead.leadNo}`], ["Customer", lead.name], ["Loan", lead.loanProduct?.name ?? "Not chosen yet"]], url: this.link(partner.code) });
  }

  private async stageChanged(applicationId: string) {
    const app = await this.prisma.application.findUnique({ where: { id: applicationId }, select: { seq: true, createdAt: true, status: true, leadId: true } });
    if (!app?.leadId) return;
    const found = await this.partnerOf(app.leadId);
    if (!found) return;
    const { lead, partner, to } = found;
    await this.alerts.partnerCaseEmail(to, { name: partner.name.split(/\s+/)[0] ?? "there", title: `Your case moved to ${words(app.status)}`, rows: [["Case", `Lead #${lead.leadNo}`], ["File", this.settings.applicationNo(app.seq, app.createdAt)], ["Customer", lead.name], ["Stage now", words(app.status)]], url: this.link(partner.code) });
  }
}
