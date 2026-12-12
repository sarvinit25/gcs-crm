-- enquiries already received from the website's CIBIL forms
UPDATE "Lead" SET "serviceDivision" = 'CIBIL', "serviceName" = CASE "source" WHEN 'cibil-advisory' THEN 'CIBIL advisory' ELSE 'Credit report (CIBIL or other bureau)' END
  WHERE "source" IN ('cibil-advisory', 'cibil-report-request') AND "loanProductId" IS NULL AND "serviceDivision" IS NULL;
