-- Invoices we receive may repeat a number (a supplier can use one number on several invoices); only the ones we raise stay unique.
DROP INDEX IF EXISTS "Invoice_direction_number_key";
CREATE UNIQUE INDEX "Invoice_raised_number_key" ON "Invoice"("number") WHERE "direction" = 'RAISED';
CREATE INDEX "Invoice_direction_number_idx" ON "Invoice"("direction", "number");

-- Extra payslip lines (an addition or cut, a fixed amount or a percentage of salary), and the manual "other cut" kept apart from them.
ALTER TABLE "PayrollRecord" ADD COLUMN "extraLines" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "PayrollRecord" ADD COLUMN "otherCut" DECIMAL(12,2) NOT NULL DEFAULT 0;
UPDATE "PayrollRecord" SET "otherCut" = GREATEST("deductions" - "lossOfPay", 0);
