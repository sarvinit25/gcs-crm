CREATE TABLE "DsaPartner" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "sharePercent" DECIMAL(5,2) NOT NULL DEFAULT 100,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DsaPartner_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DsaPartner_name_key" ON "DsaPartner"("name");
CREATE TABLE "DsaSheet" (
  "id" TEXT NOT NULL,
  "partnerId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "columns" JSONB NOT NULL,
  "rows" JSONB NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DsaSheet_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "DsaSheet_partnerId_idx" ON "DsaSheet"("partnerId");
ALTER TABLE "DsaSheet" ADD CONSTRAINT "DsaSheet_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "DsaPartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- A share of a listed payout (95% of 1.45%) needs more than two decimals.
ALTER TABLE "Commission" ALTER COLUMN "grossRate" TYPE DECIMAL(7,4);
