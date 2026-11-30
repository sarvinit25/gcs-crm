// What a file is, told from the words inside it (read on our own server) and, failing that, from its name. Pure, so it can be
// tested without a file. A WhatsApp photo arrives with no useful name, so the words are what count.

type Kind = { label: string; words: RegExp; name: RegExp; line: RegExp };

// Order matters: a paper that mentions another (an ITR prints a PAN) is recognised as itself first.
const KINDS: Kind[] = [
  { label: "GST return", words: /GSTR[\s-]?3B|GSTR[\s-]?1\b|FORM GSTR/, name: /gstr/, line: /gstr/ },
  { label: "Udyam certificate", words: /UDYAM REGISTRATION|UDYAM-[A-Z]{2}-\d/, name: /udyam|udyog|msme/, line: /udyam|msme|business proof/ },
  { label: "GST certificate", words: /FORM GST REG|REGISTRATION CERTIFICATE[\s\S]{0,400}GOODS AND SERVICES|GOODS AND SERVICES TAX[\s\S]{0,200}REGISTRATION CERTIFICATE/, name: /gst (reg|cert)/, line: /gst(?!r)|business proof/ },
  { label: "Shop Act (Gumasta) licence", words: /SHOPS? AND (COMMERCIAL )?ESTABLISHMENT|GUMASTA|दुकाने व आस्थापना/, name: /gumasta|shop act/, line: /shop act|gumasta|business proof/ },
  { label: "Partnership or LLP deed", words: /PARTNERSHIP DEED|DEED OF PARTNERSHIP|LLP AGREEMENT/, name: /partnership|llp (deed|agreement)/, line: /partnership|llp agreement|llp deed/ },
  { label: "Form 16", words: /FORM NO\.?\s?16\b|FORM 16\b/, name: /form ?16/, line: /form ?16|\bitr\b/ },
  { label: "Income tax return", words: /INCOME TAX RETURN|\bITR-?[1-7V]\b|COMPUTATION OF (TOTAL )?INCOME|ASSESSMENT YEAR[\s\S]{0,600}TOTAL INCOME/, name: /\bitr\b|computation|26as/, line: /\bitr\b|income tax|computation/ },
  { label: "Salary slip", words: /SALARY SLIP|PAY ?SLIP|PAYSLIP/, name: /salary slip|pay ?slip/, line: /salary slip|pay ?slip/ },
  { label: "Loan sanction letter", words: /SANCTION LETTER|PLEASED TO (SANCTION|APPROVE)|IN[- ]PRINCIPLE (SANCTION|APPROVAL)|LETTER OF SANCTION/, name: /sanction|\bsl\b/, line: /sanction/ },
  { label: "Loan statement", words: /LOAN ACCOUNT STATEMENT|STATEMENT OF ACCOUNT[\s\S]{0,800}(LOAN|PRINCIPAL OUTSTANDING|EMI DUE)|PRINCIPAL OUTSTANDING/, name: /\bsoa\b|loan statement|foreclos/, line: /\bsoa\b|loan statement|sanction/ },
  // An electricity bill prints bank details for payment, so its own meter wording is looked for before a statement's.
  { label: "Electricity bill", words: /UNITS CONSUMED|ENERGY CHARGES|ELECTRICITY DUTY|METER READING|वीज आकार|वीज देयक/, name: /electric|e ?bill|light bill/, line: /electricity|address proof/ },
  { label: "Bank statement", words: /ACCOUNT STATEMENT|STATEMENT OF ACCOUNT|OPENING BALANCE|TRANSACTION DATE[\s\S]{0,200}BALANCE|WITHDRAWALS?[\s\S]{0,80}DEPOSITS?[\s\S]{0,80}BALANCE|CBS ACCOUNT|CUSTOMER (ID|NO)[\s\S]{0,1500}IFSC|IFSC[\s\S]{0,1500}(STATEMENT PERIOD|NOMINEE|CUSTOMER ID)/, name: /bank statement|statement|passbook/, line: /bank statement/ },
  { label: "Property agreement", words: /AGREEMENT FOR SALE|SALE DEED|AGREEMENT TO SELL|CONVEYANCE DEED|INDEX[\s-]*II\b/, name: /\bafs\b|agreement|sale deed|index/, line: /agreement|title|chain|sale deed/ },
  { label: "Share certificate", words: /SHARE CERTIFICATE/, name: /share cert/, line: /share certificate/ },
  { label: "Occupancy certificate", words: /OCCUPATION CERTIFICATE|OCCUPANCY CERTIFICATE/, name: /occupancy|occupation cert|\boc\b/, line: /occupancy|\boc\b/ },
  { label: "Property tax receipt", words: /PROPERTY TAX|MALMATTA KAR|मालमत्ता कर/, name: /property tax|tax (bill|receipt)/, line: /tax receipt|property tax/ },
  { label: "Electricity bill", words: /ELECTRICITY|ENERGY CHARGES|UNITS CONSUMED|MSEDCL|MAHAVITARAN|TATA POWER|वीज देयक|महावितरण/, name: /electric|e ?bill|light bill/, line: /electricity|address proof/ },
  { label: "Aadhaar card", words: /AADHAA?R|UIDAI|UNIQUE IDENTIFICATION|आधार/, name: /aadh?a+r/, line: /aadh/ },
  { label: "PAN card", words: /PERMANENT ACCOUNT NUMBER|INCOME TAX DEPARTMENT|आयकर विभाग|\b[A-Z]{3}P[A-Z]\d{4}[A-Z]\b/, name: /\bpan\b/, line: /\bpan\b/ },
  { label: "Photograph", words: /(?!)/, name: /photo|photograph|passport size/, line: /photograph/ },
];

