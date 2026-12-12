# Going live with the real data

Nothing here has been run on the live server. Each step is a command; the first two change nothing.

## 0. Before
- Every real staff member has a CRM login (the DCR's callers Sourish, Mahesh, Sheetal and Sneha especially: their calls and the
  ~2,500 future follow-ups are credited to the user whose email is given to `--user`, with the caller's name in the note).
- `NOV` workbook and the company list stay outside the project folder.

## 1. Backup, and prove it restores
`ops/backup.sh`, then `ops/restore-check.sh`. Keep the backup file's path: the clean-up refuses to run without a backup made
in the last 3 hours.

## 2. Look first (read-only)
`cd backend && npm run golive:report`

Counts of every table (cleared / review / kept), every staff login and every sourcing partner. Mark which logins and partners
are real. Invoice numbering is kept as it is.

## 3. Clear the testing activity
Dry run first, then the same command with `--commit`:

```
npm run golive:clean -- --backup <backup file> --confirm-db <database name> --confirm "WIPE TEST DATA" \
  [--include AuditLog] [--delete-users a@x.com,b@y.com] [--delete-partners CODE1,CODE2]
```

- **Cleared:** leads, follow-ups, applications and everything on them (documents, sanctions, disbursements, commissions,
  invoices), WhatsApp and chat records, calls and outbound batches, website submissions, attendance and leave, partner sign-ups.
- **Kept:** staff, teams, lenders and their contacts, products, policies, DSA partners, settings, website content, templates, partners.
- **Review list** (kept unless named in `--include`): audit log, do-not-call list, payout statement, API usage, payroll,
  testimonials, marketing spend, lender offers, case outcomes.
- Lead, file, sanction and partner-sign-up numbers start again from 1. Imported old leads are numbered from 1,000,000, so the
  first lead made in the CRM is number 1.
- Uploaded files in storage are not removed by this; remove them separately.

## 4. Bring in the calling data
```
npm run legacy:stage  -- "<DCR workbook>" <private folder outside the project>
npm run legacy:import -- --people <folder>/people.jsonl --batch dcr-2026-11 --user <email>             # dry run
npm run legacy:import -- --people <folder>/people.jsonl --batch dcr-2026-11 --user <email> --limit 200 --commit   # pilot, check it
npm run legacy:import -- --people <folder>/people.jsonl --batch dcr-2026-11 --user <email> --commit
```
Undo: `npm run legacy:import -- --batch dcr-2026-11 --rollback --commit`.

The Remarks column's pasted blank questionnaire ("Type of loan Req - HL / LAP / ...") is cut off; only the caller's note is kept.
On the 20 Nov 2026 workbook: 46,623 rows, 40,255 people (22,147 live, 11,153 archived, 6,955 with no mobile), 2,518 old case files,
27,667 call entries.

## 5. The company list by city
Last, from Leads, "Import by city". It skips numbers already in the CRM, so do-not-call and not-interested numbers from the DCR are not added again.
