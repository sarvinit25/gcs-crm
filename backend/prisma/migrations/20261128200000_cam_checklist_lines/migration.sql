-- Papers the credit memo needs that the checklists never asked for, so neither staff nor customers knew to send them.
INSERT INTO "DocumentType" ("id", "name", "category", "description", "applicantTypes", "sortOrder", "active", "updatedAt")
SELECT 'dt_cam_running_loans', 'Running loans: sanction letter and latest statement (SOA) for each', 'Sanction letter', 'Every loan being repaid now: the sanction letter and a statement of account from the start to today. Skip if there are none.', ARRAY[]::"ChecklistApplicantType"[], 300, true, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "DocumentType" WHERE "id" = 'dt_cam_running_loans' OR lower("name") = lower('Running loans: sanction letter and latest statement (SOA) for each'));
INSERT INTO "_DocumentTypeToLoanProduct" ("A", "B")
SELECT d."id", p."id" FROM "DocumentType" d, "LoanProduct" p WHERE d."id" = 'dt_cam_running_loans' AND p."slug" IN ('home-loan','balance-transfer','loan-against-property','lease-rental-discounting','dlod','project-funding','micro-lap','business-loan','cgtmse','machine-loan','working-capital-term-loan','cash-credit','overdraft-limit','professional-loan') AND NOT EXISTS (SELECT 1 FROM "_DocumentTypeToLoanProduct" x JOIN "DocumentType" e ON e."id" = x."A" WHERE x."B" = p."id" AND e."name" ILIKE 'Existing loan sanction%')
ON CONFLICT DO NOTHING;
INSERT INTO "DocumentType" ("id", "name", "category", "description", "applicantTypes", "sortOrder", "active", "updatedAt")
SELECT 'dt_cam_gst_cert', 'GST registration certificate', 'Business proof', 'If the business is registered under GST.', ARRAY['PROPRIETORSHIP','PARTNERSHIP','PRIVATE_LIMITED','LLP']::"ChecklistApplicantType"[], 301, true, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "DocumentType" WHERE "id" = 'dt_cam_gst_cert' OR lower("name") = lower('GST registration certificate'));
INSERT INTO "_DocumentTypeToLoanProduct" ("A", "B")
SELECT d."id", p."id" FROM "DocumentType" d, "LoanProduct" p WHERE d."id" = 'dt_cam_gst_cert' AND p."slug" IN ('home-loan','balance-transfer','loan-against-property','lease-rental-discounting','dlod','project-funding','micro-lap','business-loan','cgtmse','machine-loan','working-capital-term-loan','cash-credit','overdraft-limit','professional-loan')
ON CONFLICT DO NOTHING;
INSERT INTO "DocumentType" ("id", "name", "category", "description", "applicantTypes", "sortOrder", "active", "updatedAt")
SELECT 'dt_cam_udyam', 'Udyam registration certificate', 'Business proof', 'If the business has one.', ARRAY['PROPRIETORSHIP','PARTNERSHIP','PRIVATE_LIMITED','LLP']::"ChecklistApplicantType"[], 302, true, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "DocumentType" WHERE "id" = 'dt_cam_udyam' OR lower("name") = lower('Udyam registration certificate'));
INSERT INTO "_DocumentTypeToLoanProduct" ("A", "B")
SELECT d."id", p."id" FROM "DocumentType" d, "LoanProduct" p WHERE d."id" = 'dt_cam_udyam' AND p."slug" IN ('home-loan','balance-transfer','loan-against-property','lease-rental-discounting','dlod','project-funding','micro-lap','business-loan','cgtmse','machine-loan','working-capital-term-loan','cash-credit','overdraft-limit','professional-loan')
ON CONFLICT DO NOTHING;
INSERT INTO "DocumentType" ("id", "name", "category", "description", "applicantTypes", "sortOrder", "active", "updatedAt")
SELECT 'dt_cam_firm_pan', 'Firm or company PAN card', 'KYC', 'The PAN of the business itself.', ARRAY['PARTNERSHIP','PRIVATE_LIMITED','LLP']::"ChecklistApplicantType"[], 303, true, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "DocumentType" WHERE "id" = 'dt_cam_firm_pan' OR lower("name") = lower('Firm or company PAN card'));
INSERT INTO "_DocumentTypeToLoanProduct" ("A", "B")
SELECT d."id", p."id" FROM "DocumentType" d, "LoanProduct" p WHERE d."id" = 'dt_cam_firm_pan' AND p."slug" IN ('home-loan','balance-transfer','loan-against-property','lease-rental-discounting','dlod','project-funding','micro-lap','business-loan','cgtmse','machine-loan','working-capital-term-loan','cash-credit','overdraft-limit','professional-loan')
ON CONFLICT DO NOTHING;
INSERT INTO "DocumentType" ("id", "name", "category", "description", "applicantTypes", "sortOrder", "active", "updatedAt")
SELECT 'dt_cam_coapp_kyc', 'Co-applicant: PAN and Aadhaar', 'KYC', 'For everyone applying along with you. Skip if you are applying alone.', ARRAY[]::"ChecklistApplicantType"[], 304, true, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "DocumentType" WHERE "id" = 'dt_cam_coapp_kyc' OR lower("name") = lower('Co-applicant: PAN and Aadhaar'));
INSERT INTO "_DocumentTypeToLoanProduct" ("A", "B")
SELECT d."id", p."id" FROM "DocumentType" d, "LoanProduct" p WHERE d."id" = 'dt_cam_coapp_kyc' AND p."slug" IN ('home-loan','balance-transfer','loan-against-property','lease-rental-discounting','dlod','project-funding','micro-lap','business-loan','cgtmse','machine-loan','working-capital-term-loan','cash-credit','overdraft-limit','professional-loan')
ON CONFLICT DO NOTHING;
INSERT INTO "DocumentType" ("id", "name", "category", "description", "applicantTypes", "sortOrder", "active", "updatedAt")
SELECT 'dt_cam_tax_receipt', 'Latest property tax receipt', 'Property papers', 'For the property in this loan.', ARRAY[]::"ChecklistApplicantType"[], 305, true, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "DocumentType" WHERE "id" = 'dt_cam_tax_receipt' OR lower("name") = lower('Latest property tax receipt'));
INSERT INTO "_DocumentTypeToLoanProduct" ("A", "B")
SELECT d."id", p."id" FROM "DocumentType" d, "LoanProduct" p WHERE d."id" = 'dt_cam_tax_receipt' AND p."slug" IN ('home-loan','balance-transfer','loan-against-property','lease-rental-discounting','dlod','project-funding','micro-lap')
ON CONFLICT DO NOTHING;
-- Three mutual-fund papers belonged to no loan type, so they were asked of everyone. They belong to loans against securities.
INSERT INTO "_DocumentTypeToLoanProduct" ("A", "B")
SELECT d."id", p."id" FROM "DocumentType" d, "LoanProduct" p
WHERE p."slug" = 'loan-against-securities' AND d."name" IN ('Latest mutual fund statement / Consolidated Account Statement (CAS)', 'Folio details for units to be pledged', 'Confirmation the scheme is on the lender''s approved AMC/fund list')
AND NOT EXISTS (SELECT 1 FROM "_DocumentTypeToLoanProduct" x WHERE x."A" = d."id")
ON CONFLICT DO NOTHING;
