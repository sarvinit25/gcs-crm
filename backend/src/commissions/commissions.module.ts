import { Module } from "@nestjs/common";
import {
  CommissionsController,
  DisbursementCommissionController,
} from "./commissions.controller";
import { CommissionsService } from "./commissions.service";
import { PayoutStatementController } from "./payout-statement.controller";

@Module({
  controllers: [CommissionsController, DisbursementCommissionController, PayoutStatementController],
  providers: [CommissionsService],
})
export class CommissionsModule {}
