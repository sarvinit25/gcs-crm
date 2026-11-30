ALTER TABLE "Applicant" ADD COLUMN "details" JSONB;
ALTER TABLE "Reference" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'PERSONAL';
ALTER TABLE "Reference" ADD COLUMN "applicantId" TEXT;
ALTER TABLE "ExistingLoan" ADD COLUMN "details" JSONB;
ALTER TABLE "Application" ADD COLUMN "sheetProperty" JSONB;
CREATE TABLE "SheetTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fields" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SheetTemplate_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SheetTemplate_name_key" ON "SheetTemplate"("name");
