-- CA and legal enquiries that joined a lead already on the books, or came by WhatsApp or a call, get the tag too.
UPDATE "Lead" l SET "serviceDivision" = 'CA & Legal', "serviceName" = left(a."value", 200)
  FROM "LeadAnswer" a WHERE a."leadId" = l."id" AND a."key" = 'ca-legal-service' AND l."serviceDivision" IS NULL;
UPDATE "Lead" l SET "serviceDivision" = 'CA & Legal', "serviceName" = left(substring(w."detail" from 'Service: ([^\n]+)'), 200)
  FROM "WebsiteSubmission" w WHERE w."leadId" = l."id" AND w."form" = 'ca-legal-enquiry' AND l."serviceDivision" IS NULL;
