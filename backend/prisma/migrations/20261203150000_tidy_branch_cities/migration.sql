-- "Mumbai - Bandra", "Surat-3", "Mumbai Head Office": the town stays clean, the full name moves to the branch.
UPDATE "LenderContact"
SET "branch" = COALESCE("branch", btrim("city")),
    "city" = btrim(regexp_replace(regexp_replace(split_part(regexp_replace("city", '\s*[-–/]\s*', '|', 'g'), '|', 1), '\s+\d+$', ''), '\s+[Hh]ead [Oo]ffice$', ''))
WHERE "city" ~ '[-–/]' OR "city" ~ '\s+\d+$' OR "city" ~* '\s+head office$';
UPDATE "LenderContact" SET "city" = 'Yamunanagar' WHERE "city" = 'Yamuna Nagar';
UPDATE "LenderContact" SET "city" = 'Pune', "branch" = COALESCE("branch", "city") WHERE "city" IN ('Pune Pimpri', 'Pune Shivaji Nagar');
