import { checklistUrl } from "./intake/intake.engine";
import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import {
  NotificationRecipient,
  NotificationStatus,
  NotificationTrigger,
  type NotificationTemplate,
} from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { SettingsService } from "../settings/settings.service";
import { EventsService } from "../events/events.service";
import { formatIndianNumber } from "../common/date.util";
import { MailService } from "../alerts/mail.service";
import { STAGE_LABEL, renderTemplate } from "./templates.util";

type Person = { email: string | null | undefined; name?: string | null };

export type Dispatch = {
  trigger: NotificationTrigger;
  values: Record<string, string>;
  customer?: Person;
  staff?: Person[];
  entityType?: string;
  entityId?: string;
  /** Set for the daily briefs so each goes out once a day. */
  dayKey?: string;
};

const rupees = (value: unknown) => `₹${formatIndianNumber(Math.round(Number(value ?? 0)))}`;

/**
 * Turns "something happened" into the right emails. It never throws
 * into the save that triggered it, and it writes a log row for every message,
 * sent or not — a skipped message always says why.
 */
@Injectable()
export class NotificationEngine implements OnModuleInit {
  private readonly logger = new Logger("Notifications");

  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
    private events: EventsService,
    private mail: MailService,
  ) {}

  onModuleInit() {
    this.events.on("LEAD_CREATED", (p) => this.onLead(String(p.leadId)));
    this.events.on("FILE_STAGE_CHANGED", (p) => this.onFile("FILE_STAGE_CHANGED", String(p.applicationId)));
    this.events.on("FILE_REJECTED", (p) => this.onFile("FILE_REJECTED", String(p.applicationId)));
    this.events.on("SANCTION_APPROVED", (p) => this.onSanction(String(p.applicationId)));
    this.events.on("DISBURSAL_COMPLETED", (p) => this.onDisbursal(String(p.applicationId), String(p.disbursementId)));
    this.events.on("DOCS_STALLED", (p) => this.onDocsStalled(String(p.leadId)));
  }

  /** A lead stuck waiting for documents: the customer is reminded once, with the checklist for their loan. */
  private async onDocsStalled(leadId: string) {
    const lead = await this.prisma.lead.findUnique({ where: { id: leadId }, include: { loanProduct: { select: { name: true, slug: true } } } });
    if (!lead) return;
    const site = (process.env.PUBLIC_SITE_URL?.trim() || "https://growthcapitalservices.in").replace(/\/+$/, "");
    await this.dispatch({
      trigger: "DOCS_PENDING",
      values: { name: lead.name, loanType: lead.loanProduct?.name ?? "loan", checklist: checklistUrl(site, lead.loanProduct?.slug, null) ?? `${site}/services`, company: this.company },
      customer: { email: lead.email, name: lead.name },
      entityType: "Lead",
      entityId: lead.id,
    });
  }

  get company() {
    return this.settings.get<string>("org.name") || "Growth Capital Services";
  }

  private async onLead(leadId: string) {
    const lead = await this.prisma.lead.findUnique({
      where: { id: leadId },
      include: { loanProduct: { select: { name: true } }, assignedOfficer: { select: { name: true, email: true } } },
    });
    if (!lead) return;
    await this.dispatch({
      trigger: "LEAD_CREATED",
      values: { name: lead.name, phone: lead.phone, loanType: lead.loanProduct?.name ?? "loan", source: lead.source, company: this.company },
      customer: { email: lead.email, name: lead.name },
      staff: [{ email: lead.assignedOfficer?.email, name: lead.assignedOfficer?.name }],
      entityType: "Lead",
      entityId: lead.id,
    });
  }

  private async fileContext(applicationId: string) {
    const app = await this.prisma.application.findUnique({
      where: { id: applicationId },
      include: {
        loanProduct: { select: { name: true } },
        lender: { select: { name: true } },
        owner: { select: { name: true, email: true } },
        lead: { select: { email: true } },
        applicants: { where: { isPrimary: true }, take: 1, select: { name: true, email: true } },
        sanction: { select: { sanctionedAmount: true } },
      },
    });
    if (!app) return null;
    const applicant = app.applicants[0];
    return {
      app,
      values: {
        name: applicant?.name ?? "",
        applicationNo: this.settings.applicationNo(app.seq, app.createdAt),
        stage: STAGE_LABEL[app.status] ?? app.status,
        loanType: app.loanProduct.name,
        lender: app.lender?.name ?? "the lender",
        amount: app.sanction?.sanctionedAmount != null ? rupees(app.sanction.sanctionedAmount) : "",
        company: this.company,
      },
      customer: { email: applicant?.email || app.lead?.email, name: applicant?.name },
      staff: [{ email: app.owner?.email, name: app.owner?.name }],
    };
  }

  private async onFile(trigger: "FILE_STAGE_CHANGED" | "FILE_REJECTED", applicationId: string) {
    const ctx = await this.fileContext(applicationId);
    if (!ctx) return;
    await this.dispatch({ trigger, values: ctx.values, customer: ctx.customer, staff: ctx.staff, entityType: "Application", entityId: applicationId });
  }

  private async onSanction(applicationId: string) {
    const ctx = await this.fileContext(applicationId);
    if (!ctx) return;
    await this.dispatch({ trigger: "SANCTION_APPROVED", values: ctx.values, customer: ctx.customer, staff: ctx.staff, entityType: "Application", entityId: applicationId });
  }

  private async onDisbursal(applicationId: string, disbursementId: string) {
    const [ctx, disbursement] = await Promise.all([
      this.fileContext(applicationId),
      this.prisma.disbursement.findUnique({ where: { id: disbursementId }, select: { amount: true } }),
    ]);
    if (!ctx || !disbursement) return;
    await this.dispatch({
      trigger: "DISBURSAL_COMPLETED",
      values: { ...ctx.values, amount: rupees(disbursement.amount) },
      customer: ctx.customer,
      staff: ctx.staff,
      entityType: "Application",
      entityId: applicationId,
    });
  }

  /** Sends every active template for this trigger to the people it is meant for. */
  async dispatch(d: Dispatch) {
    const templates = await this.prisma.notificationTemplate.findMany({ where: { trigger: d.trigger, active: true } });
    for (const template of templates) {
      const targets: Person[] =
        template.recipient === NotificationRecipient.CUSTOMER ? (d.customer ? [d.customer] : []) : (d.staff ?? []);
      if (!targets.length) {
        await this.log(d, template, { status: "SKIPPED", reason: template.recipient === "CUSTOMER" ? "No customer to message" : "No team member is assigned" });
        continue;
      }
      for (const target of targets) {
        try {
          await this.sendOne(d, template, target);
        } catch (err) {
          this.logger.error(`${d.trigger} to ${template.recipient} failed: ${(err as Error).message}`);
        }
      }
    }
  }

  private async sendOne(d: Dispatch, template: NotificationTemplate, target: Person) {
    const forCustomer = template.recipient === NotificationRecipient.CUSTOMER;
    const isBrief = d.trigger === "MORNING_BRIEF" || d.trigger === "EVENING_BRIEF";
    // The team already gets an email for each lead and file step (Settings -> Alerts), and a new enquiry
    // already gets its thank-you email, so those are not sent a second time from here.
    if (!forCustomer && !isBrief) return;
    if (forCustomer && d.trigger === "LEAD_CREATED") return;

    const email = target.email?.trim() || null;
    const base = { toPhone: null, toName: target.name ?? email };
    const skip = (reason: string) => this.log(d, template, { ...base, status: "SKIPPED", reason });
    if (!email) return skip("No email address on record");
    if (forCustomer && !this.settings.get<boolean>("whatsapp.customerMessagesEnabled")) {
      return skip("Customer emails are switched off in WhatsApp setup");
    }
    if (!this.mail.enabled) return skip("Email isn't set up on the server");

    const text = renderTemplate(template.body, d.values).replace("Reply here", "Reply to this email");
    const subject = `${template.name.replace(/\s*\((customer|employee|admin)\)$/i, "")} - ${this.company}`;
    const sent = await this.mail.send({ to: email, subject, text });
    await this.log(d, template, sent ? { ...base, status: "SENT" } : { ...base, status: "FAILED", reason: this.mail.lastError || "The email could not be sent" });
  }

  private log(
    d: Dispatch,
    template: NotificationTemplate,
    row: { status: keyof typeof NotificationStatus; reason?: string; toPhone?: string | null; toName?: string | null; waMessageId?: string },
  ) {
    return this.prisma.notificationLog.create({
      data: {
        trigger: d.trigger,
        recipient: template.recipient,
        templateCode: template.code,
        entityType: d.entityType,
        entityId: d.entityId,
        dayKey: d.dayKey,
        ...row,
      },
    });
  }
}
