/**
 * Reads the firm's call-note format ("Type of loan Req - HL, Loan Amt Req - 28 L, Property - ...") into questionnaire answers.
 * The note is a fill-in template, so most of it is left blank or still lists every choice; those give nothing.
 */
export type Parsed = {
  v: Record<string, string>;
  itr?: Record<string, string>;
  co: Record<string, string>[];
  loans: Record<string, string>[];
  product?: string;
  amount?: number;
  monthlyIncome?: number;
  employerName?: string;
  designation?: string;
  experienceYears?: number;
  employmentType?: "SALARIED" | "BUSINESS";
};

const PRODUCTS: Record<string, [string, string]> = {
  HL: ["Home Loan", "Home Loan (HL)"],
  LAP: ["Loan Against Property", "Loan Against Property (LAP)"],
  BL: ["Business Loan", "Business Loan (BL)"],
  UBL: ["Business Loan", "Business Loan (BL)"],
  PL: ["Personal Loan", "Personal Loan (PL)"],
};

/** "28 L", "1.90 CR", "₹ 93 K", "4100" → rupees. */
export function money(raw: string | undefined): number | undefined {
  const m = /^\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|l|k)?\b/i.exec(raw ?? "");
  if (!m) return undefined;
  const unit = (m[2] ?? "").toLowerCase();
  const n = Number(m[1]!.replace(/,/g, "")) * (unit.startsWith("c") ? 1e7 : unit.startsWith("l") ? 1e5 : unit === "k" ? 1e3 : 1);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
}

/** What was written after a label, up to the next comma or full stop; nothing when the blank was never filled. */
function after(text: string, label: RegExp): string | undefined {
  const m = new RegExp(`(?:${label.source})\\s*(?:[-–:=]\\s*)?([^,]{0,90}?)\\s*(?=,|\\.\\s|\\.\\.|$|\\n)`, "i").exec(text);
  // a missing comma runs the next label into the answer: stop there
  const value = m?.[1]
    ?.split(/\b(?:salaried\s*-|status\b|(?:project|builder|company|building) name\b|(?:location|since|designation|salary)\s*-)/i)[0]
    ?.replace(/^[\s\-–:._]+|[\s\-–:._]+$/g, "")
    .trim();
  if (!value || /_{2,}|^\?|\?$/.test(value)) return undefined;
  // still the template: a list of choices, a unit on its own, or the next label
  if (/\b(yes\s*\/\s*no|y\s*\/\s*n|prop\s*\/|trading\s*\/|owned or rented|owned \/|flat \/ shop|hl \/ lap|city)\b/i.test(value)) return undefined;
  if (/^(sq\.? ?ft\.?|flr\.?|gross|net|k|rs|if any|status|since|location|salary|designation|company name|builder name|project name|loan|tenure|emi|roi|np|self occupied)\b\.?\s*(-|$)/i.test(value)) return undefined;
  return value;
}

/** The part of the note from one heading to the next. */
function section(text: string, from: RegExp, to: RegExp): string {
  const a = from.exec(text);
  if (!a) return "";
  const rest = text.slice(a.index);
  const b = to.exec(rest.slice(a[0].length));
  return b ? rest.slice(0, a[0].length + b.index) : rest;
}

const whole = (s: string | undefined, max: number) => {
  const n = Number(/^\D{0,3}(\d{1,4})\b/.exec(s ?? "")?.[1]);
  return n > 0 && n <= max ? String(n) : undefined;
};
const yesNo = (s: string | undefined) => (/^(y|yes)\b/i.test(s ?? "") ? "Yes" : /^(n|no)\b/i.test(s ?? "") ? "No" : undefined);
const years = (s: string | undefined, now: number): number | undefined => {
  const year = /\b(19[89]\d|20[0-2]\d)\b/.exec(s ?? "");
  if (year) return Math.max(0, now - Number(year[1]));
  const n = /^(\d{1,2}(?:\.\d)?)\s*(?:\+\s*)?(yrs?|years?)\b/i.exec(s ?? "");
  return n && Number(n[1]) <= 60 ? Number(n[1]) : undefined;
};

