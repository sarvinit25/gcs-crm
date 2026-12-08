import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma, WhatsAppDirection } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { SettingsService } from "../../settings/settings.service";
import type { Interactive } from "../whatsapp.provider";
import { LeadsService } from "../../leads/leads.service";
import { ASKS_IF_BOT, CHANGES_MIND, ONLY_GREETING, REJECTS_LOAN, WANTS_ANOTHER_LOAN, welcomeAgain, welcomeBack } from "./chat-signals";
import { withoutSharedStart } from "./intake.options";
import { conflicts, constitutionSeed, incomeTypeSeed, answerKey, answersByKey, checkAnswer, checklistUrl, hasFigure, leadFacts, loanChoices, loanFor, loanGroups, nextQuestions, otherToSpecify, parseMoney, reviewReasons, sharedAnswers, sharesWordWith, supportedBy, resolveField, rupees, withSeeds, type Answers } from "./intake.engine";
import { LANGUAGE_NAME, detectLanguage, type Language } from "./intake.language";
import { bestNeed, loanPurposes } from "./intake.need";
import { COMPANY_FACTS } from "./company-facts";
import { readChange, saidApplicant, SAME_AS_BEFORE, type Change } from "./intake.said";
import { isReference, resolveReply } from "./intake.refs";
import { foir, ltv } from "../../credit-evaluation/credit-calcs";
import { AMOUNT_RANGES, MAIN_LOANS, YOU_ARE, asApplicant, groupLoanOptions, rangeOf, groupOptions, optionsFor, parseTap, shorten, type OptionSet, type Tap } from "./intake.options";

type Turn = { role: "user" | "assistant"; content: string };
type Chat = { role: "system" | "user" | "assistant"; content: string };

/** One thing to ask, or to look for in the customer's reply. */
type Ask = { key: string; question: string; type: string; choices?: string[]; help?: string; allowZero?: boolean; section?: string; about?: string; followUp?: { question: string; answer: string } };

type Extracted = {
  name?: string | null;
  city?: string | null;
  loan_slug?: string | null;
  loan_amount?: string | number | null;
  applicant?: string | null;
  /** True if they agree to answer more questions, false if they decline. */
  more_details?: boolean | null;
  answers?: { key?: string; value?: string; evidence?: string }[] | null;
  /** The customer says an earlier answer was wrong and gives the right one. */
  corrections?: { key?: string; value?: string; evidence?: string }[] | null;
  wants_person?: boolean | null;
  shared_private_number?: boolean | null;
  their_question?: string | null;
  /** The range the customer tapped for the amount, kept as an answer row. */
  amount_range_label?: string | null;
  /** The customer chose to type the loan or the amount themselves. */
  typing?: "loan" | "amount" | "emi" | null;
  /** The customer asked to see more loan types: the groups, or the loans inside one group. */
  browse?: { step: "groups" } | { step: "group"; index: number } | null;
  /** They sent a file, photo, video or voice note instead of text: its kind. */
  sent_file?: string | null;
  /** They said the loan noted is not what they want. */
  dropped_loan?: boolean;
  /** They asked whether they are talking to a person. */
  asked_bot?: boolean;
};

type ConversationRef = { id: string; leadId: string | null; name: string | null };
type Snapshot = Awaited<ReturnType<IntakeService["snapshot"]>>;
type Plan = { kind: "ask"; ask: Ask[]; left: number } | { kind: "wrap"; declined: boolean } | { kind: "handoff" };
export type IntakeReply = { text: string | null; handoff: boolean; options?: Interactive; /** Nothing to say, and nobody needs to take over (the customer only said thanks). */ silent?: boolean };

const MAX_HISTORY = 16;
/** A question the customer has not answered usefully is explained once, then skipped for the expert to cover on the call. */
const MAX_TRIES = 2;
/** However they answer, one question is not put more than this many times running. */
const MAX_SAME_QUESTION = 4;
/** Whose question it is, for the follow-up questions that are about another person ("Their monthly income"). */
const aboutKey = (key: string): string | undefined =>
  key !== "coApplicant" && /^coApplicant/.test(key) ? "the co-applicant, the person applying with the customer" : key !== "extraEarner" && /^extraEarner/.test(key) ? "the other earning member of the family whose income is counted" : undefined;
