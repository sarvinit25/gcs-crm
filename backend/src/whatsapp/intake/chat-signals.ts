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
  /\b(?:want|need|looking for|apply for)\b[^.,;]{0,20}?\b(?:new|another|different) loan\b|\b(?:new|another|different) loan\b[^.,;]{0,15}?\b(?:want|need|chahiye|please)\b|^\s*(?:a )?(?:new|another|different) loan\b|\bchange (?:the |my )?loan\b|\b(?:dusra|doosra|naya) loan chahiye\b|(?:दूसरा|नया) लोन चाहिए|(?:दुसरे|नवीन) कर्ज/i;
