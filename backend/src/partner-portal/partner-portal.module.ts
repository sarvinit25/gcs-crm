import { Module } from "@nestjs/common";
import { PassportModule } from "@nestjs/passport";
import { AuthModule } from "../auth/auth.module";
import { AlertsModule } from "../alerts/alerts.module";
import { LeadsModule } from "../leads/leads.module";
import { PartnerMail } from "./partner-mail.service";
import { PartnerAccessController, PartnerAuthController, PartnerPortalController } from "./partner-portal.controller";
import { PartnerAuthService } from "./partner-auth.service";
import { PartnerPortalService } from "./partner-portal.service";
import { PartnerJwtStrategy } from "./partner-jwt.strategy";

@Module({
  imports: [PassportModule, AuthModule, AlertsModule, LeadsModule],
  controllers: [PartnerAuthController, PartnerPortalController, PartnerAccessController],
  providers: [PartnerAuthService, PartnerPortalService, PartnerMail, PartnerJwtStrategy],
})
export class PartnerPortalModule {}
