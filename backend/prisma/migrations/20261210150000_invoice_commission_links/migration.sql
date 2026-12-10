ALTER TABLE "InvoiceLine" ADD COLUMN "commissionId" TEXT, ADD COLUMN "splitId" TEXT;
CREATE INDEX "InvoiceLine_commissionId_idx" ON "InvoiceLine"("commissionId");
CREATE INDEX "InvoiceLine_splitId_idx" ON "InvoiceLine"("splitId");
ALTER TABLE "CommissionReceipt" ADD COLUMN "invoicePaymentId" TEXT;
ALTER TABLE "SplitPayment" ADD COLUMN "invoicePaymentId" TEXT;
