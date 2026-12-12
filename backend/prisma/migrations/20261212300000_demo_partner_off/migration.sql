-- The demo partner is switched off, so it leaves every list. Kept, not deleted.
UPDATE "SourcingPartner" SET "active" = false WHERE "name" ILIKE 'demo partner%';
