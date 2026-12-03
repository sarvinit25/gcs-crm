ALTER TABLE "SourcingPartner" ADD COLUMN "otpHash" TEXT;
ALTER TABLE "SourcingPartner" ADD COLUMN "otpExpiresAt" TIMESTAMP(3);
ALTER TABLE "SourcingPartner" ADD COLUMN "otpAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "SourcingPartner" ADD COLUMN "otpSentAt" TIMESTAMP(3);
