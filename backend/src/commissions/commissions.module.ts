import { Module } from "@nestjs/common";
import { DocumentsModule } from "../documents/documents.module";
import {
  CommissionsController,
  DisbursementCommissionController,
} from "./commissions.controller";
import { CommissionsService } from "./commissions.service";
import { PayoutStatementController } from "./payout-statement.controller";

@Module({
  imports: [DocumentsModule],
  controllers: [CommissionsController, DisbursementCommissionController, PayoutStatementController],
  providers: [CommissionsService],
})
export class CommissionsModule {}
