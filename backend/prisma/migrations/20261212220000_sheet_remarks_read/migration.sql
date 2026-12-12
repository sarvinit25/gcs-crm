-- Kept before the call notes are read into empty boxes, so it can be put back; and the list of leads already read.
CREATE SCHEMA IF NOT EXISTS golive_backup;
CREATE TABLE golive_backup.lead_before_remarks AS
  SELECT "id", "questionnaire", "amount", "loanProductId", "monthlyIncome", "employerName", "designation", "currentExperienceYears", "employmentType"
  FROM "Lead" WHERE "importBatch" LIKE 'sheet-%';
CREATE TABLE golive_backup.remarks_read ("leadId" text PRIMARY KEY);