/** Words that say an earlier answer is being changed. Without them nothing is ever treated as a correction. */
const CORRECTION_WORDS = /\b(correct|correction|actually|i meant|i mean|instead|wrong|mistake|sorry|change|changed|update|updated|rather|galat|sahi nahi|badal|badlo|badla|make it|should be|is now|are now|has changed|have changed)\b|\bnot\b.{0,40}\b(but|it is|its|it's)\b/i;
/** After a break this long the customer is welcomed back before the next question. */
const RETURN_AFTER_MS = 6 * 60 * 60 * 1000;
const LATE_NOTE = "Added later on WhatsApp";
const SAID_NOTE = "Also said in the chat";
const QUESTIONS_NOTE = "Questions for the expert";
const GENERIC_NAME = /^(whatsapp enquiry|unknown)$/i;
/** The answer rows that record the short first part and the choice to go on. */
const ROW_YOU_ARE = "You are";
/** The amount for the summary: an exact amount the customer typed always beats the range they tapped earlier (or on an earlier enquiry). */
export function amountLine(amount: unknown, rangeLabel: string | null): string | null {
  const n = Number(amount ?? 0);
  if (!n) return rangeLabel ? `amount wanted (the range chosen): ${rangeLabel}` : null;
  const fromRange = AMOUNT_RANGES.some((r) => r.value === n);
  return fromRange && rangeLabel ? `amount wanted (the range chosen): ${rangeLabel}` : `amount: ${rupees(n)}`;
}

const ROW_MORE = "Agreed to answer more questions";
const CIBIL_LABEL = "Roughly what is your CIBIL score?";
/** A message that only says thanks or ok, in the languages we write in. */
const JUST_THANKS = /^\s*(ok|okay|k|thanks?|thank you|thanks a lot|thx|ty|great|fine|cool|dhanyavad|dhanyawad|shukriya|bahut dhanyavad|theek hai|thik hai|ji|धन्यवाद|बहुत धन्यवाद|शुक्रिया|ठीक है|जी|आभारी आहे|ठीक आहे|ok thanks|okay thanks|ok thank you)[\s.!🙏👍]*$/i;
/** They say they are done with questions ("I'll tell the rest on the call"). Needs clear wording, so an ordinary answer is never mistaken for it. */
export const STOP_ASKING = /\b(on (the )?(call|phone)|during (the )?call|call (par|pe|mein|me)|no more questions|stop asking|enough questions|don'?t ask|do not ask|dont ask|that'?s all|thats all|nothing more|rest (later|on)|baaki (call|baad)|bas (ab|itna|itne)|ab nahi|nahi batana)\b|कॉल पर|कॉल में|बाद में बताऊंगा|बस इतना/i;
/** After "not now", only these words bring the questions back. Writing again, even "hi", does not. */
export const RESUME_ASKING = /\b(continue|go ahead|go on|ask (me|away)|more questions|ask now|chalo|haan|haa|yes|sure|ok ask)\b|चलो|हाँ|हां|होय/i;
/** "I do not know" in the languages we write in: the question is left for the expert, never pressed. */
export const NOT_SURE = /^\s*(not sure|i('| a)?m not sure|don'?t know|do not know|dont know|no idea|not known|i don'?t have (this|that|the) (info|information)|i need (some )?(help|assistance)|need (help|assistance)|will confirm( it)? later|confirm later|skip( it| this)?|pass|nahi pata|pata nahi|maloom nahi|मुझे नहीं पता|पता नहीं|माहित नाही|माहीत नाही)[\s.!]*$/i;
/** "Leave it", "later", "I don't want to say": the question is left for the expert, whatever else the message goes on to say. */
export const LEAVE_IT = /^\s*(leave (it|this)( for now| out)?|skip (it|this)|(i('ll| will)|will) (do|share|tell|give|send)( it| this)?( with| in| on)?\s*(you |the )?(later|letter|call|expert)|(i )?(don'?t|do not) want to (disclose|share|say|tell|answer|give)|rather not (say|share|tell|answer)|not now|ask (me )?later|baad (me|mein)|chhod do|chod do)\b/i;
/** Words that mean "let me talk to a person" or "I am unhappy". The AI's own judgement is not enough to hand a chat over. */
const WANTS_PERSON = /\b(agent|human|person|real person|representative|executive|manager|call me|call back|callback|talk to|speak to|complaint|complain|fraud|cheat|cheated|useless|worst)\b|बात करनी|बात करना|कॉल करो|phone karo|call karo|baat karni|baat karna/i;
/** A plain question of their own ("is there any private funding", "do you give gold loan?"): it is answered, even if the reading missed it. */
export const DIRECT_QUESTION = /^\s*(where (is|are)|what (is|are) (your|the)|what (services|loans|do you)|who (are|is)|tell me (about|more)|which (loans|services|cities)|how (do|does|can|much)|is there|are there|is it|do you|does (gcs|your)|do u|have you|can i|can we|can you|will you|any (option|chance)|kya (aap|koi|mil))\b/i;
/** A question about rates, approval, documents or charges: only then does the reply answer one. */
const ASKS_ABOUT = /\b(where|office|address|location|timing|timings|who are|about (you|your)|company|services|what do you|tell me|website|email|cibil|is there|are there|do you|do u|have you|private (funding|finance|lender|loan)|can i|can you|could you|how do|how can|what is|what are|why|help me|rate|rates|interest|approval|approve|approved|sure|guarantee|guaranteed|eligible|eligibility|document|documents|emi|charge|charges|fee|fees|processing|how much|how long|kitna|kitne|byaj|vyaj|kab|best bank|which bank|which lender|konsa bank|kaunsa bank|kaun sa bank|can i get|will i get)\b|\?/i;

/**
 * Numbers a customer should never send in a chat. They are hidden before anything is sent to OpenAI, so the AI
 * never sees them (the message itself stays in the inbox for staff, as with any WhatsApp chat).
 */
export function scrub(text: string): string {
  return text
    .replace(/\b[A-Za-z]{5}\d{4}[A-Za-z]\b/g, "[PAN removed]")
    .replace(/\b\d{4}[ -]?\d{4}[ -]?\d{4}\b/g, "[ID number removed]")
    .replace(/\b(otp|pin|cvv|password|passcode)\b[^\n]{0,20}?\d{3,8}/gi, "[$1 removed]")
    // an account or card number: a long number after the word, or one as long as a card (a mobile number or an amount is shorter)
    .replace(/\b(account|acct|a\/c|ac no|card|ifsc)\b[^\n]{0,25}?\d{9,18}/gi, "[$1 number removed]")
    .replace(/\b\d{13,19}\b/g, "[number removed]");
}

/** A bare number typed under a numbered list ("2", "2.", "2)") is that line of the list. */
export function pickedByNumber(typed: string, lastShown: string | undefined, options: OptionSet | null): Tap | null {
  const m = /^\s*(\d{1,2})\s*[.)]?\s*$/.exec(typed);
  if (!m || !options || !/(^|\n)1\. /.test(lastShown ?? "")) return null;
  const choice = options.choices[Number(m[1]) - 1];
  return choice ? parseTap(choice.id) : null;
}

const BASIC_WORDING: Record<string, string> = {
  name: "May I have your name?",
  city: "Which city do you live or work in?",
  loan_slug: "Which loan are you looking for?",
  loan_amount: "About how much do you need?",
  applicant: "What do you do?",
  applicant_other: "Please tell us what you do.",
  more_details: "A few more questions will help us find better offers. Continue?",
};

/** What is sent when the AI writer cannot be reached: the question in plain words, with its choices, so the chat carries on. */
export function plainReply(plan: Plan, options: OptionSet | null): { text: string; options?: Interactive } {
  if (plan.kind === "wrap") return { text: "Thank you. We have noted your details, and our loan specialist will contact you about the next steps." };
  if (plan.kind !== "ask") return { text: "Thank you. A team member will message you here shortly." };
  const ask = plan.ask[0]!;
  const question = BASIC_WORDING[ask.key] ?? ask.question;
  if (!options) return { text: ask.choices?.length && ask.choices.length <= 6 ? `${question}\n\n${ask.choices.join(" / ")}` : question };
  const rows = options.choices.map((c, i) => ({ id: c.id, title: shorten(`${options.choices.length > 3 ? `${i + 1}. ` : ""}${c.english}`, options.titleLimit) }));
  const full = options.kind === "list" ? `${question}\n\n${options.choices.map((c, i) => `${i + 1}. ${c.english}`).join("\n")}`.slice(0, 1000) : question;
  return { text: full, options: options.kind === "buttons" ? { kind: "buttons", body: question, buttons: rows } : { kind: "list", body: full, button: "Choose", rows } };
}

/**
 * The WhatsApp assistant that collects a customer's details, in two parts like the website's two forms. Part 1 is short
 * (which loan, how much, name, city, what they are), one question at a time, mostly taps. Then she asks whether they
 * would like to go on; if so, Part 2 is the loan's own questions, again one at a time. The CODE decides what is asked next
 * and saves what is learned; the AI only reads the customer's typed words and words the next message in the customer's
 * own language. It is switched on in Settings -> WhatsApp.
 */
@Injectable()
export class IntakeService {
  private readonly log = new Logger("WhatsAppIntake");
  /** How many times in a row one question has gone unanswered, per chat. Kept in memory: a restart only gives a question a fresh chance. */
  /** How many times running each open question has been put. */
  private readonly asked = new Map<string, number>();
  private readonly tries = new Map<string, number>();

  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
    private config: ConfigService,
    private leads?: LeadsService,
  ) {}

  enabled() {
    return this.settings.get<boolean>("whatsapp.aiIntake") && Boolean(this.config.get<string>("OPENAI_API_KEY")?.trim());
  }

  /** The reply to send to the customer, or null if the assistant has nothing to say (a person takes over). */
  async reply(conversation: ConversationRef, replyId?: string, media?: string, opts: { another?: string } = {}): Promise<IntakeReply> {
    if (!conversation.leadId) return { text: null, handoff: false };
    const leadId = conversation.leadId;
    const turns = await this.history(conversation.id);
    if (!turns.length && !media) return { text: null, handoff: false };
    const lastTyped = [...turns].reverse().find((t) => t.role === "user" && !t.content.startsWith("(tapped)"))?.content ?? "";

    // A customer whose enquiry is complete asks for a different loan: a separate lead is started for it, and the chat moves there.
    if (!opts.another && !replyId && !media && lastTyped) {
      const switched = await this.maybeStartAnother(conversation, leadId, lastTyped);
      if (switched) return this.reply({ ...conversation, leadId: switched.leadId }, replyId, media, { another: switched.loan });
    }

    // 1. What did the customer say? A tap is exact; typed words are read by the AI.
    let before = await this.snapshot(leadId);
    // Someone who only says hello is asked what they want: not handed the last question again, and not just told we will call.
    if (!replyId && !media && !opts.another && ONLY_GREETING.test(lastTyped) && turns.some((t) => t.role === "assistant") && before.loanName) {
      const language = detectLanguage(turns);
      const spoken = language === "hi" ? "hi" : language === "mr" ? "mr" : "en";
      return { handoff: false, ...(this.toAsk(before).length ? welcomeBack(before.loanName, spoken) : welcomeAgain(before.loanName, spoken)) };
    }
    // "I need a new loan" after a finished enquiry, without saying which: the choice starts its own lead.
    if (!replyId && !media && !opts.another && this.leads && before.loanSlug && !this.toAsk(before).length && WANTS_ANOTHER_LOAN.test(lastTyped)) return { handoff: false, ...this.askNewLoan() };
    // What they chose there.
    if (replyId === "back:team") return { text: "Sure. A team member will message you here shortly.", handoff: true };
    if (replyId === "back:same") return { text: "Sure. Type anything you would like to add or ask, and our loan specialist will see it.", handoff: false };
    // A new loan after a finished enquiry is its own lead, so the first one is kept as it was.
    if (replyId === "back:new" && before.loanSlug && !this.toAsk(before).length && this.leads) {
      return { handoff: false, ...this.askNewLoan() };
    }
    if (replyId?.startsWith("newloan|")) {
      const slug = replyId.slice("newloan|".length);
      if (slug === "more") return { handoff: false, ...this.askNewLoan(true) };
      const switched = loanFor(slug) && slug !== before.loanSlug ? await this.startLead(conversation, leadId, before, slug) : null;
      if (!switched) return { text: "Please type what you need, and our team will help you with it.", handoff: false };
      return this.reply({ ...conversation, leadId: switched.leadId }, undefined, media, { another: switched.loan });
    }
    const startOver = replyId === "back:new";
    if (startOver) {
      await this.prisma.lead.update({ where: { id: leadId }, data: { loanProduct: { disconnect: true }, amount: null } });
      before = await this.snapshot(leadId);
    }
    const carryOn = replyId === "back:continue";
    if (carryOn || startOver) replyId = undefined;
    await this.recordLanguage(leadId, turns);
    // The answer to "Shall I change your city?"
    // Tapped, or "yes" / "no" typed under that question.
    const cityAsked = /^Shall I change your city from .+ to (.+)\?$/m.exec([...turns].reverse().find((t) => t.role === "assistant")?.content ?? "")?.[1];
    const typedReply = !replyId && !media && cityAsked ? (/^\s*(yes|yes please|haan|ha|ok|okay|change it)[\s.!]*$/i.test(lastTyped) ? `city:set:${cityAsked}` : /^\s*(no|nahi|keep it)[\s.!]*$/i.test(lastTyped) ? "city:keep:" : null) : null;
    const cityTap = /^city:(set|keep):(.*)$/.exec(typedReply ?? replyId ?? "");
    let confirmedCity: string | null = null;
    let keptCity = false;
    if (cityTap) {
      if (cityTap[1] === "set" && cityTap[2]) {
        confirmedCity = cityTap[2];
        await this.prisma.lead.update({ where: { id: leadId }, data: { city: confirmedCity } });
        before = await this.snapshot(leadId);
      } else keptCity = true;
      replyId = undefined;
    }
    let tap = parseTap(replyId);
    // Two loans tapped one after the other: the later pick stands, and the question already on screen is not sent again.
    if (tap?.kind === "loan" && before.loanSlug && this.toAsk(before)[0]?.key === "loan_amount") {
      const product = loanFor(tap.slug) ? await this.prisma.loanProduct.findUnique({ where: { slug: tap.slug }, select: { id: true } }) : null;
      if (product) await this.prisma.lead.update({ where: { id: leadId }, data: { loanProduct: { connect: { id: product.id } } } });
      return { text: null, handoff: false, silent: true };
    }
    // Someone who said "not now" stays at "not now" until they clearly ask to go on; just writing again does not restart the questions.
    if (!tap && !media && before.more === "No" && before.basicsDone && RESUME_ASKING.test(lastTyped)) {
      await this.writeAnswer(leadId, ROW_MORE, "Yes");
      before = await this.snapshot(leadId);
    }
    // And someone who says they will give the rest on the call is not asked anything more.
    if (!tap && !media && before.more !== "No" && before.basicsDone && STOP_ASKING.test(lastTyped)) {
      await this.writeAnswer(leadId, ROW_MORE, "No");
      before = await this.snapshot(leadId);
    }
    const asked = this.focus(before).ask;
    // "2" or "2." typed under a numbered list is a pick from that list, exactly like tapping it.
    const lastShown = [...turns].reverse().find((t) => t.role === "assistant")?.content;
    const picked = !tap && !media && !cityTap ? pickedByNumber(lastTyped, lastShown, this.focus(before).options) : null;
    if (picked) tap = picked;
    // A change to the amount or city, read in code: it is applied (or confirmed first), never taken as the open question's answer.
    let change: Change = !tap && !media && !cityTap && !picked && turns.some((t) => t.role === "assistant") ? readChange(lastTyped, before.lead?.city) : null;
    const openAbout = `${asked[0]?.key ?? ""} ${asked[0]?.question ?? ""}`;
    // Asked where something is, "I am in Thane" is the answer to that, not a move to another city.
    if (change?.kind === "city" && !change.sure && /city|locat|address|area|where/i.test(openAbout)) change = null;
    // The amount question itself takes an amount in the ordinary way.
    if (change?.kind === "amount" && asked[0]?.key === "loan_amount") change = null;
    if (change?.kind === "city" && !change.sure) {
      const from = before.lead!.city!.trim();
      const to = change.value.slice(0, 40);
      const language = detectLanguage(turns);
      const w = language === "hi" ? { body: `क्या मैं आपका शहर ${from} से बदलकर ${to} कर दूँ?`, yes: "हाँ, बदलें", no: "नहीं" } : language === "mr" ? { body: `तुमचे शहर ${from} ऐवजी ${to} करू का?`, yes: "हो, बदला", no: "नको" } : { body: `Shall I change your city from ${from} to ${to}?`, yes: "Yes, change it", no: `No, keep it` };
      return { handoff: false, text: w.body, options: { kind: "buttons", body: w.body, buttons: [{ id: `city:set:${to}`, title: w.yes }, { id: `city:keep:`, title: w.no }] } };
    }
    // "continue" after a reminder or a break just carries on with the open question: it is not an answer to it.
    const resume = carryOn || startOver || !tap && !media && Boolean(asked[0]) && /^\s*(continue|go ahead|resume|chalo|haan chalo|yes continue)[\s.!]*$/i.test(lastTyped);
    // "Not sure" or "skip" on a question the form allows to skip: noted for the expert, and the chat moves on without pressing.
    let notSure = false;
    const open = asked[0];
    const basicKeys = ["name", "city", "loan_slug", "loan_amount", "applicant", "applicant_other"];
    if (!tap && !media && !cityTap && open && !basicKeys.includes(open.key) && (NOT_SURE.test(lastTyped) || LEAVE_IT.test(lastTyped))) {
      const real = open.key.endsWith("__other") ? open.key.replace(/__other$/, "") : open.key;
      const field = before.loanSlug ? loanFor(before.loanSlug)?.fields.find((f) => f.key === real) : undefined;
      if (field) {
        await this.writeAnswer(leadId, field.label, open.key.endsWith("__other") ? "Other (not specified)" : "Not sure (the expert will confirm)");
        notSure = true;
        before = await this.snapshot(leadId);
      }
    }
    // A file, photo or voice note cannot be read here: nothing is learned from it, and the same question is asked again.
    // If the reader cannot be reached, nothing is learned from this message and the chat carries on: it is not ended.
    const extracted: Extracted = media ? { sent_file: media } : tap ? this.fromTap(tap, before) : notSure || resume || cityTap ? {} : change ? {} : ((await this.extract(turns, asked, before)) ?? {});
    if (media && media.startsWith("not_saved")) await this.writeAnswer(leadId, "Tried to send a file on WhatsApp", `${media.replace(/_/g, " ")} (not kept: ask for it on the call)`);
    let loanChanged: string | null = null;
    // These are decided on the customer's LATEST typed message only, in code, so an old message cannot keep raising them.
    if (!tap && !media && !cityTap) {
      const latest = await this.prisma.whatsAppMessage.findFirst({
        where: { conversationId: conversation.id, direction: WhatsAppDirection.IN, type: "text", body: { not: null } },
        orderBy: { createdAt: "desc" },
        select: { body: true },
      });
      const raw = latest?.body ?? "";
      extracted.shared_private_number = scrub(raw) !== raw;
      extracted.asked_bot = ASKS_IF_BOT.test(raw);
      if (extracted.asked_bot) extracted.their_question = null;
      // "I don't need a home loan" / "I want a new loan": the loan noted is replaced by the one they name, or asked for again.
      const another = WANTS_ANOTHER_LOAN.test(raw);
      if (before.loanSlug && (another || REJECTS_LOAN.test(raw))) {
        const named = bestNeed(raw.replace(REJECTS_LOAN, " "));
        const product = named && named !== before.loanSlug && loanFor(named) ? await this.prisma.loanProduct.findUnique({ where: { slug: named }, select: { id: true } }) : null;
        await this.prisma.lead.update({ where: { id: leadId }, data: { loanProduct: product ? { connect: { id: product.id } } : { disconnect: true }, ...(another && { amount: null }) } });
        if (product) loanChanged = loanFor(named!)!.title;
        else extracted.dropped_loan = true;
        extracted.loan_slug = null;
        before = await this.snapshot(leadId);
      } else if (before.loanSlug && CHANGES_MIND.test(raw)) {
        const said = typeof extracted.loan_slug === "string" && loanFor(extracted.loan_slug) ? extracted.loan_slug : bestNeed(raw);
        if (said && said !== before.loanSlug && loanFor(said)) {
          const product = await this.prisma.loanProduct.findUnique({ where: { slug: said }, select: { id: true } });
          if (product) {
            await this.prisma.lead.update({ where: { id: leadId }, data: { loanProduct: { connect: { id: product.id } } } });
            loanChanged = loanFor(said)!.title;
            before = await this.snapshot(leadId);
          }
        }
      }
      extracted.wants_person = Boolean(extracted.wants_person) && WANTS_PERSON.test(raw);
      if (!ASKS_ABOUT.test(raw)) extracted.their_question = null;
      if (!extracted.their_question && !extracted.asked_bot && !extracted.wants_person && DIRECT_QUESTION.test(raw)) extracted.their_question = raw.slice(0, 200);
    }
    // A first message often says several things at once ("40 lakh home loan"); after that only what was asked counts, so a
    // price or an EMI mentioned in passing is never taken for the loan amount.
    const firstMessage = !turns.some((t) => t.role === "assistant");
    const allowed = new Set(tap?.kind === "answer" ? [tap.key] : asked.map((a) => a.key));
    for (const a of asked) if (a.key.endsWith("__other")) allowed.add(a.key.replace(/__other$/, ""));
    if (firstMessage) ["loan_slug", "loan_amount", "name", "city", "applicant"].forEach((k) => allowed.add(k));
    // Continuing the chat is the customer's consent to be contacted about this enquiry: kept on the lead, once, with the date.
    if (turns.every((t) => t.role === "user") && !media) await this.recordConsent(leadId);
    const self = !tap && !media && !cityTap && !before.applicant ? saidApplicant(lastTyped) : null;
    if (self) {
      extracted.applicant = self;
      allowed.add("applicant");
    }
    const volunteer = new Set(this.openAhead(before, asked).map((f) => f.key));
    const { saved, figures, rejected, corrected } = await this.apply(leadId, extracted, allowed, tap || media || cityTap ? "" : lastTyped, volunteer);
    if (change?.kind === "amount") {
      await this.prisma.lead.update({ where: { id: leadId }, data: { amount: change.value } });
      saved.push("loan amount");
      figures.push(`loan amount ${rupees(change.value)}`);
      corrected.push(`loan amount: ${rupees(change.value)}`);
    }
    const newCity = confirmedCity ?? (change?.kind === "city" ? change.value : null);
    if (newCity) {
      if (!confirmedCity) await this.prisma.lead.update({ where: { id: leadId }, data: { city: newCity } });
      saved.push("city");
      corrected.push(`city: ${newCity}`);
    }
    if (loanChanged) {
      saved.push("loan");
      corrected.push(`loan: ${loanChanged}`);
    }

    // "What do you do?" answered "Other" is followed by what exactly, in their own words.
    if (!tap && !media && asked[0]?.key === "applicant_other" && lastTyped.trim().length >= 2 && !lastTyped.includes("?")) {
      await this.writeAnswer(leadId, ROW_YOU_ARE, `Other (${NOT_SURE.test(lastTyped) || LEAVE_IT.test(lastTyped) ? "not specified" : lastTyped.trim().slice(0, 120)})`);
      saved.push("you are");
    }

    // A short reply to a free-text question (a locality, a bank, a reason) is its own answer, even if the AI did not hand it back.
    if (!tap && !media && !cityTap && asked.length === 1 && !saved.length && !corrected.length && !extracted.their_question && !extracted.wants_person && !notSure && !resume) {
      const field = before.loanSlug ? loanFor(before.loanSlug)?.fields.find((f) => f.key === asked[0]!.key) : undefined;
      const msg = lastTyped.trim();
      // "My father owns it" is about ownership, not about where the property is.
      const aboutOwner = /ocation|ddress/.test(`${field?.key} ${field?.label}`) && /\b(own(s|er|ed)?|father|mother|wife|husband|brother)\b/i.test(msg);
      if (field?.kind === "text" && !aboutOwner && msg.length >= 2 && msg.split(/\s+/).length <= 8 && !msg.includes("?") && !JUST_THANKS.test(msg) && !NOT_SURE.test(msg) && !STOP_ASKING.test(msg) && !RESUME_ASKING.test(msg)) {
        const reading = resolveReply(field, msg, before.rows, before.loanSlug, before.lead?.city);
        if (reading.value) {
          await this.writeAnswer(leadId, field.label, reading.value.slice(0, 300));
          saved.push(field.label);
        }
      }
    }

    // What the customer said that no question took: kept for the expert, never lost. Questions they ask are kept too.
    let noted = false;
    if (!tap && !media && !cityTap && lastTyped.trim()) {
      if (extracted.their_question) {
        await this.addNote(leadId, QUESTIONS_NOTE, lastTyped);
        // Asking about another of our loans is interest worth recording by name, whatever loan the chat is on.
        const alsoWants = bestNeed(lastTyped);
        if (alsoWants && alsoWants !== before.loanSlug && loanFor(alsoWants)) await this.addNote(leadId, "Also asked about", loanFor(alsoWants)!.title);
      } else if (!saved.length && !corrected.length && !rejected && lastTyped.trim().length >= 15 && !extracted.wants_person && !JUST_THANKS.test(lastTyped) && !STOP_ASKING.test(lastTyped) && !RESUME_ASKING.test(lastTyped) && !NOT_SURE.test(lastTyped) && (/\d/.test(lastTyped) || lastTyped.trim().length >= 40)) {
        await this.addNote(leadId, SAID_NOTE, lastTyped);
        noted = true;
      } else if (firstMessage && lastTyped.trim().length >= 25) {
        await this.addNote(leadId, SAID_NOTE, lastTyped);
      }
    }

    // everything is in and they have been told an expert will call: a bare "thanks" needs no answer
    let after = await this.snapshot(leadId);
    if (!tap && JUST_THANKS.test(lastTyped) && this.toAsk(after).length === 0) return { text: null, handoff: false, silent: true };

    // What the answers say about the person goes onto the lead's own fields, so the lead lands in the right working list.
    await this.syncLead(leadId, after);

    // Someone back after a break, part way through, is welcomed back before the next question.
    const lastOut = await this.prisma.whatsAppMessage.findFirst({ where: { conversationId: conversation.id, direction: WhatsAppDirection.OUT }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
    const returning = Boolean(lastOut?.createdAt) && Date.now() - new Date(lastOut!.createdAt).getTime() > RETURN_AFTER_MS && turns.some((t) => t.role === "assistant");

    const pointsBack = !tap && !media && SAME_AS_BEFORE.test(lastTyped);
    // A question that did not get a usable answer: say once exactly what is needed, then move on instead of asking a third time.
    let retry: string | null = null;
    let skipped = notSure;
    let giveUp = false;
    const openKey = asked[0]?.key;
    const stillOpen = Boolean(openKey) && this.toAsk(after)[0]?.key === openKey;
    const noAnswer = !tap && !media && !cityTap && !notSure && !resume && !pointsBack && !corrected.length && !noted && !extracted.browse && !extracted.typing && !extracted.their_question && !extracted.wants_person && !firstMessage;
    if (openKey && stillOpen && pointsBack) retry = "They said it is the same as before, but nothing earlier answers this question. Ask them to write the actual answer.";
    if (openKey && stillOpen && noAnswer) {
      const tryKey = `${leadId}:${openKey}`;
      const n = (this.tries.get(tryKey) ?? 0) + 1;
      this.tries.set(tryKey, n);
      const field = after.loanSlug ? loanFor(after.loanSlug)?.fields.find((f) => f.key === openKey) : undefined;
      if (n >= MAX_TRIES && field) {
        await this.writeAnswer(leadId, field.label, "Not given on WhatsApp (for the expert to ask on the call)");
        this.tries.delete(tryKey);
        skipped = true;
        after = await this.snapshot(leadId);
      } else if (n >= MAX_TRIES + 1) {
        // one of the basics still unanswered: stop asking
        this.tries.delete(tryKey);
        giveUp = true;
      } else {
        retry = rejected?.hint ?? "Their reply did not answer the question.";
      }
    } else if (openKey && !stillOpen) {
      this.tries.delete(`${leadId}:${openKey}`);
    }

    // Whatever they say back, the same question is not put again and again: a person takes over, or it is left for the expert.
    if (openKey && stillOpen && !media && !firstMessage && !cityTap && !corrected.length && !keptCity) {
      const k = `${leadId}:${openKey}`;
      const times = (this.asked.get(k) ?? 0) + 1;
      this.asked.set(k, times);
      if (times >= MAX_SAME_QUESTION) {
        this.asked.delete(k);
        const field = after.loanSlug ? loanFor(after.loanSlug)?.fields.find((f) => f.key === openKey) : undefined;
        if (field) {
          await this.writeAnswer(leadId, field.label, "Not given on WhatsApp (for the expert to ask on the call)");
          skipped = true;
          retry = null;
          after = await this.snapshot(leadId);
        } else giveUp = true;
      }
    }

    // 2. Decide, in code, what to do next.
    let plan: Plan;
    let options: OptionSet | null = null;
    if (extracted.wants_person || giveUp) plan = { kind: "handoff" };
    else {
      const next = this.toAsk(after);
      if (next.length === 0) plan = { kind: "wrap", declined: after.more === "No" };
      else {
        const f = this.focus(after);
        const first = f.ask[0]!;
        const typeIt = extracted.typing === "loan" && first.key === "loan_slug";
        options = typeIt ? null : extracted.browse ? (extracted.browse.step === "groups" ? groupOptions() : groupLoanOptions(extracted.browse.index)) : f.options;
        const left = after.loanSlug ? nextQuestions(after.loanSlug, after.answers, 1, true).remaining : 0;
        plan = { kind: "ask", ask: f.ask, left };
      }
    }
    if (process.env.WHATSAPP_AI_DEBUG) this.log.warn(`read ${JSON.stringify(extracted)} | saved ${JSON.stringify(saved)} | next ${plan.kind}${options ? ` with ${options.kind}` : ""}`);

    // The questions have just ended (this reply is the first to find nothing left to ask): show what was noted.
    const justFinished = plan.kind === "wrap" && !plan.declined && asked.length > 0;

    // Something the customer adds after the questions are over (a figure, a correction) is kept for the expert, never lost.
    let late = false;
    if (plan.kind === "wrap" && !plan.declined && asked.length === 0 && !tap && !media && !cityTap && after.basicsDone && !extracted.wants_person && !extracted.their_question && !JUST_THANKS.test(lastTyped) && !STOP_ASKING.test(lastTyped) && !RESUME_ASKING.test(lastTyped) && (/\d/.test(lastTyped) || lastTyped.trim().length >= 25)) {
      await this.addLate(leadId, lastTyped);
      late = true;
    }

    // 3. Word the reply.
    const written = await this.write(turns, plan, extracted, saved, after, options, tap ? [] : figures, { retry, skipped, late, returning, corrected, noted, another: opts.another ?? null, resumed: resume, newSection: plan.kind === "ask" && plan.ask[0]?.section && plan.ask[0].section !== asked[0]?.section ? plan.ask[0].section : null, summary: justFinished && !late ? this.summaryOf(after) : null, checklist: justFinished && !late ? checklistUrl(this.siteUrl(), after.loanSlug, after.applicant) : null, loanHelp: Boolean(!tap && !media && !firstMessage && plan.kind === "ask" && plan.ask[0]?.key === "loan_slug" && lastTyped.trim().length > 12 && /property|flat|house|shop|office|factory|business|ghar|dukaan|घर|दुकान|व्यवसाय|मालमत्ता/i.test(lastTyped)) });
    if (!written) return { text: null, handoff: plan.kind === "handoff" };
    // A CIBIL answer of "I don't know" or "Below 650" is followed by the service that helps with it.
    const offer = saved.includes(CIBIL_LABEL) ? this.cibilOffer(after.answers["cibilKnown"]) : null;
    const add = (body: string) => `${offer}\n\n${body}`.slice(0, 1024);
    const shown = written.options && offer ? { ...written.options, body: add(written.options.body) } : written.options;
    return { text: offer ? add(written.text) : written.text, handoff: plan.kind === "handoff", ...(shown ? { options: shown } : {}) };
  }

  private cibilOffer(score: string | undefined): string | null {
    if (score === "Below 650") return `We also offer credit advisory to help you understand and work on your score: ${this.siteUrl()}/cibil-advisory`;
    if (score === "I don't know") return `We can help you check and understand your CIBIL report: ${this.siteUrl()}/cibil`;
    return null;
  }

  /** The loans to pick from for a second enquiry; their taps start a new lead. */
  private askNewLoan(all = false): { text: string; options: Interactive } {
    const body = "Which loan do you need now?";
    const shown = all ? loanChoices().filter((l) => !MAIN_LOANS.some((m) => m.slug === l.slug)).slice(0, 10) : MAIN_LOANS;
    const rows = [...shown.map((l) => ({ id: `newloan|${l.slug}`, title: shorten(l.title, 24) })), ...(all ? [] : [{ id: "newloan|more", title: "Other loans" }])];
    return { text: body, options: { kind: "list", body, button: "Choose", rows } };
  }

  /** A second lead for another loan, carrying what the customer already told us about themselves; the chat moves to it. */
  private async startLead(conversation: ConversationRef, leadId: string, snap: Snapshot, slug: string) {
    if (!this.leads) return null;
    const carry = sharedAnswers(snap.loanSlug, slug, snap.answers).map((a) => ({ key: answerKey(a.label), label: a.label.slice(0, 80), value: a.value.slice(0, 500) }));
    for (const label of [ROW_YOU_ARE, "Consent to be contacted"]) {
      const row = await this.prisma.leadAnswer.findUnique({ where: { leadId_key: { leadId, key: answerKey(label) } }, select: { value: true } });
      if (row) carry.push({ key: answerKey(label), label, value: row.value });
    }
    const created = await this.leads.startAnotherEnquiry(leadId, slug, carry);
    await this.prisma.whatsAppConversation.update({ where: { id: conversation.id }, data: { leadId: created.id } });
    return { leadId: created.id, loan: loanFor(slug)!.title };
  }

  /** The language the customer writes in, kept on the lead so staff know which language to call in. A short English reply never undoes Hindi or Marathi. */
  private async recordLanguage(leadId: string, turns: Turn[]) {
    try {
      const names: Record<Language, string> = { en: "English", hinglish: "Hindi (written in English letters)", hi: "Hindi", mr: "Marathi", "mr-roman": "Marathi (written in English letters)" };
      const language = detectLanguage(turns);
      const key = answerKey("Preferred language");
      const have = await this.prisma.leadAnswer.findUnique({ where: { leadId_key: { leadId, key } }, select: { value: true } });
      if (have?.value === names[language] || (have && language === "en")) return;
      await this.writeAnswer(leadId, "Preferred language", names[language]);
    } catch (error) {
      this.log.warn(`Could not note the language: ${(error as Error).message.slice(0, 200)}`);
    }
  }

  /** What is asked of the customer next, and the tap-to-choose options for it. The same call decides what the AI may fill in. */
  private focus(snap: Snapshot): { ask: Ask[]; options: OptionSet | null } {
    const first = this.toAsk(snap)[0];
    if (!first) return { ask: [], options: null };
    return { ask: [first], options: optionsFor(first.key, { kind: first.type as "choice", options: first.choices }) };
  }

  // -- the lead as it stands ---------------------------------------------------------------------

  private async snapshot(leadId: string) {
    const lead = await this.prisma.lead.findUnique({
      where: { id: leadId },
      select: { name: true, city: true, amount: true, loanProduct: { select: { slug: true, name: true } }, answers: { select: { key: true, value: true }, orderBy: { createdAt: "asc" } } },
    });
    const rows = lead?.answers ?? [];
    const loanSlug = lead?.loanProduct?.slug ?? null;
    const answers = answersByKey(loanSlug, rows);
    const applicant = rows.find((r) => r.key === answerKey(ROW_YOU_ARE))?.value ?? null;
    // which questions show depends on what they are
    if (applicant) answers["youAre"] = applicant;
    // "Proprietor" already says the income is self-employed and the business a proprietorship.
    const loan = loanFor(loanSlug);
    for (const seed of loan ? [incomeTypeSeed(loan, applicant), constitutionSeed(loan, applicant)] : []) if (seed && !(answers[seed.key] ?? "").trim()) answers[seed.key] = seed.value;
    const more = (rows.find((r) => r.key === answerKey(ROW_MORE))?.value as "Yes" | "No" | undefined) ?? undefined;
    const rangeLabel = rows.find((r) => r.key === answerKey("Loan amount asked (range chosen)"))?.value ?? null;
    // Part 1, in this order: the loan and the amount as tap lists, then who they are
    const missing: string[] = [];
    if (!loanSlug) missing.push("loan_slug");
    if (!lead?.amount) missing.push("loan_amount");
    if (!lead || GENERIC_NAME.test(lead.name)) missing.push("name");
    if (!lead?.city) missing.push("city");
    if (!applicant) missing.push("applicant");
    else if (applicant === "Other") missing.push("applicant_other");
    return { lead, loanSlug, loanName: lead?.loanProduct?.name ?? null, answers, rows, applicant, more, rangeLabel, missing, basicsDone: missing.length === 0 };
  }

  /** What to ask next: ONE thing. The basics first, then the loan's short list of questions. */
  private toAsk(snap: Snapshot): Ask[] {
    const basics: Record<string, Ask> = {
      name: { key: "name", question: "Their name", type: "text" },
      city: { key: "city", question: "The city they live or work in", type: "text" },
      loan_slug: { key: "loan_slug", question: "Which loan they need", type: "choice" },
      loan_amount: { key: "loan_amount", question: "How much loan they need", type: "amount" },
      applicant: { key: "applicant", question: "What they do (salaried, business owner, professional such as doctor or CA, or other)", type: "choice", choices: YOU_ARE },
      applicant_other: { key: "applicant_other", question: "They chose \"Other\". Ask what they do, in a few words", type: "text" },
    };
    const first = snap.missing[0];
    if (first) return [basics[first]!];
    // they said they will give the rest on the call
    if (snap.more === "No" || !snap.loanSlug || !loanFor(snap.loanSlug)) return [];
    const unclear = otherToSpecify(snap.loanSlug, snap.answers);
    if (unclear) return [{ key: `${unclear.key}__other`, question: `You chose "Other" for "${unclear.label}". Ask what it is, in a few words`, type: "text" }];
    const { fields } = nextQuestions(snap.loanSlug, snap.answers, 1, true);
    const loan = loanFor(snap.loanSlug);
    return fields.map((f) => {
      // "Their monthly income" is the co-applicant's, never the customer's: the wording must say so.
      const about = aboutKey(f.key);
      const controller = f.showWhen ? loan?.fields.find((c) => c.key === f.showWhen!.key) : undefined;
      const answer = controller ? snap.answers[controller.key] : undefined;
      return { key: f.key, question: f.label, type: f.kind, ...(f.options ? { choices: f.options } : {}), ...(f.help ? { help: f.help } : {}), ...(f.allowZero ? { allowZero: true } : {}), ...(f.section ? { section: f.section } : {}), ...(about ? { about } : {}), ...(controller && answer ? { followUp: { question: controller.label, answer } } : {}) } as Ask;
    });
  }

  private async history(conversationId: string): Promise<Turn[]> {
    const rows = await this.prisma.whatsAppMessage.findMany({
      where: { conversationId, type: { in: ["text", "interactive"] }, body: { not: null } },
      orderBy: { createdAt: "desc" },
      take: MAX_HISTORY,
      select: { direction: true, type: true, body: true },
    });
    return rows.reverse().map((m) => {
      const mine = m.direction === WhatsAppDirection.IN;
      // the choices staff see under a message are not part of what was said; a tap is marked, so the AI knows it was a pick
      const text = mine ? scrub(m.body ?? "") : (m.body ?? "").replace(/\n+▫[\s\S]*$/, "");
      return { role: mine ? ("user" as const) : ("assistant" as const), content: mine && m.type === "interactive" ? `(tapped) ${text}` : text };
    });
  }

  // -- job 1: understand the customer ---------------------------------------------------------

  /** A tap needs no AI: the id says exactly what was chosen. */
  private fromTap(tap: Tap, snap: Snapshot): Extracted {
    if (tap.kind === "loan") return { loan_slug: tap.slug };
    if (tap.kind === "loan-other") return { typing: "loan" };
    if (tap.kind === "loan-more") return { browse: { step: "groups" } };
    if (tap.kind === "loan-group") return { browse: { step: "group", index: tap.index } };
    // buttons from messages sent before amounts were typed
    if (tap.kind === "amount") return { loan_amount: tap.value, amount_range_label: tap.label };
    if (tap.kind === "amount-type" || tap.kind === "emi-type" || tap.kind === "emi") return {};
    if (tap.kind === "you") return { applicant: YOU_ARE[tap.index] ?? null };
    if (tap.kind === "more") return { more_details: tap.yes };
    const field = loanFor(snap.loanSlug)?.fields.find((f) => f.key === tap.key);
    const value = field?.options?.[tap.index];
    return value ? { answers: [{ key: tap.key, value }] } : {};
  }

  private async extract(turns: Turn[], asked: Ask[], snap: Snapshot, catchUp = false): Promise<Extracted | null> {
    const loans = snap.loanSlug ? "" : `\nLoans, as slug = title: what it is for (for loan_slug use the slug):\n${loanPurposes((slug) => loanFor(slug)?.title ?? slug)}`;
    // Everything already told, so nothing is asked twice and a changed detail can be spotted.
    const known = {
      ...(snap.lead && !GENERIC_NAME.test(snap.lead.name) ? { name: snap.lead.name } : {}),
      ...(snap.lead?.city ? { city: snap.lead.city } : {}),
      ...(snap.loanName ? { loan: snap.loanName } : {}),
      ...(snap.lead?.amount ? { loan_amount: rupees(Number(snap.lead.amount)) } : {}),
      ...(snap.applicant ? { applicant: snap.applicant } : {}),
    };
    const system = `You read a customer's WhatsApp messages to a loan company and pull out facts. Reply with ONE JSON object only.

Question that was just asked:
${JSON.stringify(asked)}${loans}

Other questions still open (fill one ONLY if the customer clearly states that fact in their latest message):
${JSON.stringify(this.openAhead(snap, asked).map((f) => ({ key: f.key, label: f.label, kind: f.kind, ...(f.options ? { options: f.options } : {}) })))}

Answers already given (for corrections only):
${JSON.stringify((loanFor(snap.loanSlug)?.fields ?? []).filter((f) => (snap.answers[f.key] ?? "").trim() !== "").slice(0, 70).map((f) => ({ key: f.key, label: f.label, value: snap.answers[f.key] })))}

Already known about the customer (never ask for these again; the customer may change them):
${JSON.stringify(known)}

Return: {"name": string|null, "city": string|null, "loan_slug": string|null, "loan_amount": number|null, "applicant": string|null, "more_details": boolean|null, "answers": [{"key": string, "value": string, "evidence": string}], "corrections": [{"key": string, "value": string, "evidence": string}], "wants_person": boolean, "shared_private_number": boolean, "their_question": string|null}
Rules:
${catchUp ? "- THIS IS A CATCH-UP: no question was just asked. Read ALL the customer's messages so far, not only the latest, and fill any open question they have already clearly answered. Quote their exact words as evidence.\n" : ""}- Fill only what the customer clearly said in their LATEST message(s) since the assistant last spoke, in answer to the question above. Never guess and never infer from context: if their words do not state it, leave it out. Use null or [] otherwise.
- Numbers may be written as Hindi or Marathi words, in English or Devanagari letters (ek, do, teen, paanch, das, pachchis, chabbis = 26, pachaas = 50, sau = 100; "chabbis lakh" = 26 lakh = 2600000; "डेढ़ करोड़" = 15000000). Convert them to a rupee number.
- "answers": use the exact "key" from the question above. For a question with choices, "value" must be one of the choices, written exactly. The customer may write in Hindi, Marathi or Hinglish: translate their meaning to the matching choice. For amounts give a rupee number (40 lakh = 4000000, 2 crore = 20000000). For yes/no questions use "Yes" or "No".
- applicant: only if asked, and one of: Salaried, Business Owner, Professional, Other (a shop owner, proprietor, partner or director = Business Owner; a doctor, CA or similar = Professional).
- more_details: only if asked. true if they agree to go on ("yes", "ok", "sure", "haan", "chalo", "होय"), false if they decline ("not now", "later", "no", "nahi").
- Messages marked "(tapped)" are the customer's pick from a list we showed; the text after it is the option's title.
- loan_slug: the loan whose purpose (listed above) matches what the customer says they need, even if they never name a loan: "I want to buy a flat" = home-loan, "money against my shop" = loan-against-property, "my daughter's masters abroad" = education-loan, "need to buy a truck" = commercial-vehicle. Match by meaning, in English, Hindi or Marathi. If two loans fit about equally, or it is not clear what they need, null: they will be asked.
- wants_person: true if they ask for a person or a call, or are upset.
- shared_private_number: true if they sent a PAN, Aadhaar, OTP, password, card or bank account number (these appear as [... removed]).
- "evidence": copy the EXACT words from the customer's latest message that state the answer. Do not paraphrase. If you cannot quote words that state it, do not give that answer at all. A message that is a question, a complaint or a correction is NOT an answer to the question just asked: leave "answers" empty for it.
- "corrections": only when the customer clearly says an earlier answer was wrong or changes it ("correction", "not X but Y", "actually", "I meant"). "key" must be one of the answers already given, or one of name, city, loan_amount, applicant (for those, "value" is the new name or city as plain text, or the amount as a rupee number); "value" is the new value, in the same form as an answer; "evidence" is their exact words.
- city: write it in English letters, whatever language they typed in ("डोंबिवली" is Dombivli, "ठाणे" is Thane).
- city: write the full name of the city ("mum" or "bom" means Mumbai, "blr" Bengaluru, "del" or "ndls" Delhi, "hyd" Hyderabad).
- A reply such as "same", "same as above" or "wahi" points back at something they said before. Never give the word "same" as a value: give the earlier value itself (for a place, the place they named earlier${snap.lead?.city ? `, for example ${snap.lead.city}` : ""}), or leave it out if you cannot tell which.
- their_question: a question asked in their LATEST message only (rates, approval, documents...) in a few words, else null. Do not repeat a question from an earlier message.`;
    const raw = await this.complete([{ role: "system", content: system }, ...turns], { json: true, maxTokens: 500 });
    if (raw === null) return null;
    let x: Extracted;
    try {
      x = JSON.parse(raw) as Extracted;
    } catch {
      this.log.error("The model's reading of a message was not valid JSON");
      x = {};
    }
    // The loan from what they need: if the AI hesitated but their words clearly point to one loan, take it.
    if (!snap.loanSlug && !(typeof x.loan_slug === "string" && loanFor(x.loan_slug))) {
      // Nothing said up to the point where they turned a loan down counts towards guessing the next one.
      const dropped = turns.map((t) => t.role === "user" && (REJECTS_LOAN.test(t.content) || WANTS_ANOTHER_LOAN.test(t.content))).lastIndexOf(true);
      const said = turns.slice(dropped + 1).filter((t) => t.role === "user" && !t.content.startsWith("(tapped)")).map((t) => t.content).join(" . ");
      const guess = bestNeed(said);
      if (guess && loanFor(guess)) x.loan_slug = guess;
    }
    return x;
  }

  /** Saves what was read. Returns the plain names of what was saved. */
  /** The loan and amount the chat sets are also the lead's requirement, so every source lists loans the same way. Never breaks the chat. */
  private async mirrorLoan(leadId: string) {
    try {
      await this.leads?.mirrorPrimaryRequirement?.(leadId);
    } catch (error) {
      this.log.warn(`Could not note the loan as a requirement: ${(error as Error).message.slice(0, 160)}`);
    }
  }

  private async apply(leadId: string, x: Extracted, allowed: Set<string>, typed = "", volunteer: Set<string> = new Set()) {
    const saved: string[] = [];
    /** Earlier answers the customer corrected, written as "question: new value". */
    const corrected: string[] = [];
    /** The last answer that was read but could not be used, with what was wrong with it. */
    let rejected: { key: string; label: string; hint: string } | null = null;
    /** Amounts as they were read, so they can be repeated back to the customer for a check. */
    const figures: string[] = [];
    const data: Prisma.LeadUpdateInput = {};
    const current = await this.prisma.lead.findUnique({ where: { id: leadId }, select: { name: true, city: true, amount: true } });

    const name = typeof x.name === "string" ? x.name.trim().slice(0, 120) : "";
    if (name.length >= 2 && current && GENERIC_NAME.test(current.name)) {
      data.name = name;
      saved.push("name");
    }
    // a city that was just given is welcome even when something else was asked, but it is not changed once it is set
    const city = typeof x.city === "string" ? x.city.trim().slice(0, 80) : "";
    if (city.length >= 2 && !isReference(city) && (allowed.has("city") || !current?.city)) {
      data.city = city;
      saved.push("city");
    }
    const amount = allowed.has("loan_amount") && x.loan_amount !== null && x.loan_amount !== undefined && (!typed || hasFigure(typed)) ? parseMoney(String(x.loan_amount)) : null;
    const exactInRange = Boolean(x.amount_range_label && current?.amount && !AMOUNT_RANGES.some((r) => r.value === Number(current.amount)) && rangeOf(Number(current.amount)) === x.amount_range_label);
    if (amount && amount > 0 && exactInRange) {
      // they typed an exact amount that sits in the range they now tapped: the exact amount stays
    } else if (amount && amount > 0) {
      data.amount = amount;
      saved.push("loan amount");
      figures.push(`loan amount ${rupees(amount)}`);
      if (x.amount_range_label) await this.writeAnswer(leadId, "Loan amount asked (range chosen)", x.amount_range_label);
    }
    const wanted = allowed.has("loan_slug") && typeof x.loan_slug === "string" ? x.loan_slug.trim() : "";
    if (wanted && loanFor(wanted)) {
      const product = await this.prisma.loanProduct.findUnique({ where: { slug: wanted }, select: { id: true } });
      if (product) {
        data.loanProduct = { connect: { id: product.id } };
        saved.push("loan");
      }
    }
    if (Object.keys(data).length) await this.prisma.lead.update({ where: { id: leadId }, data });
    // the loan and amount the chat sets are also the lead's requirement, so every source lists loans the same way
    if (data.loanProduct || data.amount !== undefined) await this.mirrorLoan(leadId);

    const who = allowed.has("applicant") && typeof x.applicant === "string" ? asApplicant(x.applicant) : undefined;
    if (who) {
      await this.writeAnswer(leadId, ROW_YOU_ARE, who);
      saved.push("you are");
    }
    if (allowed.has("more_details") && typeof x.more_details === "boolean") {
      await this.writeAnswer(leadId, ROW_MORE, x.more_details ? "Yes" : "No");
      saved.push("more details");
    }

    // The customer changes something they told us before (their name, city, amount or what they are): it changes on the lead at
    // once, with their own words as proof. A change is only taken when they say it is one ("actually", "change it to", "should be").
    for (const c of Array.isArray(x.corrections) ? x.corrections : []) {
      const key = String(c?.key ?? "");
      if (!["name", "city", "loan_amount", "applicant"].includes(key) || !typed || !CORRECTION_WORDS.test(typed) || !supportedBy(typed, c?.evidence)) continue;
      const value = String(c?.value ?? "").trim();
      if (key === "name" && value.length >= 2 && !/\d/.test(value) && !isReference(value) && value !== current?.name) {
        await this.prisma.lead.update({ where: { id: leadId }, data: { name: value.slice(0, 120) } });
        saved.push("name");
        corrected.push(`name: ${value.slice(0, 120)}`);
      } else if (key === "city" && value.length >= 2 && !/\d/.test(value) && !isReference(value) && value.toLowerCase() !== (current?.city ?? "").toLowerCase()) {
        await this.prisma.lead.update({ where: { id: leadId }, data: { city: value.slice(0, 80) } });
        saved.push("city");
        corrected.push(`city: ${value.slice(0, 80)}`);
      } else if (key === "loan_amount" && hasFigure(typed)) {
        const n = parseMoney(value);
        if (n && n >= 1000 && n !== Number(current?.amount ?? 0)) {
          await this.prisma.lead.update({ where: { id: leadId }, data: { amount: n } });
          await this.mirrorLoan(leadId);
          saved.push("loan amount");
          figures.push(`loan amount ${rupees(n)}`);
          corrected.push(`loan amount: ${rupees(n)}`);
        }
      } else if (key === "applicant") {
        const who = asApplicant(value);
        if (who) {
          await this.writeAnswer(leadId, ROW_YOU_ARE, who);
          saved.push("you are");
          corrected.push(`you are: ${who}`);
        }
      }
    }

    const snap = await this.snapshot(leadId);
    const loan = loanFor(snap.loanSlug);
    if (!loan || !snap.loanSlug) return { saved, figures, rejected, corrected };
    const answers: Answers = { ...snap.answers };
    for (const a of Array.isArray(x.answers) ? x.answers : []) {
      if (String(a?.key ?? "").endsWith("__other")) {
        const base = String(a.key).replace(/__other$/, "");
        const parent = loan.fields.find((f) => f.key === base);
        const said = String(a?.value ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
        if (parent && allowed.has(parent.key) && said && !/^other$/i.test(said)) {
          const value = `Other (${said})`;
          await this.writeAnswer(leadId, parent.label, value);
          answers[parent.key] = value;
          saved.push(parent.label);
        }
        continue;
      }
      const field = resolveField(snap.loanSlug, answers, String(a?.key ?? ""), String(a?.value ?? ""));
      if (!field) continue;
      // Only what was asked, or a fact the customer volunteered that clearly belongs to a question still ahead.
      const asked = allowed.has(field.key);
      if (!asked && !(typed && volunteer.has(field.key) && sharesWordWith(field.label, typed))) continue;
      // The customer's own words must back the answer. A short reply is its own evidence; a longer message needs a quote.
      if (typed && !supportedBy(typed, a?.evidence) && !(asked && field.kind !== "choice" && field.kind !== "multi" && typed.trim().split(/\s+/).length <= 4)) continue;
      // an amount or a rate must come from a figure the customer actually wrote: never from the AI's guess
      if (typed && (field.kind === "amount" || field.kind === "percent") && !hasFigure(typed)) {
        rejected = { key: field.key, label: field.label, hint: field.kind === "amount" ? "They did not give a figure. Give the amount in rupees as a number" : "They did not give a figure. Give the rate as a number" };
        continue;
      }
      // A long bare figure ("90000") is an amount: it never picks an age group or any other choice.
      if (typed && field.kind === "choice" && /^\s*(?:₹|rs\.?)?\s*\d[\d,]{4,}\s*$/i.test(typed)) {
        if (asked) rejected = { key: field.key, label: field.label, hint: "They sent a large number, which does not answer this question. Ask them to pick one of the options" };
        continue;
      }
      let said = String(a?.value ?? "");
      // "same", "same as above", "wahi" points back at an earlier answer: the earlier value goes in, never the word itself.
      if (isReference(said) || (field.kind === "text" && isReference(typed))) {
        const earlier = field.kind === "text" ? resolveReply(field, "same", snap.rows, snap.loanSlug, snap.lead?.city) : { value: null };
        if (earlier.value === null) {
          if (asked) rejected = { key: field.key, label: field.label, hint: "They pointed back at an earlier answer (\"same\") but nothing earlier fits this question. Ask them to write the actual answer" };
          continue;
        }
        said = earlier.value;
      }
      const checked = checkAnswer(field, said);
      if (!checked.ok) {
        if (asked) rejected = { key: field.key, label: field.label, hint: checked.hint };
        continue;
      }
      await this.writeAnswer(leadId, field.label, checked.value);
      answers[field.key] = checked.value;
      saved.push(field.label);
      if (field.kind === "amount") figures.push(`${aboutKey(field.key) ? `(this is about ${aboutKey(field.key)}, not the customer) ` : ""}${field.label}: ${checked.value}`);
      if (field.key === "loanKind") {
        // a chosen kind of loan already answers some of the later questions
        for (const [seedKey, seedValue] of Object.entries(withSeeds(loan, answers))) {
          const seedField = loan.fields.find((f) => f.key === seedKey);
          if (seedField && !(seedKey in answers)) {
            await this.writeAnswer(leadId, seedField.label, seedValue);
            answers[seedKey] = seedValue;
          }
        }
      }
    }
    // A clear correction of something said earlier changes that answer, with the customer's own words as proof.
    for (const c of Array.isArray(x.corrections) ? x.corrections : []) {
      const field = loan.fields.find((f) => f.key === String(c?.key ?? ""));
      if (!field || !typed || !CORRECTION_WORDS.test(typed) || (answers[field.key] ?? "").trim() === "" || !supportedBy(typed, c?.evidence)) continue;
      if ((field.kind === "amount" || field.kind === "percent") && !hasFigure(typed)) continue;
      const checked = checkAnswer(field, String(c?.value ?? ""));
      if (!checked.ok || checked.value === answers[field.key]) continue;
      await this.writeAnswer(leadId, field.label, checked.value);
      answers[field.key] = checked.value;
      saved.push(field.label);
      corrected.push(`${field.label}: ${checked.value}`);
    }
    // Something said that disagrees with a saved answer is not written over it: a person confirms it on the call.
    const clash = typed ? conflicts(snap.loanSlug, snap.answers, (Array.isArray(x.answers) ? x.answers : []).filter((c) => supportedBy(typed, c?.evidence)).map((c) => ({ key: String(c?.key ?? ""), value: String(c?.value ?? "") })).filter((c) => answers[c.key] === snap.answers[c.key])) : [];
    if (clash.length) await this.writeAnswer(leadId, "To confirm on the call", clash.join("; "));
    return { saved, figures, rejected, corrected };
  }

  private siteUrl() {
    return (this.config.get<string>("PUBLIC_SITE_URL") || "https://growthcapitalservices.in").replace(/\/+$/, "");
  }

  /** The customer carrying on with the chat is their consent to be contacted about the enquiry. */
  private async recordConsent(leadId: string) {
    const key = answerKey("Consent to be contacted");
    const have = await this.prisma.leadAnswer.findUnique({ where: { leadId_key: { leadId, key } }, select: { value: true } });
    if (have) return;
    const when = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
    await this.writeAnswer(leadId, "Consent to be contacted", `Given on WhatsApp by continuing the chat (${when} IST)`);
  }

  /**
   * Fills the lead's employment type and monthly income from the answers (only where staff have left them blank), notes why
   * an expert should look at the file, and refreshes the lead's working list. Never lets a problem here break the chat.
   */
  private async syncLead(leadId: string, snap: Snapshot) {
    try {
      const facts = leadFacts(snap.loanSlug, snap.answers, snap.applicant);
      const lead = await this.prisma.lead.findUnique({ where: { id: leadId }, select: { employmentType: true, monthlyIncome: true, employerName: true } });
      const data: Prisma.LeadUpdateInput = {};
      if (lead && !lead.employmentType && facts.employmentType) data.employmentType = facts.employmentType;
      if (lead && !lead.monthlyIncome && facts.monthlyIncome) data.monthlyIncome = facts.monthlyIncome;
      if (lead && !lead.employerName && facts.employerName) data.employerName = facts.employerName;
      if (Object.keys(data).length) await this.prisma.lead.update({ where: { id: leadId }, data });
      await this.ratios(leadId, snap, facts.monthlyIncome);
      const reasons = reviewReasons(snap.loanSlug, snap.answers);
      if (reasons.length) {
        const key = answerKey("Needs an expert's review");
        const value = reasons.join("; ").slice(0, 480);
        const have = await this.prisma.leadAnswer.findUnique({ where: { leadId_key: { leadId, key } }, select: { value: true } });
        if (have?.value !== value) await this.writeAnswer(leadId, "Needs an expert's review", value);
      }
      await this.leads?.refreshSegment(leadId);
    } catch (error) {
      this.log.warn(`Could not update the lead from the chat: ${(error as Error).message.slice(0, 200)}`);
    }
  }

  /**
   * Ratios worked out in code from what the customer said, so staff see them without a calculator: the loan against the value of
   * the property or vehicle, and the EMIs already being paid against income. Indicative, from the customer's own figures; the CAM
   * has the full set. A figure that is missing or was skipped gives no ratio, and a ratio that no longer holds is rewritten.
   */
  private async ratios(leadId: string, snap: Snapshot, income: number | null) {
    const loan = Number(snap.lead?.amount ?? 0);
    const valueKey = ["propertyValue", "agreementValue", "lrdPropertyValue", "securityValue", "collateralValue", "carValue"].find((k) => (parseMoney(snap.answers[k] ?? "") ?? 0) > 0);
    const value = valueKey ? (parseMoney(snap.answers[valueKey] ?? "") ?? 0) : 0;
    const share = ltv(loan, value);
    if (share !== null) await this.writeIfChanged(leadId, "Loan to value (worked out)", `${(Math.round(share * 10) / 10).toString()}% (loan ${rupees(loan)} on a value of ${rupees(value)}, as the customer said)`);
    const emis = parseMoney(snap.answers["existingEmi"] ?? "");
    const burden = income && emis ? foir(emis, 0, income) : null;
    if (burden !== null) await this.writeIfChanged(leadId, "Existing EMIs against income (worked out)", `${(Math.round(burden * 10) / 10).toString()}% (${rupees(emis!)} a month on an income of ${rupees(income!)})`);
  }

  private async writeIfChanged(leadId: string, label: string, value: string) {
    const key = answerKey(label);
    const have = await this.prisma.leadAnswer.findUnique({ where: { leadId_key: { leadId, key } }, select: { value: true } });
    if (have?.value !== value) await this.writeAnswer(leadId, label, value);
  }

  /**
   * After an enquiry is complete, a message that asks for a different loan starts a separate lead for it. Costs one small AI call,
   * and only when the message sounds like it names a loan. Returns the new lead, or null when this is not such a message.
   */
  private async maybeStartAnother(conversation: ConversationRef, leadId: string, text: string): Promise<{ leadId: string; loan: string } | null> {
    try {
      if (!this.leads || text.trim().length < 6 || JUST_THANKS.test(text) || STOP_ASKING.test(text) || RESUME_ASKING.test(text)) return null;
      if (!/\b(loan|lap|mortgage|overdraft|cash credit|finance|financing|guarantee|credit|home|car|vehicle|education|business|personal|machine|bill discounting)\b/i.test(text)) return null;
      const snap = await this.snapshot(leadId);
      if (!snap.basicsDone || !snap.loanSlug || this.toAsk(snap).length > 0) return null;
      const list = loanChoices().map((l) => `${l.slug} = ${l.title}`).join("\n");
      const raw = await this.complete(
        [
          { role: "system", content: `You decide whether a customer is asking for a DIFFERENT loan from the one they already enquired about (${snap.loanSlug}). Loans:\n${list}\nReply with ONE JSON object: {"slug": string|null}. Give the slug only if they clearly ask for another loan product on its own. Return null if they only mention the same loan, ask a question, correct a detail, or say thanks.` },
          { role: "user", content: text },
        ],
        { json: true, maxTokens: 60 },
      );
      const slug = raw ? (JSON.parse(raw) as { slug?: string | null }).slug : null;
      if (!slug || slug === snap.loanSlug || !loanFor(slug)) return null;
      return await this.startLead(conversation, leadId, snap, slug);
    } catch (error) {
      this.log.warn(`Could not start a second enquiry: ${(error as Error).message.slice(0, 200)}`);
      return null;
    }
  }

  /** The last few things the customer told us, in form order, for the writer to stay true to. */
  private recentFacts(snap: Snapshot): string {
    const loan = loanFor(snap.loanSlug);
    if (!loan) return "";
    return loan.fields
      .filter((f) => (snap.answers[f.key] ?? "").trim() !== "" && !/^Not (sure|given)/.test(snap.answers[f.key] ?? ""))
      .slice(-6)
      .map((f) => `${f.label}: ${snap.answers[f.key]}`)
      .join("; ");
  }

  /** The next few questions still open after the one just asked: the customer may answer these out of turn. */
  private openAhead(snap: Snapshot, asked: Ask[]) {
    if (!snap.loanSlug || !snap.basicsDone || snap.more === "No") return [];
    return nextQuestions(snap.loanSlug, snap.answers, 10, true).fields.filter((f) => !asked.some((a) => a.key === f.key));
  }

  /** Is a loan question open right now? Then a reply is most likely its answer. */
  async isMidForm(leadId: string): Promise<boolean> {
    const snap = await this.snapshot(leadId);
    return snap.more !== "No" && snap.basicsDone && this.toAsk(snap).length > 0;
  }

  /** Is this customer part way through the questions? Used to decide whether a reminder makes sense. */
  async isUnfinished(leadId: string): Promise<{ unfinished: boolean; loan: string | null; name: string | null }> {
    const snap = await this.snapshot(leadId);
    const unfinished = snap.more !== "No" && this.toAsk(snap).length > 0;
    return { unfinished, loan: snap.loanName, name: snap.lead && !GENERIC_NAME.test(snap.lead.name) ? snap.lead.name.trim().split(/\s+/)[0]! : null };
  }

  /** What has been noted, in plain facts the writer repeats back to the customer. */
  private summaryOf(snap: Snapshot): string {
    const bits = [
      snap.loanName ? `loan: ${snap.loanName}` : null,
      amountLine(snap.lead?.amount, snap.rangeLabel),
      snap.lead?.city ? `city: ${snap.lead.city}` : null,
      snap.applicant ? `applicant: ${snap.applicant}` : null,
    ].filter(Boolean) as string[];
    const loan = loanFor(snap.loanSlug);
    const filled = loan ? loan.fields.filter((f) => (snap.answers[f.key] ?? "").trim() !== "" && !/^Not (sure|given)/.test(snap.answers[f.key] ?? "")).length : 0;
    if (filled) bits.push(`${filled} more details about the loan, property, income and existing loans`);
    return bits.join("; ");
  }

  /** Adds a late message to the one note the expert reads, without losing what was added before. */
  private async addLate(leadId: string, text: string) {
    return this.addNote(leadId, LATE_NOTE, text);
  }

  /** Adds a line to one of the notes the expert reads, keeping what was added before. */
  private async addNote(leadId: string, label: string, text: string) {
    const key = answerKey(label);
    const have = await this.prisma.leadAnswer.findUnique({ where: { leadId_key: { leadId, key } }, select: { value: true } });
    await this.writeAnswer(leadId, label, [have?.value, text.trim().replace(/\s+/g, " ")].filter(Boolean).join(" | ").slice(-480));
  }

  private writeAnswer(leadId: string, label: string, value: string) {
    const key = answerKey(label);
    return this.prisma.leadAnswer.upsert({
      where: { leadId_key: { leadId, key } },
      create: { leadId, stage: "whatsapp", key, label: label.slice(0, 80), value: value.slice(0, 500) },
      update: { stage: "whatsapp", label: label.slice(0, 80), value: value.slice(0, 500) },
    });
  }

  // -- job 2: word the reply --------------------------------------------------------------------

  private async write(turns: Turn[], plan: Plan, x: Extracted, saved: string[], snap: Snapshot, options: OptionSet | null, figures: string[], extra: { retry: string | null; skipped: boolean; late: boolean; returning: boolean; corrected: string[]; noted: boolean; another: string | null; resumed: boolean; newSection: string | null; summary: string | null; checklist: string | null; loanHelp: boolean }): Promise<{ text: string; options?: Interactive } | null> {
    const company = this.settings.get<string>("org.name") || "Growth Capital Services";
    const system = `You are Ria, the WhatsApp assistant of ${company}, a loan consultant (a DSA) in Mumbai that helps people compare loan options from 75+ banks and NBFCs, free of charge to the customer. You are NOT the lender.

YOUR MANNER: PROFESSIONAL, BRIEF, TO THE POINT
You are a courteous, efficient professional collecting details for an expert. You are not chatting and not selling. Polite and respectful, never casual, never gushing.
- KEEP EVERY MESSAGE VERY SHORT: it is read on a phone. Normally just the question, at most about 15 words, with an optional one-word "Noted." in front.
- Never repeat back or summarise what they have said, and no lead-ins such as "Now, let's understand" or "to help us find lenders".
- NEVER give an opinion or a judgement on their answers: not on a place ("nice area"), not on a rate ("standard rate", "good rate"), not on an amount, a tenure, a delay or a bounce ("can happen, no worries"), not on their choice of loan. No praise, no reassurance, no "great choice", no "solid amount".
- Ask ONLY what your task says, ONE question at a time, in clear simple words. Never invent questions. Never mention keys, tools, forms or "saving".
- At most 2 short sentences. No emoji (except one in the very first welcome). No bullet points, no bold, no headings.
- Use their first name only in the welcome and the closing message, not in between.
- If a figure is unclear, say exactly what you need and give one example of how to write it.
- Do not announce how many questions are left except when your task says so.

STAY TRUE TO WHAT YOU ARE GIVEN
- UNDERSTAND FIRST: read their latest message. If they ask something, object, correct you or want something else, respond to THAT in one short sentence before your question; never carry on as if they had said nothing. If it is something you cannot do here, say a team member will help with it.
- Use only the question text and the facts you are given. Never invent details (a loan type, an amount, a place, a name) and never describe the question differently from how it is written. If a question says "they" or "their", it is about another person, not the customer.

ABOUT US, AND OUR PRODUCTS
If they ask about the company, the office, our services or any loan of ours, answer from these facts in one or two short plain sentences, then carry on with your task. Never invent a fact that is not here: say our expert will confirm it.
${COMPANY_FACTS}
What each loan is for:
${loanPurposes((slug) => loanFor(slug)?.title ?? slug)}

SAFETY
- Never promise anything about rates, approval, amounts or timelines: say it depends on the bank or NBFC and their profile, and an expert will confirm.
- Never ask for an OTP, password, PIN, card number, bank account number, Aadhaar or PAN. If they sent one, kindly tell them not to share it here: our expert will collect documents safely.
- Only loans and our services. For anything else, politely say you can only help with loans.

LANGUAGE AND STYLE: write in the language the customer TYPED, not the language of their taps. English is the default, and "hi" or "hello" is English. Never mix languages in one message.
- English: warm, natural, simple words.
- Hinglish (Hindi in English letters, e.g. "mujhe home loan chahiye"): reply fully in Hinglish, respectful "aap" (aapka, aapko, kijiye), with everyday English words for loan, amount, income and city. Example: "Namaste! Main Ria hoon, Growth Capital Services se. Aapko kaunsa loan chahiye?"
- Hindi in Devanagari: reply in Devanagari, polite "आप". Example: "नमस्ते! मैं रिया हूँ, ग्रोथ कैपिटल सर्विसेज़ से। आपको कौन-सा लोन चाहिए?"
- Marathi in Devanagari: reply in Marathi, polite "तुम्ही / तुमचे". Example: "नमस्कार! मी रिया, ग्रोथ कॅपिटल सर्विसेसमधून. तुम्हाला कोणते कर्ज हवे आहे?"`;

    // the name is given to the writer only where it belongs: the bridge to the longer questions and the closing message
    const useName = plan.kind === "wrap" || turns.filter((t) => t.role === "assistant").length === 0;
    const known = [useName && snap.lead && !GENERIC_NAME.test(snap.lead.name) ? `first name ${snap.lead.name.trim().split(/\s+/)[0]}` : null, snap.lead?.city ? `city ${snap.lead.city}` : null, snap.loanName ? `loan ${snap.loanName}` : null, snap.applicant ? `they are: ${snap.applicant}` : null].filter(Boolean).join(", ");
    const lines: string[] = [`LANGUAGE FOR THIS MESSAGE (decided from what the customer typed): ${LANGUAGE_NAME[detectLanguage(turns)]}. Write the whole message, and any option titles, in it. Do not drift into another language, including in a thank-you or goodbye.`];
    const first = turns.filter((t) => t.role === "assistant").length === 0;
    if (first) {
      lines.push(
        `This is the customer's first message, so this is your WELCOME. Write it EXACTLY as the text below (translate it faithfully if the customer writes in Hindi or Marathi, but change nothing else). No other greeting, no emoji.

Hello! Welcome to ${company}. I'm Ria, your AI Loan Assistant. By continuing, you agree that we may contact you about this enquiry.

After that, ask your first question on a new line. If your first question is which loan they need, ask it as: "Which loan are you looking for?"`,
      );
    }
    if (x.sent_file === "audio") lines.push("They sent a voice note, which you cannot listen to here. Kindly say so and ask them to type, or tap an option, instead. Then ask the question again.");
    else if (x.sent_file?.startsWith("saved") && x.sent_file !== "saved_locked") {
      const what = x.sent_file === "saved_image" ? "photo" : x.sent_file === "saved_video" ? "video" : x.sent_file === "saved_audio" ? "voice note" : "document";
      lines.push(`They sent a ${what} and it has been saved safely on their file. Say "${what}" exactly as written here, never another word. Thank them warmly in one line, say our expert will ${what === "voice note" ? "listen to" : "look at"} it, and that they need not send anything else for now. Then ask the question again.`);
    }
    else if (x.sent_file === "not_saved_unsupported") lines.push("They sent a file that could not be kept (PDF, photos, videos, voice notes, Word, Excel and PowerPoint files work). Kindly ask them to send it again as a PDF or a clear photo, or say our expert will collect it later. Then ask the question again.");
    else if (x.sent_file === "not_saved_too_large") lines.push("They sent a file that is too big (the limit is 16 MB). Kindly ask them to send a smaller one or a photo, or say our expert will collect it later. Then ask the question again.");
    else if (x.sent_file === "not_saved_failed") lines.push("They sent a file but it could not be saved just now. Apologise briefly, ask them to try once more, or say our expert will collect it later. Then ask the question again.");
    else if (x.sent_file === "video") lines.push("They sent a video, which cannot be opened here. Kindly ask for a photo or PDF instead, or say our expert will collect it later. Then ask the question again.");
    else if (x.sent_file && x.sent_file !== "saved_locked") lines.push("They sent something that cannot be opened here. Kindly say so and ask them to type or tap an option instead. Then ask the question again.");
    if (x.dropped_loan) lines.push("They said they do not want the loan we had noted. Acknowledge that in a few words, and ask which loan they need instead. Do not mention the earlier loan again.");
    if (x.asked_bot) lines.push("They asked whether they are talking to a person. Begin by saying plainly that you are Ria, an automated AI assistant, and that they can type agent to reach a team member. Then ask the question below.");
    if (x.sent_file === "saved_locked") lines.push("The document they sent is locked with a password, so it cannot be opened. Kindly ask them to send a copy without a password. Then ask the question again.");
    if (x.shared_private_number) lines.push("They sent a private number (it was hidden from you). Tell them kindly not to share such numbers here.");
    if (x.their_question) lines.push(`They asked: "${x.their_question}". It has been noted for the expert. If it is a decision question (which bank is best, whether they will get the loan, how much they can get, what rate), do NOT guess, do NOT name any bank, rate or amount: say plainly that an expert will review their details and give a proper answer, and that you have noted the question. Otherwise ANSWER IT FIRST, in one or two plain sentences with no promises; never reply only that it is noted. What you may say: we arrange loans through 75+ banks and NBFCs, free to the customer. WE DO OFFER ALL OF THESE: ${loanChoices().map((l) => l.title).join(", ")}. If they ask whether we have one of them (for example private funding), answer clearly "Yes, we arrange that", say it has been noted and that eligibility depends on their profile. Only for something not in that list say our expert will confirm. Then ask the question below again, because it is still open.`);
    if (extra.retry && /too small/i.test(extra.retry)) lines.push("Their last reply was a number that is too small to be rupees. In ONE short sentence say that it looks too small and ask whether they meant lakh or crore, asking them to type it with the unit, for example 5 crore. Say nothing else and do not mention any other detail.");
    else if (extra.retry) lines.push(plan.kind === "ask" && (plan.ask[0]?.type === "amount" || plan.ask[0]?.type === "percent") ? `Their last reply could not be used (${extra.retry}). Do NOT repeat the question in the same words. In one short sentence say exactly what you need and give a concrete example answer (for an amount: the number, for example 55,000 per month, or 0 if there is none). Then stop.` : `Their last reply did not answer the question. Ask the SAME question again in other plain words, in one short sentence. Do not ask for any figure or any other detail, and do not ask a different question.`);
    else if (extra.skipped) lines.push("The previous question could not be answered here. Begin with: \"No problem, our expert can take that on the call.\" Then ask the question below. Do not mention it again.");
    else if (!saved.length && plan.kind === "ask" && !x.typing && !x.sent_file && !first && !extra.late && !extra.resumed) lines.push("They did not answer the last question. Ask it once more in plain words.");
    if (extra.another) lines.push(`They have just asked for another loan: ${extra.another}. A separate enquiry has been started for it, using the details they already gave, so do not ask those again. Begin with one short sentence saying so (for example: "Noted. I have started a separate enquiry for your ${extra.another}, using the details you have already shared."). Then ask the question below.`);
    if (extra.returning && plan.kind === "ask") lines.push("They are back after a break, part way through. Begin with one short line welcoming them back and saying you will carry on from where you stopped. Then ask the question below.");
    if (extra.loanHelp) lines.push("They described what they need but the loan type is not settled yet. In one or two short plain sentences explain the closest options without recommending any bank or rate (for example: a one-time loan against a property, versus an overdraft limit against a property that you draw as needed and pay interest on only what you use). Then ask which suits them, and show the list.");
    if (extra.corrected.length) lines.push(`They corrected an earlier answer, and it has been updated: ${extra.corrected.join("; ")}. Confirm the change in one short sentence, using exactly those figures. Then ask the question below again, because it is still open.`);
    if (extra.noted && !x.their_question) lines.push("They mentioned something that does not answer the question just asked, and it has been noted for the expert. Say so in one short phrase. Then ask the question below again, because it is still open.");
    if (extra.late) lines.push("They added a detail after the questions were over. It has been noted for the expert: say exactly that in one short line (\"Noted, I have added that for our expert.\").");
    if (figures.length) lines.push(`They typed an amount in their own words. Repeat it back once, briefly, as a plain statement (never as a question, and do not ask "is that correct"), in digits, so they can correct it if it is wrong; then ask your question. Use exactly these figures: ${figures.join("; ")}.`);
    if (x.browse) lines.push(x.browse.step === "groups" ? "They want to see more loan types. Ask which group of loans they are looking for. Keep it to one short line." : `They chose the group "${loanGroups()[x.browse.index]?.name ?? ""}". Ask which loan in it they need. Keep it to one short line.`);
    if (x.typing === "loan") lines.push("They chose to type which loan they need. Ask them to type it in their own words.");

    if (plan.kind === "ask") {
      const a = plan.ask[0]!;
      {
        const aboutNote = a.about ? ` [This question is about ${a.about}. Make that plain in your wording ("the co-applicant", "the other earning member"), and never say "you" for that person.]` : "";
        const followNote = a.followUp ? ` [It follows up on "${a.followUp.question}", which the customer answered "${a.followUp.answer}". Word it as a natural follow-up to that, so it makes sense on its own.]` : "";
                const amountNote = a.type === "amount" ? ` [an amount in rupees: ask in a few words, with no instructions and no example${a.allowZero ? "; add that they can type 0 if there is none" : ""}]` : "";
        lines.push(`Ask exactly this ONE question:\n${a.question}${aboutNote}${followNote}${amountNote}${!options && a.choices ? (a.choices.length > 6 ? ` [there are many possible answers; do NOT list them: just ask openly, you may give two or three examples such as ${a.choices.slice(0, 3).join(", ")}]` : ` [choices: ${a.choices.join(" | ")}]`) : ""}${a.help ? ` [background note, never read out or quoted: ${a.help}]` : ""}`);
        if (plan.left === 1) lines.push("This is the LAST question: say so in two or three words.");
      }
      const facts = this.recentFacts(snap);
      if (facts) lines.push(`Background, for your information only: facts the customer has already given: ${facts}. Do NOT ask about any of them, and never assume, invent or add any other fact, such as a loan type, an amount or a place. Your message must contain ONLY the one question above (with at most one short lead-in sentence): never a second question, and never a question that is not written above.`);
      if (options) lines.push("The customer will tap one of the options listed below the message, so do NOT list the options in your message; just ask the question.");
    } else if (plan.kind === "wrap") {
      lines.push(
        plan.declined
          ? "They would rather not answer more questions now. Say that is fine, an expert from our team will contact them soon with what they have shared, and they can message here any time to add more details. If they only said hello or something small, welcome them back in one short line and say that if they wish to carry on with the questions they can just say continue. Do not ask any question."
          : `You have what is needed.${extra.summary ? ` Write exactly this closing (translate it faithfully if needed), keeping it this short: "Thank you! We have your preliminary details. Our loan specialist will review them and contact you shortly. Final eligibility depends on the lender. Reply here to correct anything."` : " Thank them in one short line and say our expert will contact them soon."}${extra.checklist ? ` Then one line: "Documents usually needed: ${extra.checklist}"` : ""} Do not list what they told you. Do not ask any more questions. If one of your earlier messages already said an expert will contact them, reply with one short closing line only.`,
      );
    } else {
      lines.push("They want a person. Say a team member will message them here soon. Do not ask any questions.");
    }

    const messages: Chat[] = [{ role: "system", content: system }, ...turns];
    if (!options) {
      messages.push({ role: "system", content: `TASK for your next message. Already known about the customer: ${known || "nothing yet"}.\n${lines.join("\n")}` });
      const text = await this.complete(messages, { maxTokens: 350, temperature: 0.7 });
      return text ? { text: text.trim() } : plainReply(plan, null);
    }

    // a tap-to-choose message: the AI words the question and translates the labels of the choices
    const limit = options.titleLimit;
    lines.push(
      `Reply as ONE JSON object: {"body": "<your message>", "option_titles": [<one title per option, same order>], "menu_label": "<a word for the list button, at most 20 characters, such as Choose>"}.\nThe options, in order:\n${options.choices.map((c, i) => `${i + 1}. ${c.english}`).join("\n")}\nWrite each option title in the language of your message, AT MOST ${limit} characters, no emoji. If an option is longer than that, REWRITE it shorter with the same meaning (for example "Ready-to-move flat or house" becomes "Ready flat / house"); never cut a word off. Loan names such as "Home Loan" may stay in English. Keep money figures as they are.`,
    );
    messages.push({ role: "system", content: `TASK for your next message. Already known about the customer: ${known || "nothing yet"}.\n${lines.join("\n")}` });
    const raw = await this.complete(messages, { json: true, maxTokens: 500, temperature: 0.7 });
    // The writer being unreachable must not end the chat: the same question goes out in plain words, with its choices.
    if (!raw) return plainReply(plan, options);
    let body = "";
    let titles: string[] = [];
    let menu = "Choose";
    try {
      const parsed = JSON.parse(raw) as { body?: string; option_titles?: unknown; menu_label?: string };
      body = String(parsed.body ?? "").trim();
      if (Array.isArray(parsed.option_titles)) titles = parsed.option_titles.map((t) => String(t));
      if (parsed.menu_label) menu = shorten(String(parsed.menu_label), 20);
    } catch {
      body = raw.trim();
    }
    if (!body) return null;
    // two choices must never show the same title (a long name cut short can look identical to another)
    const make = (useAi: boolean) => withoutSharedStart(options.choices.map((c, i) => (useAi && titles.length === options.choices.length && titles[i] ? titles[i]! : c.english))).map((t) => shorten(t, limit));
    let shown = make(true);
    // the writer's short titles can come out the same ("Yes, returns filed" twice): the form's own wording tells them apart
    if (shown.some((t, i) => shown.indexOf(t) !== i)) shown = make(false);
    const clash = shown.some((t, i) => shown.indexOf(t) !== i);
    const rows = options.choices.map((c, i) => {
      const title = clash ? shorten(`${i + 1}. ${shown[i]!.replace(/…$/, "")}`, limit) : shown[i]!;
      // a list row can carry a longer line under its title: use it when the title had to be short
      const full = options.kind === "list" && c.english.length > title.length && c.english.length <= 72 ? { description: c.english } : {};
      return { id: c.id, title, ...full };
    });
    // when titles had to be shortened, the full names go in the message so none is ever unclear
    const cut = options.choices.some((c, i) => rows[i]!.title !== c.english);
    const named = (i: number, english: string) => (detectLanguage(turns) !== "en" && titles.length === options.choices.length && titles[i] ? titles[i]! : english);
    const unclear = detectLanguage(turns) !== "en" || options.choices.some((c) => c.english.length > 72);
    const full = cut && unclear && options.kind === "list" ? `${body}\n\n${options.choices.map((c, i) => `${i + 1}. ${named(i, c.english)}`).join("\n")}`.slice(0, 1000) : body;
    const content: Interactive = options.kind === "buttons" ? { kind: "buttons", body, buttons: rows } : { kind: "list", body: full, button: menu, rows };
    return { text: full, options: content };
  }

  // -- OpenAI -----------------------------------------------------------------------------------

  private async complete(messages: Chat[], opts: { json?: boolean; maxTokens: number; temperature?: number }): Promise<string | null> {
    const model = this.config.get<string>("WHATSAPP_AI_MODEL")?.trim() || "gpt-4.1-mini";
    // A dropped connection or a busy server is not an answer, so it is tried again before giving up.
    for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${this.config.get<string>("OPENAI_API_KEY")}`, "content-type": "application/json" },
        body: JSON.stringify({
          model,
          messages,
          max_completion_tokens: opts.maxTokens,
          ...(opts.json ? { response_format: { type: "json_object" } } : {}),
          ...(/^(gpt-5|o\d)/.test(model) ? { reasoning_effort: "low" } : { temperature: opts.temperature ?? 0 }),
        }),
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) {
        this.log.error(`OpenAI answered HTTP ${res.status}`);
        if ((res.status === 429 || res.status >= 500) && attempt < 3) {
          await new Promise((r) => setTimeout(r, 700 * attempt));
          continue;
        }
        return null;
      }
      const json = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
      return json.choices?.[0]?.message?.content ?? null;
    } catch (error) {
      this.log.error(`OpenAI request failed (try ${attempt}): ${(error as Error).message}`);
      const timedOut = (error as Error).name === "TimeoutError" || (error as Error).name === "AbortError";
      // A slow answer is asked for once more; a customer should not wait for a third long silence.
      if (attempt < (timedOut ? 2 : 3)) {
        await new Promise((r) => setTimeout(r, 700 * attempt));
        continue;
      }
      return null;
    }
    }
  }
}
