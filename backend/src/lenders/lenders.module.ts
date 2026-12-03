import { Module } from "@nestjs/common";
import { LendersController, PublicLendersController } from "./lenders.controller";
import { LoanProductsController } from "./loan-products.controller";
import { LendersService } from "./lenders.service";
import { LenderContactsController } from "./lender-contacts.controller";
import { LenderContactsService } from "./lender-contacts.service";
import { LenderCodesController } from "./lender-codes.controller";
import { LenderCodesService } from "./lender-codes.service";
import { LenderMergeService } from "./lender-merge.service";
import { LenderRetentionService } from "./lender-retention.service";

@Module({
  controllers: [LendersController, PublicLendersController, LoanProductsController, LenderContactsController, LenderCodesController],
  providers: [LendersService, LenderContactsService, LenderCodesService, LenderMergeService, LenderRetentionService],
})
export class LendersModule {}
