import { Body, Controller, Get, Ip, Param, Post, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { LeadsService } from "../leads/leads.service";
import { Role } from "@prisma/client";
import { Throttle } from "@nestjs/throttler";
import { CurrentUser, Public, Roles, type AuthUser } from "../auth/auth.decorators";
import { PartnerAuthService } from "./partner-auth.service";
import { PartnerPortalService } from "./partner-portal.service";
import { PartnerAuthGuard } from "./partner-auth.guard";
import { CurrentPartner, type PartnerAuthUser } from "./partner.decorators";
import { PartnerIdDto, PartnerLoginDto } from "./dto/partner-portal.dto";
import { PartnerMail } from "./partner-mail.service";

@Controller("partner/auth")
export class PartnerAuthController {
  constructor(private partnerAuth: PartnerAuthService) {}

  // Public bypasses the global staff JwtAuthGuard; rate-limited against guessing.
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("login")
  login(@Body() dto: PartnerLoginDto, @Ip() ip: string) {
    if (dto.partnerId) return this.partnerAuth.loginById(dto.partnerId, { password: dto.password, otp: dto.otp }, ip);
    return this.partnerAuth.login(dto.phone!, dto.password!, ip, dto.code);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("start")
  start(@Body() dto: PartnerIdDto) {
    return this.partnerAuth.start(dto.partnerId);
  }

  @Public()
  @Throttle({ default: { limit: 4, ttl: 60_000 } })
  @Post("code")
  code(@Body() dto: PartnerIdDto) {
    return this.partnerAuth.sendCode(dto.partnerId);
  }
}

/**
 * What a partner can do once signed in: see their own referrals and stats, and add documents or a note to them.
 * Never another partner's cases or the internal CRM's data.
 */
@Controller("partner")
@Public()
@UseGuards(PartnerAuthGuard)
export class PartnerPortalController {
  constructor(
    private portal: PartnerPortalService,
    private cases: LeadsService,
  ) {}

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post("leads/:id/files")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 25 * 1024 * 1024, files: 1 } }))
  upload(@CurrentPartner() partner: PartnerAuthUser, @Param("id") id: string, @UploadedFile() file: Express.Multer.File, @Body("caption") caption?: string) {
    return this.cases.partnerUpload(partner.id, id, file, caption);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("leads/:id/note")
  note(@CurrentPartner() partner: PartnerAuthUser, @Param("id") id: string, @Body("text") text: string) {
    return this.cases.partnerNote(partner.id, id, text);
  }

  @Get("me")
  me(@CurrentPartner() partner: PartnerAuthUser) {
    return this.portal.me(partner.id);
  }

  @Get("stats")
  stats(@CurrentPartner() partner: PartnerAuthUser) {
    return this.portal.stats(partner.id);
  }

  @Get("leads")
  leads(@CurrentPartner() partner: PartnerAuthUser) {
    return this.portal.leads(partner.id);
  }

  @Get("payouts")
  payouts(@CurrentPartner() partner: PartnerAuthUser) {
    return this.portal.payouts(partner.id);
  }

  @Get("commission-structure")
  rateCard() {
    return this.portal.rateCard();
  }
}

/** Staff: email a partner their Partner ID and the sign-in link. */
@Controller("partners/:id/portal-id")
export class PartnerAccessController {
  constructor(private mail: PartnerMail) {}

  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post("email")
  email(@Param("id") id: string, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.mail.welcomeFromStaff(id, user, ip);
  }
}
