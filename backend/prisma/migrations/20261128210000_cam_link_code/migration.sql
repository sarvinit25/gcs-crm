-- The emailed one-time code that opens a customer's CAM link (only its hash is kept).
ALTER TABLE "CamCase" ADD COLUMN "otpHash" TEXT,
ADD COLUMN "otpExpiresAt" TIMESTAMP(3),
ADD COLUMN "otpAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "otpSentAt" TIMESTAMP(3);
