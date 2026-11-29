ALTER TABLE "Application" ADD COLUMN "rejectionReason" TEXT;
ALTER TABLE "Application" ADD COLUMN "rejectedAt" TIMESTAMP(3);
ALTER TABLE "Application" ADD COLUMN "portalShared" TEXT[] DEFAULT ARRAY[]::TEXT[];
