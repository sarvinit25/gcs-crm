# Outbound calls: the AI agent phones a list of numbers

Upload a list in the CRM (**Telecaller**, then the **Outbound** switch at the top). The numbers are checked, sent to a Sarvam campaign, and the AI phone agent calls them, first asks the same basic questions every enquiry gets (name, service, amount, city, kind of work), then, if the person is happy to go on, the detailed second-form questions for the loan that suits them, and books a call with an expert. Every call comes back to the CRM the same way an inbound call does: a lead (or an update to an existing lead), the transcript, the loans asked for, and the follow-up email to the team.

## How it fits together
- **Sarvam does the calling.** A campaign (the agent, the phone number, the calling hours, the retries) is made once in the Sarvam dashboard. Sarvam documents a "Stream cohort" call that adds numbers to a running campaign; the CRM uses it.
- **The CRM does the list.** It reads the file, throws out bad numbers, repeats and anyone on the do-not-call list, avoids numbers sent in the last 3 days, asks the sender to confirm the people may be called, and then streams the rest. Each person gets an id that comes back on the call, so the result lands on the right person.
- **Results come back by the webhook you already set up** (`docs/VOICE.md`). Nothing new is needed there. The CRM shows, per list, how many are waiting, spoke, did not answer or failed, and how many became leads.

## One-time set up
1. **A separate outbound agent in Sarvam.** Create a new agent for outbound calls (do not reuse the inbound one) and paste `docs/SARVAM-OUTBOUND-PROMPT.txt` as its prompt (it is the inbound agent's prompt with an outbound opening: Round 1 basic questions, then Round 2 core list and the loan's own list; it is long, about 45,000 characters, so check Sarvam accepts it). Add the post-call fields from `docs/SARVAM-POST-CALL-FIELDS.md`.
2. **Agent variables.** Give the agent these variables (the names must match): `customer_name`, `city` and `loan_interest` (add `loan_amount` too if you want, and list it in `SARVAM_OUTBOUND_VARIABLES`). If you use different names, set `SARVAM_OUTBOUND_VARIABLES` (a comma list) on the server to the ones that exist: the CRM only sends those.
3. **Create the campaign** in the Sarvam dashboard (Deploy → Campaigns): the outbound agent, your phone number, the calling days and hours, the retries (busy and no answer are worth a second try), and the webhook URL from `docs/VOICE.md`. Start it. It can start with no numbers; the CRM adds them.
4. **Tell the CRM about the campaign.** Set these on the server (never paste them in chat): `SARVAM_API_KEY`, `SARVAM_ORG_ID`, `SARVAM_WORKSPACE_ID` and `SARVAM_CAMPAIGN_ID`. Restart.
5. **Test with your own numbers first.** Upload a list of two or three of your own numbers and check the calls, the transcript and the lead.

## Rules to follow (India)
Promotional calls to people are regulated by TRAI. In short: do not call numbers on the National Customer Preference Register (do-not-call) unless they have agreed to hear from you, call only in the permitted hours (9 am to 9 pm), say who is calling, and stop when asked. The CRM keeps a **do-not-call list** (a person who says so on a call is added at once) and asks the sender to confirm each list. It does not check the national register for you: add those numbers to the list, or only upload people who asked to be contacted. Sarvam also has a do-not-call setting on campaigns: switch it on. This is guidance, not legal advice: confirm the rules for your kind of calling with your adviser.

## What the CRM does not do
- It does not start, pause or stop the campaign: Sarvam documents these only as dashboard actions. Pause the campaign there.
- It does not poll Sarvam for each number's progress: results arrive when each call ends.
- Calls cost money (Sarvam and the phone provider): watch the balance (see API usage).
