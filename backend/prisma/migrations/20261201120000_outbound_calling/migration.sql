-- Outbound calling: batches of numbers for the AI phone agent to call, and the numbers never to call.
CREATE TABLE "OutboundBatch" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cohortId" TEXT,
    "total" INTEGER NOT NULL DEFAULT 0,
    "sent" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    CONSTRAINT "OutboundBatch_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OutboundBatch_createdAt_idx" ON "OutboundBatch"("createdAt");
CREATE TABLE "OutboundContact" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "name" TEXT,
    "city" TEXT,
    "loanInterest" TEXT,
    "amount" DECIMAL(14,2),
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastAttemptAt" TIMESTAMP(3),
    "leadId" TEXT,
    "callId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OutboundContact_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OutboundContact_batchId_idx" ON "OutboundContact"("batchId");
CREATE INDEX "OutboundContact_phone_idx" ON "OutboundContact"("phone");
ALTER TABLE "OutboundContact" ADD CONSTRAINT "OutboundContact_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "OutboundBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "DoNotCall" (
    "phone" TEXT NOT NULL,
    "reason" TEXT,
    "source" TEXT NOT NULL DEFAULT 'staff',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DoNotCall_pkey" PRIMARY KEY ("phone")
);
