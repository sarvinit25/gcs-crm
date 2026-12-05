-- Each payment made to a person against their share of a commission (there can be several part payments).
CREATE TABLE "SplitPayment" (
    "id" TEXT NOT NULL,
    "splitId" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "reference" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SplitPayment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SplitPayment_splitId_idx" ON "SplitPayment"("splitId");
ALTER TABLE "SplitPayment" ADD CONSTRAINT "SplitPayment_splitId_fkey" FOREIGN KEY ("splitId") REFERENCES "CommissionSplit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
