-- Company data 2017: only Mumbai, Navi Mumbai, Thane, Pune and the areas around them are wanted.
-- The rest is archived (not deleted), so it leaves every list and can be brought back. Leads already worked are left alone.
UPDATE "Lead" l SET "archivedAt" = now()
  WHERE l."channel" = 'Company data 2017' AND l."archivedAt" IS NULL AND l."status" = 'NEW'
    AND NOT EXISTS (SELECT 1 FROM "FollowUp" f WHERE f."leadId" = l."id")
    AND NOT (
      coalesce(l."city", '') ~* '(mumbai|bombay|thane|pune|pimpri|chinchwad|bhosari|chakan|hadapsar|hadsapar|viman nagar|kalyan|dombivli|ulhasnagar|bhiwandi|bhiaandi|bhayand|bhayend|mira road|vasai|virar|panvel|kharghar|vashi|palghar|boisar|raigad)'
      OR (
        regexp_replace(coalesce(l."pincode", ''), '\D', '', 'g') ~ '^(400|401|410|411|412|421)[0-9]{3}$'
        AND coalesce(l."city", '') !~* '(nagpur|nashik|nasik|aurangabad|kolhapur|jalgaon|satara|ahmed|amrav|sangli|raipur|solapur|akola|jalna|dhule|goa|panjim)'
      )
    );
