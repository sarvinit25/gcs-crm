ALTER TABLE "Application" ADD COLUMN "portalOtpHash" TEXT;
ALTER TABLE "Application" ADD COLUMN "portalOtpExpiresAt" TIMESTAMP(3);
ALTER TABLE "Application" ADD COLUMN "portalOtpAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Application" ADD COLUMN "portalOtpSentAt" TIMESTAMP(3);
