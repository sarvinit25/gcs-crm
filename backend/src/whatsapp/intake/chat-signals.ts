// Plain checks on what a customer typed, decided in code so that they are never missed: asking us to stop, asking whether
// they are talking to a person, and saying they meant a different loan.

/** "Stop messaging me", "unsubscribe", "message mat karo": they do not want to be written to. A bare "stop" counts too. */
export const OPT_OUT =
  /^\s*stop[\s.!]*$|\b(stop (messaging|texting|sending|msg(ing)?|contacting|disturbing)|(do not|don'?t|dont) (message|msg|text|contact|disturb) (me|us|again)|unsubscribe|remove my number|leave me alone|(message|msg|sms) (mat|band) ?(karo|kar|karna|kijiye)|(mat|band) karo (message|msg)|pareshan mat)\b|मेसेज (मत|बंद)|संदेश (मत|पाठवू नका|बंद करा)|मेसेज (करू नका|पाठवू नका)/i;

export const ASKS_IF_BOT =
  /\b(are|r) (you|u) (a |an )?(real|human|bot|robot|machine|person|ai)\b|\b(real person or|is this (a )?(bot|robot|automated|ai)|am i (talking|chatting) (to|with) (a )?(bot|human|person|machine))\b|\b(bot|robot|insaan|aadmi) (ho|hai) (kya|ya)\b|क्या (आप|तुम) (इंसान|रोबोट|बॉट)|तुम्ही (माणूस|बॉट|रोबोट)/i;

/** Words that say an earlier choice was wrong: needed before a loan already chosen is changed. */
export const CHANGES_MIND = /\b(no|not|nahi|nahin|actually|instead|rather|wrong|change|galat|i meant|i mean|badal|badlo)\b|नहीं|नाही|चुकीचे/i;

/** How many files may follow one another before "received" is said again. */
export const FILE_ACK_QUIET_MS = 10 * 60_000;

/** "I don't need a home loan", "not a car loan": the loan noted is not the one they want. */
export const REJECTS_LOAN =
  /\b(?:do ?n[o']?t|do not|dont|don’t|not)\s+(?:really )?(?:need|want|looking for|require|interested in)\b[^.,;]{0,25}?\bloan\b|\bnot\s+(?:a |an |the )?(?:home|housing|car|personal|business|education|property|gold)(?: [a-z]+)? loan\b|\bwrong loan\b|\bloan\b[^.,;]{0,15}\b(?:nahi|nahin) chahiye\b|लोन नहीं चाहिए|कर्ज नको/i;

/** "I want a new loan", "change the loan": they are asking about something else. An answer such as "no other loan" is not this. */
export const WANTS_ANOTHER_LOAN =
  /\b(?:want|need|looking for|apply for)\b[^.,;]{0,20}?\b(?:new|another|different) loan\b|\b(?:new|another|different) loan\b[^.,;]{0,15}?\b(?:want|need|chahiye|please)\b|^\s*(?:a )?(?:new|another|different) loan\b|\bchange (?:the |my )?loan\b(?! (?:amount|tenure|emi))|\b(?:dusra|doosra|naya) loan chahiye\b|(?:दूसरा|नया) लोन चाहिए|(?:दुसरे|नवीन) कर्ज/i;

/** A message that is only a greeting. */
// The second form is the ready-typed message of the website's WhatsApp button: it says no more than hello.
export const ONLY_GREETING = /^\s*(hi,? growth capital services,? i['’]d like to know more about your loan options[\s.!]*$)|^\s*(hi+|hii+|hello+|hey+|hlo|helo|namaste|namaskar|good (morning|afternoon|evening)|नमस्ते|नमस्कार|हाय|हॅलो)(\s+(ria|sir|madam|team))?[\s.!,🙏👋]*$/i;

const WELCOME_BACK = {
  en: { text: (loan: string) => `Welcome back. We had started on your ${loan} enquiry. Would you like to continue it, or is it something else?`, go: "Continue", fresh: "A new loan", team: "Talk to the team" },
  hi: { text: (loan: string) => `फिर से स्वागत है। आपकी ${loan} की पूछताछ शुरू हुई थी। क्या आप उसे आगे बढ़ाना चाहेंगे, या कुछ और चाहिए?`, go: "आगे बढ़ाएं", fresh: "नया लोन", team: "टीम से बात" },
  mr: { text: (loan: string) => `पुन्हा स्वागत. तुमची ${loan} ची चौकशी सुरू झाली होती. ती पुढे सुरू ठेवायची, की दुसरे काही हवे आहे?`, go: "पुढे सुरू ठेवा", fresh: "नवीन कर्ज", team: "टीमशी बोला" },
};

/** What is asked of someone who comes back part way through, before any question of the form is repeated. */
export function welcomeBack(loan: string, language: "en" | "hi" | "mr") {
  const w = WELCOME_BACK[language];
  const body = w.text(loan);
  return { text: body, options: { kind: "buttons" as const, body, buttons: [{ id: "back:continue", title: w.go }, { id: "back:new", title: w.fresh }, { id: "back:team", title: w.team }] } };
}

const AGAIN = {
  en: { text: (loan: string) => `Welcome back to Growth Capital Services. We have your ${loan} enquiry. What would you like to do?`, go: "Same enquiry", fresh: "A new loan", team: "Talk to the team" },
  hi: { text: (loan: string) => `ग्रोथ कैपिटल सर्विसेज़ में फिर से स्वागत है। आपकी ${loan} की पूछताछ हमारे पास है। आप क्या करना चाहेंगे?`, go: "यही पूछताछ", fresh: "नया लोन", team: "टीम से बात" },
  mr: { text: (loan: string) => `ग्रोथ कॅपिटल सर्विसेसमध्ये पुन्हा स्वागत. तुमची ${loan} ची चौकशी आमच्याकडे आहे. आपल्याला काय करायचे आहे?`, go: "हीच चौकशी", fresh: "नवीन कर्ज", team: "टीमशी बोला" },
};

/** A hello from someone whose questions are over: a choice, never a bare "our expert will contact you". */
export function welcomeAgain(loan: string, language: "en" | "hi" | "mr") {
  const w = AGAIN[language];
  const body = w.text(loan);
  return { text: body, options: { kind: "buttons" as const, body, buttons: [{ id: "back:same", title: w.go }, { id: "back:new", title: w.fresh }, { id: "back:team", title: w.team }] } };
}
