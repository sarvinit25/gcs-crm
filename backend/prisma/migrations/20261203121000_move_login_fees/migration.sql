-- A flat fee paid when the file is logged in is the login fee, not the processing fee.
UPDATE "LenderPolicy"
SET "loginFee" = btrim("processingFee"),
    "processingFee" = NULL
WHERE "loginFee" IS NULL AND "processingFee" ~* 'login';
