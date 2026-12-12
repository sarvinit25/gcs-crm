-- A CA or legal enquiry is not a loan: which team it is for, and what is wanted.
ALTER TABLE "Lead" ADD COLUMN "serviceDivision" TEXT, ADD COLUMN "serviceName" TEXT;
CREATE INDEX "Lead_serviceDivision_idx" ON "Lead"("serviceDivision");
-- enquiries already received from the website's CA & Legal forms
UPDATE "Lead" SET "serviceDivision" = 'CA & Legal', "serviceName" = left(substring("notes" from 'Service: ([^\n]+)'), 200)
  WHERE "source" = 'ca-legal-enquiry' AND "loanProductId" IS NULL;
