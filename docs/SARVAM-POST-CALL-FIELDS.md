# Sarvam post-call analysis (Block 2): the fields the CRM reads

Add these as fields in the agent's post-call analysis (the "analysis" or "output variables" step), each with the description shown. The names must be exactly as written: the CRM looks for them. A field the call did not touch should be empty (null), never a guess.

The prompt no longer tells the agent to "mark" anything. These fields are filled afterwards, from what was said on the call.

```
  "full_name": "the applicant's name exactly as the caller said it, else null. Never the agent's own name (Ria, Riya, Jiya)",
  "city": "the city the caller lives in, else null",
  "loan_type": "the loan or service they asked for, in their words, else null",
  "loan_requirements": "a list, one item for EACH different loan the caller asked for, each as {loan_type, amount_inr}: for example [{loan_type: Home loan, amount_inr: 19000000}, {loan_type: Education loan, amount_inr: 2000000}]. amount_inr is the amount the caller said for THAT loan, as a rupee number, else null. One item if they wanted one loan",
  "other_clients": "ONLY when the call was about more than one person (a father, a partner, a friend who each want a loan): a list with one item for each OTHER person, each as {full_name, loan_requirements: [{loan_type, amount_inr}]}. The caller themselves is not in this list. Empty if the call was about one person. Each person becomes a separate lead, so a name must really have been said on the call",
  "loan_amount_inr": "the loan amount the caller said, as a rupee number (40 lakh = 4000000), else null. Never a salary, an EMI or a property price",
  "employment_type": "salaried, self_employed or nri, else null",
  "monthly_income_inr": "monthly take-home or income the caller said, as a rupee number, else null",
  "employer_or_company": "employer or business name, else null",
  "years_in_current_job": "number of years, else null",
  "business_type": "business or profession, else null",
  "business_vintage_years": "years the business has run, else null",
  "annual_turnover_inr": "rupee number, else null",
  "existing_emi_total_inr": "total EMI paid per month, rupee number, else null",
  "cibil_score": "the score the caller said, else null",
  "property_type": "flat, shop, office, plot, factory and so on, else null",
  "property_value_inr": "approximate value or price, rupee number, else null",
  "property_has_existing_loan": "yes or no, else null",
  "co_applicant": "who applies with them and what they do, in a few words, else null",
  "email": "the email address the caller gave, else null",
  "age_or_birth_year": "else null",
  "work_phone_number": "a separate number the caller gave for their work, digits only, else null",
  "callback_phone_number": "a number the caller asked to be called back on, if it is not the number they called from, digits only, else null",
  "callback_time_preference": "when they want the call back, in their words (for example tomorrow morning, after 6 pm), else null",
  "service_interest": "one of: loan, cibil, ca_legal, partner, both (loan and CA or legal), other",
  "ca_legal_service": "the CA or legal service they asked about, in a few words, else null",
  "ca_legal_need": "what the matter is, in one or two sentences, else null",
  "human_callback_requested": "true if the caller asked to talk to a person, else false",
  "do_not_call": "true if the caller asked not to be called again, else false",
  "not_interested": "true if the caller said they are not interested, else false",
  "round_reached": "how far the questions got: round1, core_list, loan_list or none",
  "key_concerns_or_questions": "any question the caller asked that needs an expert (will I get the loan, which bank, the rate), one line each, else null"
```

Notes:
- `phone_number` stays as the number the call came from (Sarvam fills it).
- `user_name` is not needed. If the agent has a variable called `user_name`, clear its default value: a leftover default (such as "Manan") is the name the CRM would otherwise put on a caller who never gave theirs.
