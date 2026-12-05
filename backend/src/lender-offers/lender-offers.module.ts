import { Module } from "@nestjs/common";
import { DocumentsModule } from "../documents/documents.module";
import { LenderPoliciesModule } from "../lender-policies/lender-policies.module";
import { LenderOffersController } from "./lender-offers.controller";
import { LenderOffersService } from "./lender-offers.service";
import { LeadsModule } from "../leads/leads.module";
import { OfferImportService } from "./offer-import.service";
import { OfferReaderService } from "./offer-reader.service";

@Module({
  imports: [DocumentsModule, LenderPoliciesModule, LeadsModule],
  controllers: [LenderOffersController],
  providers: [LenderOffersService, OfferReaderService, OfferImportService],
})
export class LenderOffersModule {}
