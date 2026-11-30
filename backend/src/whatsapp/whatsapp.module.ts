import { DocumentAskService } from "./document-ask.service";
import { ChecklistModule } from "../checklist/checklist.module";
import { Module } from "@nestjs/common";
import { LeadsModule } from "../leads/leads.module";
import { DocumentsModule } from "../documents/documents.module";
import { AssistantModule } from "../assistant/assistant.module";
import { LoanProfileModule } from "../loan-profile/loan-profile.module";
import { BriefsService } from "./briefs.service";
import { ChatInsightService } from "./chat-insight.service";
import { ConversationsService } from "./conversations.service";
import { InboundService } from "./inbound.service";
import { IntakeNudgeService } from "./intake/intake-nudge.service";
import { IntakeService } from "./intake/intake.service";
import { MediaService } from "./media.service";
import { CaLegalDesk } from "./ca-legal.service";
import { NotificationEngine } from "./notification-engine.service";
import { TemplatesService } from "./templates.service";
import {
  ConversationsController,
  NotificationLogsController,
  TemplatesController,
  WhatsAppSetupController,
  WhatsAppWebhookController,
} from "./whatsapp.controller";
import { WHATSAPP_PROVIDER, createWhatsAppProvider } from "./whatsapp.provider";

@Module({
  imports: [ChecklistModule, LeadsModule, AssistantModule, DocumentsModule, LoanProfileModule],
  controllers: [
    WhatsAppWebhookController,
    ConversationsController,
    TemplatesController,
    NotificationLogsController,
    WhatsAppSetupController,
  ],
  providers: [
    { provide: WHATSAPP_PROVIDER, useFactory: createWhatsAppProvider },
    ConversationsService,
    InboundService,
    IntakeService,
    IntakeNudgeService,
    ChatInsightService,
    MediaService,
    CaLegalDesk,
    DocumentAskService,
    NotificationEngine,
    TemplatesService,
    BriefsService,
  ],
  exports: [WHATSAPP_PROVIDER, ConversationsService],
})
export class WhatsAppModule {}
