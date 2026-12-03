import { Module } from "@nestjs/common";
import { LeadsModule } from "../leads/leads.module";
import { VoiceWebhookController } from "./voice.controller";
import { VoiceCallsController } from "./voice-calls.controller";
import { CallReader } from "./call-reader";
import { OutboundController } from "./outbound/outbound.controller";
import { OutboundService } from "./outbound/outbound.service";
import { SarvamCampaign } from "./outbound/sarvam-campaign";
import { VoiceService } from "./voice.service";

@Module({
  imports: [LeadsModule],
  controllers: [VoiceWebhookController, VoiceCallsController, OutboundController],
  providers: [VoiceService, CallReader, OutboundService, SarvamCampaign],
})
export class VoiceModule {}
