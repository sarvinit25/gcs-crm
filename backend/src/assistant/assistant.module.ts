import { Module } from "@nestjs/common";
import { LeadsModule } from "../leads/leads.module";
import { ApplicationsModule } from "../applications/applications.module";
import { LenderPoliciesModule } from "../lender-policies/lender-policies.module";
import { ChecklistModule } from "../checklist/checklist.module";
import { SearchModule } from "../search/search.module";
import { AssistantController } from "./assistant.controller";
import { AssistantService } from "./assistant.service";

@Module({
  imports: [ChecklistModule, LenderPoliciesModule, LeadsModule, ApplicationsModule, SearchModule],
  controllers: [AssistantController],
  providers: [AssistantService],
  exports: [AssistantService],
})
export class AssistantModule {}