const clean = (s: string) => s.toLowerCase().replace(/[_-]+/g, " ");

/** The kind of paper, or null when neither its words nor its name say. The words win over the name. */
export function identifyDocument(text: string, fileName = ""): string | null {
  const upper = String(text ?? "").toUpperCase().slice(0, 20_000);
  const byWords = KINDS.find((k) => k.words.test(upper));
  if (byWords) return byWords.label;
  const name = clean(fileName);
  // A name made up by us for an unnamed upload says nothing.
  if (/^whatsapp \d{4}/.test(name)) return null;
  return KINDS.find((k) => k.name.test(name))?.label ?? null;
}

/** Which lines of a loan's checklist are covered by the kinds received, and which are still wanted. */
export function coverage(lines: string[], kinds: string[]): { received: string[]; missing: string[] } {
  const have = KINDS.filter((k) => kinds.includes(k.label));
  const covered = (line: string) => {
    const l = clean(line);
    // A line about the firm's or a co-applicant's card is not met by the applicant's own.
    if (/co ?applicant|firm|company/.test(l) && /\bpan\b|aadh/.test(l)) return false;
    return have.some((k) => k.line.test(l));
  };
  return { received: lines.filter(covered), missing: lines.filter((l) => !covered(l)) };
}

const WORDS = {
  en: { got: "Received", unknown: (n: number) => `${n} file${n === 1 ? "" : "s"} could not be identified. Please tell us what ${n === 1 ? "it is" : "they are"}, or send a clearer copy.`, need: "Still needed", more: (n: number) => `and ${n} more`, done: "We have all the documents on our list. Our expert will check them.", later: "Send them here whenever you can, as PDF or a clear photo. No need to send them all at once.", none: "These documents are usually needed" },
  hi: { got: "मिल गए", unknown: (n: number) => `${n} फ़ाइल पहचानी नहीं जा सकी। कृपया बताएं कि ${n === 1 ? "वह क्या है" : "वे क्या हैं"}, या साफ़ कॉपी भेजें।`, need: "अभी चाहिए", more: (n: number) => `और ${n}`, done: "हमारी सूची के सभी दस्तावेज़ मिल गए हैं। हमारे विशेषज्ञ उन्हें जांचेंगे।", later: "जब सुविधा हो, यहीं PDF या साफ़ फ़ोटो के रूप में भेजें। एक साथ भेजना ज़रूरी नहीं।", none: "आम तौर पर ये दस्तावेज़ चाहिए होते हैं" },
  mr: { got: "मिळाले", unknown: (n: number) => `${n} फाईल ओळखता आली नाही. कृपया ${n === 1 ? "ती काय आहे" : "त्या काय आहेत"} ते सांगा, किंवा स्पष्ट प्रत पाठवा.`, need: "अजून हवे", more: (n: number) => `आणि ${n}`, done: "आमच्या यादीतील सर्व कागदपत्रे मिळाली आहेत. आमचे तज्ज्ञ ती तपासतील.", later: "सोयीनुसार इथेच PDF किंवा स्पष्ट फोटो पाठवा. एकत्र पाठवणे गरजेचे नाही.", none: "सहसा ही कागदपत्रे लागतात" },
};
const SHOWN = 8;

/** The message after files arrive, or when the customer asks what to send. `arrived` is what came just now (null = unidentified). */
export function documentMessage(lines: string[], allKinds: string[], arrived: (string | null)[], language = "English"): string {
  const w = /marathi/i.test(language) && !/roman|english letters/i.test(language) ? WORDS.mr : /hindi/i.test(language) && !/english letters/i.test(language) ? WORDS.hi : WORDS.en;
  const parts: string[] = [];
  const named = [...new Set(arrived.filter((k): k is string => Boolean(k)))];
  if (named.length) parts.push(`${w.got}: ${named.join(", ")}.`);
  const unknown = arrived.filter((k) => !k).length;
  if (unknown) parts.push(w.unknown(unknown));
  const { missing } = coverage(lines, allKinds);
  if (lines.length && !missing.length) parts.push(w.done);
  else if (missing.length) {
    parts.push(`${arrived.length ? w.need : w.none}:\n${missing.slice(0, SHOWN).map((l) => `• ${l}`).join("\n")}${missing.length > SHOWN ? `\n${w.more(missing.length - SHOWN)}` : ""}`);
    parts.push(w.later);
  }
  return parts.join("\n\n");
}

/** "Which documents do you need?", in the languages we write in. */
export const ASKS_FOR_LIST = /\b(which|what|list of|kaun ?se|konse|kya)\b.{0,30}\b(documents?|docs?|papers?)\b|\b(documents?|docs?|papers?)\b.{0,30}\b(required|needed|chahiye|lagenge|lagte|list|send)\b|(कौन|क्या).{0,30}(दस्तावेज़|दस्तावेज|कागज|डॉक्यूमेंट)|(कोणती|काय).{0,30}कागदपत्र|कागदपत्रे?.{0,20}(लागतात|हवी)/i;
