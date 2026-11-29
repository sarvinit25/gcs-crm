// Plain readings of what a customer typed about the basics (amount, city, what they are), decided in code so that a change
// is never lost or saved as the answer to some other question. Pure, so it can be tested without a chat.
import { parseMoney } from "./intake.engine";

export type Change = { kind: "amount"; value: number } | { kind: "city"; value: string; sure: boolean } | null;

const FIGURE = /(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?(?:\s*(?:lakhs?|lacs?|lk|crores?|cr|thousand|k|l)\b)?)/i;
/** "make the amount 70 lakh", "change my loan amount to 1 crore": an instruction about the loan amount. */
const AMOUNT_CHANGE = /\b(?:make|change|update|correct|increase|reduce|revise|set)\b[^.;?]{0,20}?\b(?:loan amount|amount|loan)\b(?! (?:tenure|emi|rate))\s*(?:to|as|=|:)?\s*(?=₹|rs|inr|\d)|\b(?:loan )?amount\s+(?:should be|is now|will be|ko)\s*(?=₹|rs|inr|\d)/i;

const PLACE = "([A-Za-z]+(?: [A-Za-z]+){0,2}?)";
const END = "(?=\\s*(?:$|[.!,;]|\\bnot\\b|\\bnow\\b|\\binstead\\b))";
/** "my city is Pune", "change the city to Pune": said outright. */
const CITY_SET = new RegExp(`\\b(?:my city is|city is|(?:change|update|correct)(?: my| the)? city (?:to|as))\\s+(?:actually |now )?${PLACE}${END}`, "i");
/** "I am in Nashik", "I live in Nashik": may be where they are today, so it is confirmed before anything changes. */
const CITY_SOFT = new RegExp(`^\\s*(?:no[, ]+|actually[, ]+)?(?:i am|i'm|im|i)\\s+(?:now )?(?:in|from|live in|living in|stay in|staying in|based in|am based in)\\s+${PLACE}(?:\\s+(?:now|actually))?[\\s.!]*$`, "i");
const NOT_A_PLACE = /^(a|an|the|my|this|that|need|business|service|job|hurry|debt|trouble|meeting|office|home|house|same|private|government|govt|it|sales|loan|profession|process|touch|favou?r|interested|not|looking|rented|rent)\b/i;

const titled = (s: string) => s.trim().replace(/\s+/g, " ").replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** A change to the amount or city that the message states, or null. `savedCity` is what the lead holds now. */
export function readChange(typed: string, savedCity: string | null | undefined): Change {
  const text = String(typed ?? "").trim();
  if (!text || text.includes("?")) return null;
  const amount = AMOUNT_CHANGE.exec(text);
  if (amount) {
    const figure = FIGURE.exec(text.slice(amount.index + amount[0].length))?.[1];
    const value = figure ? parseMoney(figure) : null;
    return value && value >= 1000 ? { kind: "amount", value } : null;
  }
  const set = CITY_SET.exec(text);
  const soft = set ? null : CITY_SOFT.exec(text);
  const place = (set ?? soft)?.[1];
  if (!place || NOT_A_PLACE.test(place)) return null;
  const value = titled(place);
  if (value.toLowerCase() === (savedCity ?? "").trim().toLowerCase()) return null;
  // With no city saved yet, an ordinary reading takes it; there is nothing to confirm.
  if (soft && !(savedCity ?? "").trim()) return null;
  return { kind: "city", value, sure: Boolean(set) };
}

const SELF: [RegExp, string][] = [
  [/salaried/i, "Salaried"],
  [/proprietor/i, "Proprietor"],
  [/(?:a )?partner in\b/i, "Partner"],
  [/(?:a )?director\b/i, "Director"],
  [/(?:an )?nri\b/i, "NRI"],
  [/\b(?:doctor|dentist|physician|surgeon|chartered accountant|ca|architect|lawyer|advocate|consultant)\b/i, "Professional"],
];

/** "I am salaried", said in passing: what they are, when they say it of themselves. */
export function saidApplicant(typed: string): string | null {
  const m = /\b(?:i am|i'm|im)\s+(?:also )?((?:a |an )?(?:salaried|proprietor|partner in|director|nri|doctor|dentist|physician|surgeon|chartered accountant|ca|architect|lawyer|advocate|consultant))\b/i.exec(String(typed ?? ""));
  return m ? (SELF.find(([re]) => re.test(m[1]!))?.[1] ?? null) : null;
}

/** "same as before": it points back at an earlier answer, it is not "I don't know". */
export const SAME_AS_BEFORE = /^\s*(?:it(?:'s| is) )?(?:the )?same(?: as (?:before|above|earlier|i said))?[\s.!]*$|^\s*(?:as (?:before|above|earlier|i said)|wahi|pehle (?:wala|jaisa)|वही|तेच)[\s.!।]*$/i;
