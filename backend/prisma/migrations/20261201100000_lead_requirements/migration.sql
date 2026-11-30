-- One loan a lead asked for, with its own amount (a caller may want several).
CREATE TABLE "LeadRequirement" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "loanProductId" TEXT,
    "productName" TEXT NOT NULL,
    "amount" DECIMAL(14,2),
    "source" TEXT NOT NULL DEFAULT 'staff',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LeadRequirement_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LeadRequirement_leadId_productName_key" ON "LeadRequirement"("leadId", "productName");
CREATE INDEX "LeadRequirement_leadId_idx" ON "LeadRequirement"("leadId");
CREATE INDEX "LeadRequirement_loanProductId_idx" ON "LeadRequirement"("loanProductId");
ALTER TABLE "LeadRequirement" ADD CONSTRAINT "LeadRequirement_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LeadRequirement" ADD CONSTRAINT "LeadRequirement_loanProductId_fkey" FOREIGN KEY ("loanProductId") REFERENCES "LoanProduct"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- Every lead that already has a loan and amount gets that as its one requirement.
INSERT INTO "LeadRequirement" ("id", "leadId", "loanProductId", "productName", "amount", "source")
SELECT 'lr_' || l."id", l."id", l."loanProductId", p."name", l."amount", 'existing'
FROM "Lead" l JOIN "LoanProduct" p ON p."id" = l."loanProductId";
