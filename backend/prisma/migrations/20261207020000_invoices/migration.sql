CREATE TABLE "Invoice" (
  "id" TEXT NOT NULL,
  "direction" TEXT NOT NULL,
  "number" TEXT,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "invoiceDate" DATE NOT NULL,
  "dueDate" DATE,
  "partyName" TEXT NOT NULL,
  "partyGstin" TEXT,
  "partyPan" TEXT,
  "partyStateCode" TEXT,
  "partyAddress" TEXT,
  "lenderId" TEXT,
  "partnerId" TEXT,
  "sacCode" TEXT,
  "reverseCharge" BOOLEAN NOT NULL DEFAULT false,
  "gstRate" DECIMAL(5,2) NOT NULL DEFAULT 18,
  "tdsRate" DECIMAL(5,2) NOT NULL DEFAULT 2,
  "subtotal" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "cgst" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "sgst" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "igst" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "total" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "tds" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "net" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "notes" TEXT,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Invoice_direction_number_key" ON "Invoice"("direction", "number");
CREATE INDEX "Invoice_direction_invoiceDate_idx" ON "Invoice"("direction", "invoiceDate");

CREATE TABLE "InvoiceLine" (
  "id" TEXT NOT NULL,
  "invoiceId" TEXT NOT NULL,
  "srNo" INTEGER NOT NULL,
  "description" TEXT NOT NULL,
  "loanAmount" DECIMAL(14,2),
  "ratePercent" DECIMAL(8,4),
  "amount" DECIMAL(14,2) NOT NULL,
  CONSTRAINT "InvoiceLine_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "InvoiceLine_invoiceId_idx" ON "InvoiceLine"("invoiceId");
ALTER TABLE "InvoiceLine" ADD CONSTRAINT "InvoiceLine_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "InvoicePayment" (
  "id" TEXT NOT NULL,
  "invoiceId" TEXT NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "paidOn" DATE NOT NULL,
  "mode" TEXT,
  "reference" TEXT,
  "note" TEXT,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InvoicePayment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "InvoicePayment_invoiceId_idx" ON "InvoicePayment"("invoiceId");
ALTER TABLE "InvoicePayment" ADD CONSTRAINT "InvoicePayment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
