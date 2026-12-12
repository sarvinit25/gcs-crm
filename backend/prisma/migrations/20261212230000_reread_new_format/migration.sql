-- The newer call-note format was read wrongly: put those few leads back and let them be read again.
CREATE TEMP TABLE reread AS
  SELECT DISTINCT f."leadId" FROM "FollowUp" f JOIN golive_backup.lead_before_remarks b ON b."id" = f."leadId"
  WHERE f."note" ILIKE '%Loan Product Required%';
UPDATE "Lead" l SET "questionnaire" = b."questionnaire", "monthlyIncome" = b."monthlyIncome", "employerName" = b."employerName",
    "designation" = b."designation", "currentExperienceYears" = b."currentExperienceYears"
  FROM golive_backup.lead_before_remarks b WHERE b."id" = l."id" AND l."id" IN (SELECT "leadId" FROM reread);
DELETE FROM golive_backup.remarks_read WHERE "leadId" IN (SELECT "leadId" FROM reread);
DROP TABLE reread;
