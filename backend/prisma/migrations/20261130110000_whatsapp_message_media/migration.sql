-- A photo or file a customer sent on WhatsApp, linked to its message so the inbox can show it.
ALTER TABLE "WhatsAppMessage" ADD COLUMN "mediaKey" TEXT, ADD COLUMN "mediaMime" TEXT, ADD COLUMN "mediaName" TEXT;
