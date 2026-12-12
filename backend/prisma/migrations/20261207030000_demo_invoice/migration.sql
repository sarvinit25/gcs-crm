-- A sample invoice with a part payment, so the Invoices screen can be seen working. Numbered DEMO-001 so it never uses a real GCS number; cancel or delete it from the screen when no longer needed.
INSERT INTO "Invoice" ("id","direction","number","status","invoiceDate","partyName","partyGstin","partyStateCode","partyAddress","sacCode","gstRate","tdsRate","subtotal","cgst","sgst","igst","total","tds","net","notes","updatedAt")
VALUES ('demo-invoice-001','RAISED','DEMO-001','ISSUED',CURRENT_DATE,'Apnarupee Fin India Private Limited (DEMO)','27AAYCS0901K1ZX','27','Mumbai, Maharashtra','997119',18,2,6187.81,556.90,556.90,0,7301.61,123.76,7177.85,'Demo invoice for illustration only.',CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;
INSERT INTO "InvoiceLine" ("id","invoiceId","srNo","description","loanAmount","ratePercent","amount")
VALUES ('demo-invoice-001-l1','demo-invoice-001',1,'Sample Customer - HDFC Bank',687534,0.9,6187.81)
ON CONFLICT DO NOTHING;
INSERT INTO "InvoicePayment" ("id","invoiceId","amount","paidOn","mode","reference","note")
VALUES ('demo-invoice-001-p1','demo-invoice-001',3000,CURRENT_DATE,'NEFT','DEMO-UTR','Part payment (demo)')
ON CONFLICT DO NOTHING;
