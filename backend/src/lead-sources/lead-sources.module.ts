import { Module } from "@nestjs/common";
import { LeadSourcesService } from "./lead-sources.service";

/** The list of channels leads can be credited to. It has no screen: it is only read, for the lead forms, the import sheet and marketing. */
@Module({ providers: [LeadSourcesService], exports: [LeadSourcesService] })
export class LeadSourcesModule {}
