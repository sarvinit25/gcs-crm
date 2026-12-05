-- Each payment received from the lender against a commission (there can be several part payments).
CREATE TABLE "CommissionReceipt" (
    "id" TEXT NOT NULL,
    "commissionId" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "reference" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CommissionReceipt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CommissionReceipt_commissionId_idx" ON "CommissionReceipt"("commissionId");
ALTER TABLE "CommissionReceipt" ADD CONSTRAINT "CommissionReceipt_commissionId_fkey" FOREIGN KEY ("commissionId") REFERENCES "Commission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
