import { BadRequestException, Injectable, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { timingSafeEqual } from "node:crypto";
import { AlertsService } from "../alerts/alerts.service";
import { generateFormCode, hashFormCode } from "../customer-form/form-token";
import { maskedEmail } from "../borrower-portal/borrower-access";
import { OTP_MINUTES, OTP_RESEND_SECONDS, OTP_TRIES } from "../borrower-portal/borrower-auth.service";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcryptjs";
import { AuditAction, AuditActorType, type SourcingPartner } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { LoginLockService } from "../security/login-lock.service";
import { SettingsService } from "../settings/settings.service";

/** Letters and digits only, so "gcs-bsa-001" and "GCS BSA 001" are the same ID. */
const squash = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** A GCS ID that was typed must be the partner's own. Nothing typed, or no ID on file yet, is not held against them. */
const sameGcsId = (typed: string | undefined, onFile: string | null) =>
  !typed?.trim() || !onFile || squash(typed) === squash(onFile);

@Injectable()
export class PartnerAuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private audit: AuditService,
    private settings: SettingsService,
    private locks: LoginLockService,
    private alerts: AlertsService,
    private config: ConfigService,
  ) {}

  /** The active partner with this Partner ID, however it was typed. */
  private async byId(typed: string) {
    const wanted = squash(typed ?? "");
    if (wanted.length < 4) return null;
    // IDs are stored with hyphens, so they are compared with those taken out
    const all = await this.prisma.sourcingPartner.findMany({ where: { active: true, code: { not: null } }, select: { id: true, code: true } });
    const hit = all.find((p) => squash(p.code!) === wanted);
    return hit ? this.prisma.sourcingPartner.findUnique({ where: { id: hit.id } }) : null;
  }

  /** The first step: where a one-time code would go, shown masked. */
  async start(partnerId: string) {
    const partner = await this.byId(partnerId);
    return { emailHint: partner?.email?.trim() ? maskedEmail(partner.email.trim()) : null };
  }

  async sendCode(partnerId: string) {
    const partner = await this.byId(partnerId);
    const to = partner?.email?.trim();
    if (!partner || !to) throw new BadRequestException("We could not send a code for this Partner ID. Use your password, or contact your GCS relationship manager.");
    await this.locks.assertOpen(`partner-id:${partner.id}`);
    if (partner.otpSentAt && Date.now() - partner.otpSentAt.getTime() < OTP_RESEND_SECONDS * 1000) {
      throw new BadRequestException("A code was sent a moment ago. Please check your email, or wait a minute for another.");
    }
    const code = generateFormCode();
    await this.prisma.sourcingPartner.update({ where: { id: partner.id }, data: { otpHash: this.hash(partner.id, code), otpExpiresAt: new Date(Date.now() + OTP_MINUTES * 60_000), otpAttempts: 0, otpSentAt: new Date() } });
    if (!(await this.alerts.partnerCodeEmail(to, code, OTP_MINUTES))) throw new ServiceUnavailableException("We could not send the email just now. Please use your password, or try again in a few minutes.");
    return { sent: true as const, validMinutes: OTP_MINUTES };
  }

  private hash(partnerId: string, code: string) {
    return hashFormCode(this.config.getOrThrow<string>("JWT_SECRET"), `partner:${partnerId}`, code);
  }

  /** Sign in with the Partner ID and either the password or the emailed code. */
  async loginById(partnerId: string, proof: { password?: string; otp?: string }, ip?: string) {
    const partner = await this.byId(partnerId);
    const subject = `partner-id:${partner?.id ?? squash(partnerId ?? "")}`;
    await this.locks.assertOpen(subject);
    let ok = false;
    if (partner && proof.password) ok = Boolean(partner.passwordHash) && (await bcrypt.compare(proof.password, partner.passwordHash!));
    else if (partner && proof.otp && partner.otpHash && partner.otpExpiresAt && partner.otpExpiresAt > new Date() && partner.otpAttempts < OTP_TRIES) {
      const given = Buffer.from(this.hash(partner.id, proof.otp.trim()));
      ok = given.length === partner.otpHash.length && timingSafeEqual(given, Buffer.from(partner.otpHash));
      // a code works once; a wrong guess is counted against it
      await this.prisma.sourcingPartner.update({ where: { id: partner.id }, data: ok ? { otpHash: null, otpExpiresAt: null, otpAttempts: 0 } : { otpAttempts: { increment: 1 } } });
    }
    if (!partner || !ok) {
      await this.locks.fail(subject);
      throw new UnauthorizedException(proof.otp && !proof.password ? "That code is not right, or it has expired. Please ask for a new one." : "Invalid Partner ID or password");
    }
    await this.locks.clear(subject);
    return this.session(partner, ip);
  }

  async login(phone: string, password: string, ip?: string, code?: string) {
    const subject = `partner:${phone}`;
    await this.locks.assertOpen(subject);
    const partner = await this.prisma.sourcingPartner.findUnique({ where: { phone } });

    // Same message whether the phone is unknown, the account is deactivated,
    // no password has been set yet, the password is wrong, or the GCS ID is not theirs — never reveal
    // which case it is to an unauthenticated caller.
    if (
      !partner ||
      !partner.active ||
      !partner.passwordHash ||
      !(await bcrypt.compare(password, partner.passwordHash)) ||
      !sameGcsId(code, partner.code)
    ) {
      await this.locks.fail(subject);
      throw new UnauthorizedException("Invalid phone number, GCS ID or password");
    }
    await this.locks.clear(subject);
    return this.session(partner, ip);
  }

  private async session(partner: SourcingPartner, ip?: string) {
    await this.audit.record({
      actor: { id: partner.id, name: partner.name },
      actorType: AuditActorType.PARTNER,
      action: AuditAction.LOGIN,
      entity: "SourcingPartner",
      entityId: partner.id,
      entityLabel: partner.name,
      ip,
    });

    return {
      accessToken: await this.jwt.signAsync(
        { sub: partner.id, type: "partner", tv: partner.tokenVersion },
        { expiresIn: `${this.settings.get<number>("security.sessionHours")}h` },
      ),
      partner: {
        id: partner.id,
        name: partner.name,
        firm: partner.firm,
        phone: partner.phone,
        commissionRate: partner.commissionRate,
      },
    };
  }
}
