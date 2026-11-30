import { Module } from "@nestjs/common";
import { PassportModule } from "@nestjs/passport";
import { AlertsModule } from "../alerts/alerts.module";
import { AuthModule } from "../auth/auth.module";
import { ChecklistModule } from "../checklist/checklist.module";
import { DocumentsModule } from "../documents/documents.module";
import { BorrowerAccessController, BorrowerAuthController, BorrowerPortalController } from "./borrower-portal.controller";
import { BorrowerAccessMail } from "./borrower-access-mail.service";
import { BorrowerAuthService } from "./borrower-auth.service";
import { BorrowerFilesService } from "./borrower-files.service";
import { BorrowerPortalService } from "./borrower-portal.service";
import { BorrowerJwtStrategy } from "./borrower-jwt.strategy";

@Module({
  imports: [PassportModule, AuthModule, AlertsModule, ChecklistModule, DocumentsModule],
  controllers: [BorrowerAuthController, BorrowerPortalController, BorrowerAccessController],
  providers: [BorrowerAuthService, BorrowerPortalService, BorrowerFilesService, BorrowerAccessMail, BorrowerJwtStrategy],
})
export class BorrowerPortalModule {}