export function parseRemarks(note: string, now = new Date().getFullYear()): Parsed {
  const text = note.replace(/\[Sheet row[^\]]*\]/g, "").replace(/[ \t]+/g, " ").replace(/\brs\./gi, "Rs ");
  const out: Parsed = { v: {}, co: [], loans: [] };
  const set = (k: string, val: string | number | undefined) => {
    if (val !== undefined && val !== "" && !out.v[k]) out.v[k] = String(val).slice(0, 600);
  };

  const prod = /(?:loan product required|type of loan req)\s*[-:]\s*(HL|LAP|UBL|BL|PL)\b(?!\s*\/)/i.exec(text)?.[1]?.toUpperCase();
  if (prod) {
    out.product = PRODUCTS[prod]![0];
    set("2.1", PRODUCTS[prod]![1]);
  }
  const amt = money(after(text, /loan am(?:oun)?t\.? req(?:uired)?/));
  if (amt && amt >= 10_000 && amt <= 500_000_000) {
    out.amount = amt;
    set("2.2", amt);
  }
  set("2.4", after(text, /purpose \/ end use of loan|loan end use/));

  // Property. The template always prints both kinds, so a kind counts only when something in its part was filled.
  const resale = section(text, /property\s*-\s*resale|transaction type\s*[-:]\s*resale/i, /builder purchase|loan am(?:oun)?t\.? req/i);
  const builder = section(text, /property\s*-\s*builder purchase|builder purchase\s*-/i, /loan am(?:oun)?t\.? req(?:uired)?\s*-|salaried\s*[-:]|income \/ occupation|business\s*-/i);
  const flat = (part: string, prefix: "3A" | "3B") => {
    const ids = prefix === "3A"
      ? { loc: "3A.2", config: "3A.3", area: "3A.4", floors: "3A.7", floor: "3A.8", token: "3A.9", value: "3A.10" }
      : { loc: "3B.7", config: "3B.8", area: "3B.9", floors: "3B.11", floor: "3B.12", token: "3B.13", value: "3B.14" };
    const found: [string, string | number | undefined][] = [
      [ids.loc, after(part, /\blocation/)],
      [ids.config, /(?:^|[^/\d])\b([123])\s*-?\s*BHK/i.exec(part)?.[1]?.concat(" BHK") ?? (/(?:^|[^/\d])\b1\s*-?\s*RK\b/i.test(part) ? "1 RK" : undefined)],
      [ids.area, whole(after(part, /(?:carpet ?\/ ?built-?up )?area/), 100000) ?? /\b(\d{3,5})\s*sq/i.exec(part)?.[1]],
      [ids.floors, whole(after(part, /total (?:number )?(?:of )?(?:flr\.?|floors?)(?: in tower)?/), 200)],
      [ids.floor, whole(after(part, /(?:customer(?:'s)? )?flat on/), 200)],
      [ids.token, money(after(part, /token(?: \/ ocr| ocr)? (?:amt |amount )?(?:given(?: if any)?|paid)/))],
      [ids.value, money(after(part, /deal value(?: \(av\))?|(?<![a-z])AV(?![a-z])/))],
    ];
    const extra: [string, string | number | undefined][] = prefix === "3A"
      ? [["3A.6", after(part, /building name/)], ["3A.11", money(after(part, /(?<![a-z])MV(?![a-z])/))]]
      : [["3B.5", after(part, /project name/)], ["3B.6", after(part, /builder name/)]];
    const all = [...found, ...extra].filter(([, val]) => val !== undefined);
    if (!all.length) return false;
    for (const [k, val] of all) set(k, val);
    return true;
  };
  if (builder && flat(builder, "3B")) {
    set("3.1", "Builder Purchase");
    const uc = /under[- ]construction/i.test(builder);
    const rtm = /ready to move/i.test(builder);
    if (uc !== rtm) set("3B.1", uc ? "Under Construction" : "Ready to Move");
  } else if (resale && flat(resale, "3A")) set("3.1", "Resale Property");

  set("1.6", whole(after(text, /applicant age/), 90));

  // Salaried work, and the earning member written after it.
  const job = section(text, /salaried\s*[-:]|income \/ occupation details|salaried - job/i, /additional earning member|current own property|other own existing|applicant age\s*-/i);
  const company = after(job, /company name/);
  const salary = money(after(job, /net monthly salary/) ?? /\bnet\s*[-:]\s*([^,]{1,20})/i.exec(job)?.[1]);
  const gross = money(after(job, /gross monthly salary/) ?? /salary\s*[-:]?\s*(?:gross\s*)?([\d.,]+\s*(?:k|l|lakh|lac)\b|\d{4,7})/i.exec(job)?.[1]);
  // a month's pay: anything outside this is an annual figure or a slip of the pen
  const monthly = (n: number | undefined) => (n && n >= 3000 && n <= 1_000_000 ? n : undefined);
  const pay = monthly(salary) ?? monthly(gross);
  if (company || pay) {
    out.employmentType = "SALARIED";
    set("1.5", "Salaried");
    out.employerName = company?.slice(0, 160);
    set("4A.1", company);
    out.designation = after(job, /designation/)?.slice(0, 120);
    set("4A.3", out.designation);
    out.experienceYears = years(after(job, /working since|\bsince/), now);
    set("4A.5", monthly(gross));
    set("4A.6", monthly(salary));
    out.monthlyIncome = pay;
  }

  // Own business.
  const biz = section(text, /business\s*-\s*(?!expansion)/i, /salaried\s*[-:]|additional earning member|current own property|applicant age/i);
  if (biz) {
    const kind = /business\s*-\s*(prop|partnership|pvt\.? ?ltd|llp)\b(?!\s*\/)/i.exec(biz)?.[1]?.toLowerCase();
    const constitution = kind ? (kind === "prop" ? "Proprietorship" : kind === "partnership" ? "Partnership" : kind === "llp" ? "LLP" : "Pvt Ltd") : undefined;
    const details = after(biz, /brief business details/);
    const turnover = money(after(biz, /last year (?:\d\d-\d\d )?t\/o|(?<![a-z])t\/o/));
    const profit = money(after(biz, /(?<![a-z])np(?![a-z])/));
    if (constitution || details || turnover || profit) {
      out.employmentType ??= "BUSINESS";
      set("4B.2", constitution);
      const nature = /constitution\s*-\s*(trading|manufacturing|service)\b(?![^,]*\/)/i.exec(biz)?.[1]?.toLowerCase();
      set("4B.3", nature ? (nature === "trading" ? "Trader" : nature === "manufacturing" ? "Manufacturer" : "Service Provider") : undefined);
      set("4B.5", details);
      set("4B.10", whole(after(biz, /staff/), 5000));
      set("5.1", yesNo(after(biz, /gst applicable/)));
      set("5.3", yesNo(after(biz, /itr filing regular or not/)));
      if (turnover || profit) out.itr = { year: "Last year", ...(turnover && { to: String(turnover) }), ...(profit && { np: String(profit) }) };
    }
  }

  const earner = section(text, /additional earning member/i, /current own property|other own existing|applicant age|running loan|existing loans/i);
  const stated = /relationship\s*[-:]\s*(wife|husband|spouse|son|daughter|father|mother|brother|sister)\b/i.exec(earner)?.[1];
  const rel = stated?.toLowerCase() ?? /\b(wife|husband|husbund|spouse|son|daughter|father|mother|brother|sister)\b(?!\s*\/)/i.exec(earner.slice(25))?.[1]?.toLowerCase();
  const earnerCompany = after(earner, /company name/);
  const net = money(after(earner, /net monthly salary/));
  const earnerPay = (net && net >= 1000 ? net : undefined) ?? money(after(earner, /gross monthly salary/) ?? /salary\s*[-:]\s*(?:₹\s*)?([\d.,]+\s*(?:k|l|lakh|lac)\b|\d{4,7})/i.exec(earner)?.[1]);
  if (rel && (earnerCompany || earnerPay)) {
    const named: Record<string, string> = { wife: "Spouse", husband: "Spouse", husbund: "Spouse", spouse: "Spouse", son: "Son", daughter: "Daughter", father: "Father", mother: "Mother", brother: "Brother", sister: "Sister" };
    const desig = after(earner, /designation/);
    out.co.push({ rel: named[rel]!, ...(earnerCompany && { company: earnerCompany }), ...(desig && { desig }), ...(earnerPay && earnerPay >= 1000 && { net: String(earnerPay) }) });
    set("6.1", "Yes");
  }

  set("7.1", yesNo(after(text, /current own property|other own existing property details/)));

  // Running loans, one numbered entry each.
  const running = section(text, /running loan details|existing loans? (?:& monthly obligations|1\.)/i, /loan end use|credit \/ cibil|approx\. cibil|cibil\s*-/i);
  for (const part of running.split(/(?:^|[\s.])(?:existing loan )?[1-9]\.\s+(?=\D)/i).slice(1)) {
    const emi = money(after(part, /monthly emi|\bemi/));
    const init = money(after(part, /initial loan am(?:oun)?t/));
    if (!(emi && emi >= 500) && !init) continue;
    const head = /^(?:bank name\s*:?\s*)?([A-Za-z][A-Za-z .&]{1,40}?)\s*(?:-|,)/.exec(part)?.[1]?.trim();
    const stray = /^([A-Za-z][A-Za-z ]{1,30}?) bank name\b/i.exec(part)?.[1];
    const named = head && !/^(bank|bank name)$/i.test(head) ? head : after(part, /bank name/);
    const bank = stray ? `${stray} Bank` : named?.replace(/^bank name\s*:?\s*/i, "");
    const type = after(part, /loan type/) ?? /^[^,]{0,60}?-\s*(HL|LAP|BL|PL|AL|CC|OD|UBL|GL)\b(?!\s*\/)/.exec(part)?.[1];
    const out_ = money(after(part, /(?:now )?o\/s|current outstanding(?: amount)?/));
    const roi = /(?:\broi|\(roi\))\s*[-:]?\s*(\d{1,2}(?:\.\d+)?)\s*%/i.exec(part)?.[1];
    const tenure = /tenure\s*[-:]?\s*(\d{1,3}(?:\.\d)?)\s*(yr|year|m)/i.exec(part);
    const since = after(part, /(?:loan running )?since/);
    out.loans.push({
      ...(bank && { bank }), ...(type && { type }), ...(init && { init: String(init) }), ...(out_ && { out: String(out_) }),
      ...(emi && emi >= 500 && { emi: String(emi) }), ...(roi && { roi }),
      ...(tenure && { months: String(Math.round(Number(tenure[1]) * (tenure[2]!.toLowerCase() === "m" ? 1 : 12))) }),
      ...(since && { remarks: `Running since ${since}`.slice(0, 200) }),
    });
  }
  if (out.loans.length) set("9.1", "Yes");

  const cibil = /cibil(?:\s*score)?\s*[-:=]\s*([3-8]\d\d)\b(?!\s*[+–-])/i.exec(text)?.[1];
  set("10.1", cibil);
  const concern = after(text, /concern or issue|brief details of concern \/ issue/);
  if (concern && !/^(no|nil|none)\b/i.test(concern)) {
    set("10.2", "Yes");
    set("10.4", concern);
  }
  const applied = after(text, /applied in any bank|applied in (?=axis)/);
  if (applied && !/^(no\b|if any)/i.test(applied)) {
    set("11.1", "Yes");
    set("11.4", applied);
    if (/reject|declin/i.test(applied)) set("11.3", "Declined");
  }
  return out;
}
