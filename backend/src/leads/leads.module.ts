import { Module } from "@nestjs/common";
import { LeadsController, PublicLeadsController } from "./leads.controller";
import { TeamsModule } from "../teams/teams.module";
import { LeadSourcesModule } from "../lead-sources/lead-sources.module";
import { DocumentsModule } from "../documents/documents.module";
import { LeadsService } from "./leads.service";
import { RemarksFill } from "./remarks-fill";
import { TurnstileService } from "./turnstile.service";

@Module({
  imports: [TeamsModule, LeadSourcesModule, DocumentsModule],
  controllers: [LeadsController, PublicLeadsController],
  providers: [LeadsService, TurnstileService, RemarksFill],
  exports: [LeadsService, TurnstileService],
})
export class LeadsModule {}
