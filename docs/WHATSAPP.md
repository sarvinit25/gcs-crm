# WhatsApp in the CRM

Menu: **Messaging → WhatsApp Inbox, WhatsApp setup.** (The Notification templates and Notification logs pages were removed; notices still go out as before.)

## What it does
- **Inbox** — every customer thread, searchable, with "Needs me (human takeover)". Staff see only threads on their own leads and files; Admin and Manager see all. Replies are free-form for 24 hours after the customer's last message (WhatsApp's rule); after that, and to start a chat, only an approved template can be sent.
- **Chatbot** — customers: `hi`, `status`, `agent`, `help`; anything else is flagged for a person. Team members (a number matching an active user's phone) get the CRM assistant, limited to what their own login can see. Those chats are not stored in the inbox.
- **Notifications** — templates fire when a lead is created, a file changes stage or is rejected, a sanction is approved, a payout is recorded; plus morning and evening briefs to the admin's phone. Every message, sent or held back, is in **Notification logs** with the reason.
- A stranger who writes in becomes a lead (source `whatsapp`) and appears in the inbox.

## Connecting it (needs the client's Meta account)
1. In the Meta developer app, add the WhatsApp product and a phone number. Note the **Phone number ID**, **WABA ID**, create a permanent **access token** (System User), and the app's **App secret**. Pick any **verify token** phrase.
2. Put them in the backend environment (`ops/backend.env.production.example`) and restart.
3. In Meta → WhatsApp → Configuration set the callback URL to `https://<site>/crm/api/public/whatsapp/webhook`, the verify token, and subscribe to **messages**.
4. **WhatsApp setup** shows "Connected" and which credentials are set. Send a test from the same page.
5. **Notification templates → Send to Meta** for each template you will use. Meta must approve each one (minutes to a day). **Refresh from Meta** reads the verdicts. Rewording an approved template makes it a new one that must be approved again.

## Decisions to make
- **One webhook per Meta app.** The website's Ria assistant currently answers WhatsApp through its own webhook. Pointing Meta at the CRM instead moves answering to the CRM chatbot (commands above, then a person). To keep Ria, keep the website as the receiver and the CRM inbox stays empty until the website forwards messages to it — not built.
- **Customer messages are off by default** (Settings → WhatsApp). Turn on only once customers have consented — the enquiry form does not yet carry a WhatsApp consent line.
- **Documents sent by customers** (PDF, JPG, PNG, WebP, HEIC, up to 15 MB) are downloaded from Meta, checked by their contents, kept in the private storage bucket and listed under "Files received" on the lead, with a download button. Nothing is read out of them. Voice notes and videos cannot be opened; Ria says so kindly and carries on.

## Not built
Callbacks module, Telegram, "Sales Agent" knowledge base, attaching documents by WhatsApp, and webhook forwarding from the website.

## Customer loan profile (the interview)

The question list lives in one place: `backend/src/loan-profile/profile-schema.ts` (sections 1–10: loan requirement,
applicant, income, additional earner, property, other property, rental, existing loans, credit, previous application).
The AI may word each question its own way, but every answer is read against the form and only an allowed option,
number or text is stored (as `lp-…` answers on the lead, shown with the lead's other answers).

- WhatsApp: the customer types **apply**; **stop** pauses (answers stay saved), **apply** resumes where they left off.
- Telecaller / staff: `GET /leads/:id/loan-profile` (progress, next question, answers) and `POST /leads/:id/loan-profile/answer` `{ reply, key? }`.
- Website assistant (Ria): `GET /public/loan-profile/schema`, `GET /public/loan-profile/:leadId/next?token=…`, `POST /public/loan-profile/:leadId/answer` `{ reply, token }` using the lead's follow-up token.
- Needs `OPENAI_API_KEY` only for the friendlier wording and for reading loosely written replies; without it the plain wording and reader are used.

## Shorter first chat (five loans)
For Home Loan, Loan Against Property, Business Loan, Overdraft Limit and Personal Loan the WhatsApp assistant no longer asks the per-loan detail of a first enquiry (each running loan's bank, size, rate and age; a second "declined before" question; a second earner and rent asked separately; salary mode and similar). One total monthly EMI is asked instead. These stay on the website form and for the call-back, and are still saved if the customer volunteers them. When the loan is a balance transfer, top-up or refinance, the existing loan's details are still asked. The list is `LATER` in `backend/src/whatsapp/intake/intake.engine.ts`; other loans are unchanged.

### Also in the shorter chat
- **Other loans:** the shared repeated questions are left for the call-back on every loan (each running loan in detail, "declined before", rent asked apart from other income, co-applicant mobile, employer name, salary mode). Loan-specific questions are untouched, and the second earner is still asked on loans other than the five.
- **Professionals:** a customer who says they are a professional (doctor, CA, consultant) is not asked GST, turnover, bank statements, monthly credits, constitution, industry or vintage.
- **Conflicts:** if the customer says something that disagrees with a saved answer (a different age band, say) and it is not a clear correction, the saved answer stays and the lead gets a "To confirm on the call" row for staff.
- A declined application with another lender now shows as a review reason for staff.
- Late payments are covered by the one credit-report question; the amount left on a mortgage waits for the call unless the loan is a transfer. Drop-line overdraft gets the same trim.
- Business loans and overdrafts still ask annual turnover. Total monthly EMI is offered as ranges with 'Type exact amount'; a range is saved as a range.
- The lead page shows an **Initial loan assessment** with points to confirm on the call (`whatsapp/intake/team-summary.ts`).
