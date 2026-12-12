-- Archive a WhatsApp chat without deleting it (additive).
ALTER TABLE "WhatsAppConversation" ADD COLUMN "archivedAt" TIMESTAMP(3);
CREATE INDEX "WhatsAppConversation_archivedAt_idx" ON "WhatsAppConversation"("archivedAt");
