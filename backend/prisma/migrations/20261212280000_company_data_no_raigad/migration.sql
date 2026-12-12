-- Company data 2017: Baramati and Raigad district are not wanted either. Panvel and Taloja are Navi Mumbai and stay.
-- Archived, not deleted; leads already worked are left alone.
UPDATE "Lead" l SET "archivedAt" = now()
  WHERE l."channel" = 'Company data 2017' AND l."archivedAt" IS NULL AND l."status" = 'NEW'
    AND NOT EXISTS (SELECT 1 FROM "FollowUp" f WHERE f."leadId" = l."id")
    AND (
      coalesce(l."city", '') ~* '(raigad|raigarh|baramati|khopoli|alibag|mahad|roha)'
      OR coalesce(l."address", '') ~* 'baramati[^a-z]*$'
    )
    AND coalesce(l."address", '') !~* '(panvel|taloj)';
