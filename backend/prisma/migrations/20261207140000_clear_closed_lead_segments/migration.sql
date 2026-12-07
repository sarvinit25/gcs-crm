-- Leads that were already Converted or Lost kept an old Hot/Warm/Cold label. Closed leads have no priority.
UPDATE "Lead"
SET "segment" = NULL, "segmentNote" = 'Closed', "segmentLocked" = false
WHERE "status" IN ('CONVERTED', 'LOST') AND "segment" IS NOT NULL;
