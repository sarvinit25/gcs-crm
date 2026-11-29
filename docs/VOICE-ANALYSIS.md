# How a phone call is read and accepted into the CRM

When Sarvam's end-of-call message arrives, the CRM does two things. The first is fast and always runs. The second is slower and optional.

## 1. Preset checks (always, instant)
`backend/src/voice/call-analysis.ts`
- The transcript is split into agent and caller turns. Only the caller's words count as evidence.
- **Name**: the agent's own names (Jiya, Ria, Gia, the firm's name, "Phone enquiry") are never used as the lead's name. A name that is not in the transcript is kept but flagged.
- **City**: kept, but flagged if it is not in the transcript.
- **Amount**: the figures the caller actually said (lakh, crore, k, Cr, L) beat the summary's figure. One said figure replaces a different reported one (and is flagged); several said figures are only flagged.
- What is flagged is written on the lead as `NEEDS A CHECK: …`; what is missing as `Still missing: …`.

## 2. Reading the form answers (only when needed, Sarvam)
`backend/src/voice/call-reader.ts`, runs **after** the webhook has already answered, so Sarvam is never kept waiting.
- Runs only if `SARVAM_API_KEY` is on the server, the setting **"Read phone-call transcripts for form answers"** is on (default on), and the caller said at least ~25 words.
- The loan is taken from the call's loan type, else guessed from the caller's words, else the lead's loan.
- Only the loan's still-open form questions are sent, with the transcript. PAN, Aadhaar, OTP and account numbers are scrubbed first. Model: `sarvam-105b`, or `SARVAM_LLM_MODEL`.
- The model's output is a **draft**. Each answer is kept only if: the question exists and is open for this loan; the quoted evidence is in the caller's words; amounts have a figure; the value is valid for that question; it is not a back-reference like "same". Everything else is listed on the lead as "not saved, check on the call-back".
- Saved answers go on the lead as `ai-telecaller-form` answers. An answer already there (staff, website, WhatsApp) is **never replaced**. A summary row "Read from the phone call" says what was kept and what was not.
- Name, city and amount are filled only if still blank, and only from words the caller said.

If Sarvam is down, slow or returns rubbish, the lead is still created from the preset checks; nothing is lost.

## Not covered
No real Sarvam call is made by the tests (the network call is mocked). Try one real call and check the lead before relying on it.
