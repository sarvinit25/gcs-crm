import { BadRequestException, Injectable, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { AuditAction, AuditActorType } from "@prisma/client";
import { timingSafeEqual } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { LoginLockService } from "../security/login-lock.service";
import { SettingsService } from "../settings/settings.service";
import { AlertsService } from "../alerts/alerts.service";
import { generateFormCode, hashFormCode } from "../customer-form/form-token";
import { maskedEmail, parseGcsId, tidyGcsId } from "./borrower-access";

export const OTP_MINUTES = 10;
export const OTP_RESEND_SECONDS = 60;
export const OTP_TRIES = 5;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * A customer signs in with their GCS ID and one of two proofs: the access code that was emailed to them, or a one-time code
 * sent to the email on their file. Wrong ID and wrong code are answered the same way.
 */
@Injectable()
export class BorrowerAuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private audit: AuditService,
    private settings: SettingsService,
    private locks: LoginLockService,
    private alerts: AlertsService,
    private config: ConfigService,
  ) {}

  private async find(typed: string) {
    const parsed = parseGcsId(typed);
    if (!parsed) return null;
    const include = { applicants: { where: { isPrimary: true }, take: 1 }, lead: { select: { email: true } } } as const;
    let app;
    if ("seq" in parsed) {
      app = await this.prisma.application.findUnique({ where: { seq: parsed.seq }, include });
      // the whole number must match, not only its last digits
      if (app && this.settings.applicationNo(app.seq, app.createdAt).toUpperCase() !== tidyGcsId(typed)) app = null;
    } else {
      const lead = await this.prisma.lead.findUnique({ where: { leadNo: parsed.leadNo }, select: { id: true } });
      app = lead ? await this.prisma.application.findUnique({ where: { leadId: lead.id }, include }) : null;
    }
    if (!app || app.archivedAt || !app.portalAccessCode) return null;
    return { ...app, email: app.applicants[0]?.email?.trim() || app.lead?.email?.trim() || null };
  }

  /** The first step: where a one-time code would go, shown masked. */
  async start(gcsId: string) {
    const app = await this.find(gcsId);
    return { emailHint: app?.email ? maskedEmail(app.email) : null };
  }

  async sendCode(gcsId: string) {
    const app = await this.find(gcsId);
    if (!app?.email) throw new BadRequestException("We could not send a code for this GCS ID. Use your access code, or contact your GCS expert.");
    await this.locks.assertOpen(`borrower:${app.id}`);
    if (app.portalOtpSentAt && Date.now() - app.portalOtpSentAt.getTime() < OTP_RESEND_SECONDS * 1000) {
      throw new BadRequestException("A code was sent a moment ago. Please check your email, or wait a minute for another.");
    }
    const code = generateFormCode();
    await this.prisma.application.update({
      where: { id: app.id },
      data: { portalOtpHash: this.hash(app.id, code), portalOtpExpiresAt: new Date(Date.now() + OTP_MINUTES * 60_000), portalOtpAttempts: 0, portalOtpSentAt: new Date() },
    });
    if (!(await this.alerts.trackingCodeEmail(app.email, code, OTP_MINUTES))) throw new ServiceUnavailableException("We could not send the email just now. Please use your access code, or try again in a few minutes.");
    return { sent: true as const, validMinutes: OTP_MINUTES };
  }

  private hash(applicationId: string, code: string) {
    return hashFormCode(this.config.getOrThrow<string>("JWT_SECRET"), `track:${applicationId}`, code);
  }

  async login(gcsId: string, proof: { accessCode?: string; otp?: string }, ip?: string) {
    const app = await this.find(gcsId);
    const subject = `borrower:${app?.id ?? tidyGcsId(gcsId)}`;
    await this.locks.assertOpen(subject);

    const accessCode = proof.accessCode?.trim().toUpperCase().replace(/[\s-]/g, "");
    const otp = proof.otp?.trim();
    let ok = false;
    if (app && accessCode) ok = same(accessCode, app.portalAccessCode!);
    else if (app && otp && app.portalOtpHash && app.portalOtpExpiresAt && app.portalOtpExpiresAt > new Date() && app.portalOtpAttempts < OTP_TRIES) {
      ok = same(this.hash(app.id, otp), app.portalOtpHash);
      // a code works once; a wrong guess is counted against it
      await this.prisma.application.update({ where: { id: app.id }, data: ok ? { portalOtpHash: null, portalOtpExpiresAt: null, portalOtpAttempts: 0 } : { portalOtpAttempts: { increment: 1 } } });
    }
    if (!app || !ok) {
      await this.locks.fail(subject);
      throw new UnauthorizedException(otp && !accessCode ? "That code is not right, or it has expired. Please ask for a new one." : "Invalid GCS ID or access code");
    }
    await this.locks.clear(subject);

    const applicationNo = this.settings.applicationNo(app.seq, app.createdAt);
    await this.audit.record({
      actor: { id: app.id, name: applicationNo },
      actorType: AuditActorType.CLIENT,
      action: AuditAction.LOGIN,
      entity: "Application",
      entityId: app.id,
      entityLabel: applicationNo,
      ip,
    });

    return {
      accessToken: await this.jwt.signAsync(
        { sub: app.id, type: "borrower", tv: app.portalTokenVersion },
        { expiresIn: `${this.settings.get<number>("security.sessionHours")}h` },
      ),
      applicationNo,
    };
  }
}
