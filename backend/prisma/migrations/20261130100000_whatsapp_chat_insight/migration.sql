ALTER TABLE "WhatsAppConversation" ADD COLUMN "insight" JSONB;
ALTER TABLE "WhatsAppConversation" ADD COLUMN "insightAt" TIMESTAMP(3);
ALTER TABLE "WhatsAppConversation" ADD COLUMN "insightUpTo" TIMESTAMP(3);
