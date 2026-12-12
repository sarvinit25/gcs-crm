-- Go-live: lead, loan-file and sanction numbers run from 1 again, in the same order, with the gaps left by deleted test
-- records closed. The old numbers are kept in "NumberingBeforeGoLive" so this can be undone. Imported old leads
-- (numbered from 1,000,000) are left alone. Invoice and partner-application numbers are not touched.
CREATE TABLE "NumberingBeforeGoLive" ("kind" TEXT NOT NULL, "id" TEXT NOT NULL, "oldNo" INTEGER NOT NULL, "newNo" INTEGER NOT NULL, PRIMARY KEY ("kind", "id"));

INSERT INTO "NumberingBeforeGoLive"
  SELECT 'Lead', "id", "leadNo", row_number() OVER (ORDER BY "leadNo") FROM "Lead" WHERE "leadNo" < 1000000;
INSERT INTO "NumberingBeforeGoLive"
  SELECT 'Application', "id", "seq", row_number() OVER (ORDER BY "seq") FROM "Application";
INSERT INTO "NumberingBeforeGoLive"
  SELECT 'Sanction', "id", "seq", row_number() OVER (ORDER BY "seq") FROM "Sanction";

-- Through negative numbers first, so no two rows ever hold the same number on the way.
UPDATE "Lead" t SET "leadNo" = -b."newNo" FROM "NumberingBeforeGoLive" b WHERE b."kind" = 'Lead' AND b."id" = t."id";
UPDATE "Lead" SET "leadNo" = -"leadNo" WHERE "leadNo" < 0;
UPDATE "Application" t SET "seq" = -b."newNo" FROM "NumberingBeforeGoLive" b WHERE b."kind" = 'Application' AND b."id" = t."id";
UPDATE "Application" SET "seq" = -"seq" WHERE "seq" < 0;
UPDATE "Sanction" t SET "seq" = -b."newNo" FROM "NumberingBeforeGoLive" b WHERE b."kind" = 'Sanction' AND b."id" = t."id";
UPDATE "Sanction" SET "seq" = -"seq" WHERE "seq" < 0;

-- The next new record follows on from the last number.
SELECT setval(pg_get_serial_sequence('"Lead"', 'leadNo'), COALESCE((SELECT max("leadNo") FROM "Lead" WHERE "leadNo" < 1000000), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('"Application"', 'seq'), COALESCE((SELECT max("seq") FROM "Application"), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('"Sanction"', 'seq'), COALESCE((SELECT max("seq") FROM "Sanction"), 0) + 1, false);
