-- A switched-off lender stays in the Inactive list for 15 days. After that it is deleted, or, when loan files,
-- outcomes or flyers still refer to it, kept in the database and never shown.
ALTER TABLE "Lender" ADD COLUMN "inactiveSince" TIMESTAMP(3), ADD COLUMN "hiddenAt" TIMESTAMP(3);

-- Lenders already switched off: count from the merge date written in the notes, otherwise from today.
UPDATE "Lender"
SET "inactiveSince" = COALESCE((substring("notes" from 'Merged into .* on (\d{4}-\d{2}-\d{2}) and switched off'))::timestamp, now() AT TIME ZONE 'utc')
WHERE "active" = false;
