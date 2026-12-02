-- "Agra 1", "Agra 2" are branches of Agra: keep the number in the branch, the town clean.
UPDATE "LenderContact"
SET "branch" = COALESCE("branch", btrim("city")),
    "city" = btrim(regexp_replace("city", '\s+\d+$', ''))
WHERE "city" ~ '\s+\d+$';
