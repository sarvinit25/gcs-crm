// The emails the CRM sends: an alert for the team, a thank-you for the customer and the sign-in code for the
// website chat. Plain tables and inline styles, because email programs ignore most modern styling. The look
// matches the website's own emails. Company name, address, phone and email come from Settings -> Organisation.

const NAVY = "#0b1849";
const GOLD = "#e4b028";
const GOLD_DARK = "#9c7410";
const PALE = "#fbf5e4";
const MUTED = "#5b6478";

export type Org = { name: string; address: string; phone: string; email: string; websiteUrl: string };

export const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const digits = (phone: string) => phone.replace(/\D/g, "").slice(-10);
export const telHref = (phone: string) => `tel:+91${digits(phone)}`;
export const whatsappHref = (phone: string, text?: string) =>
  `https://wa.me/91${digits(phone)}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

/** The shared frame: logo band, a gold line, the body, and a footer with how to reach us. */
function frame(org: Org, preheader: string, inner: string): string {
  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f1f3f8;">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;color:#f1f3f8;">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f3f8;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;font-family:Segoe UI,Arial,Helvetica,sans-serif;color:${NAVY};">
<tr><td style="background:${NAVY};padding:22px 28px;" align="left">
<img src="${org.websiteUrl}/brand/gcs-lockup.png" alt="${esc(org.name)}" width="150" style="display:block;border:0;height:auto;background:#ffffff;border-radius:8px;padding:6px 10px;">
</td></tr>
<tr><td style="height:4px;background:${GOLD};font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td style="padding:30px 28px 8px 28px;">${inner}</td></tr>
<tr><td style="padding:8px 28px 26px 28px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e6e9f2;">
<tr><td style="padding-top:18px;font-size:13px;line-height:1.6;color:${MUTED};">
<strong style="color:${NAVY};">${esc(org.name)}</strong><br>
${esc(org.address)}<br>
Phone <a href="${telHref(org.phone)}" style="color:${GOLD_DARK};text-decoration:none;">${esc(org.phone)}</a>
 &nbsp;|&nbsp; <a href="mailto:${esc(org.email)}" style="color:${GOLD_DARK};text-decoration:none;">${esc(org.email)}</a>
</td></tr></table></td></tr>
</table></td></tr></table></body></html>`;
}

const button = (href: string, label: string, solid: boolean) =>
  `<a href="${href}" style="display:inline-block;margin:4px 6px 4px 0;padding:12px 22px;border-radius:8px;font-size:14px;font-weight:700;text-decoration:none;${
    solid ? `background:${GOLD};color:${NAVY};` : `border:1px solid ${NAVY};color:${NAVY};`
  }">${esc(label)}</a>`;

/** What the customer receives after sending an enquiry. `message` is the wording set in Settings -> Alerts. */
export function customerThankYou(org: Org, firstName: string, message: string): string {
  const paragraphs = message
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;">${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  return frame(
    org,
    "We have received your enquiry. A loan expert will contact you.",
    `<h1 style="margin:0 0 12px 0;font-size:24px;line-height:1.3;color:${NAVY};">Thank you, ${esc(firstName)}.</h1>
${paragraphs}
<p style="margin:6px 0 22px 0;">${button(whatsappHref(org.phone), "Message us on WhatsApp", true)}${button(telHref(org.phone), "Call us", false)}</p>
<p style="margin:0 0 8px 0;font-size:12px;line-height:1.6;color:${MUTED};">This is an enquiry, not a loan approval. A lender decides after its own checks. If you did not make this enquiry, you can ignore this email.</p>`,
  );
}

type Row = [label: string, value: string];

/** What the team receives for each new enquiry or partner sign-up. */
export function teamAlert(org: Org, heading: string, rows: Row[], detail: string, phone: string, whatsappText: string): string {
  const table = rows
    .filter(([, v]) => v)
    .map(
      ([k, v]) =>
        `<tr><td style="padding:9px 0;width:120px;font-size:13px;color:${MUTED};border-bottom:1px solid #eef0f6;">${esc(k)}</td><td style="padding:9px 0;font-size:14px;font-weight:600;border-bottom:1px solid #eef0f6;">${esc(v)}</td></tr>`,
    )
    .join("");
  return frame(
    org,
    heading,
    `<p style="margin:0 0 6px 0;font-size:12px;font-weight:700;letter-spacing:1.5px;color:${GOLD_DARK};text-transform:uppercase;">${esc(heading)}</p>
<h1 style="margin:0 0 18px 0;font-size:22px;line-height:1.3;color:${NAVY};">${esc(rows[0]?.[1] ?? "New enquiry")}</h1>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px 0;">${table}</table>
${
  detail
    ? `<p style="margin:0 0 6px 0;font-size:12px;font-weight:700;letter-spacing:1.5px;color:${GOLD_DARK};text-transform:uppercase;">Details</p>
<div style="background:${PALE};border-radius:10px;padding:14px 16px;font-size:14px;line-height:1.6;white-space:pre-wrap;margin:0 0 20px 0;">${esc(detail)}</div>`
    : ""
}
<p style="margin:0 0 20px 0;">${button(telHref(phone), "Call the customer", true)}${button(whatsappHref(phone, whatsappText), "WhatsApp", false)}</p>`,
  );
}

/** The team's note that a client sent a testimonial, with their words and a button to the review screen. Nothing is published by it. */
export function testimonialAlert(org: Org, rows: Row[], quote: string, reviewUrl: string): string {
  const table = rows
    .filter(([, v]) => v)
    .map(([k, v]) => `<tr><td style="padding:9px 0;width:120px;font-size:13px;color:${MUTED};border-bottom:1px solid #eef0f6;">${esc(k)}</td><td style="padding:9px 0;font-size:14px;font-weight:600;border-bottom:1px solid #eef0f6;">${esc(v)}</td></tr>`)
    .join("");
  return frame(
    org,
    "New client testimonial",
    `<p style="margin:0 0 6px 0;font-size:12px;font-weight:700;letter-spacing:1.5px;color:${GOLD_DARK};text-transform:uppercase;">New client testimonial</p>
<h1 style="margin:0 0 18px 0;font-size:22px;line-height:1.3;color:${NAVY};">${esc(rows[0]?.[1] ?? "A client")} sent their experience</h1>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px 0;">${table}</table>
<p style="margin:0 0 6px 0;font-size:12px;font-weight:700;letter-spacing:1.5px;color:${GOLD_DARK};text-transform:uppercase;">What they said</p>
<div style="background:${PALE};border-radius:10px;padding:14px 16px;font-size:14px;line-height:1.6;white-space:pre-wrap;margin:0 0 20px 0;">${esc(quote)}</div>
<p style="margin:0 0 14px 0;font-size:13px;line-height:1.6;color:${MUTED};">Nothing is on the website yet. Open the review screen to add it as a story, or turn it down.</p>
<p style="margin:0 0 20px 0;">${button(reviewUrl, "Review in the CRM", true)}</p>`,
  );
}

/** The code that proves a mobile number is theirs, before a GCS ID is sent. */
export function recoveryCode(org: Org, code: string, validMinutes: number, idName: string): string {
  return frame(
    org,
    `Your ${org.name} code is ${code}`,
    `<h1 style="margin:0 0 12px 0;font-size:22px;line-height:1.3;color:${NAVY};">Your confirmation code</h1>
<p style="margin:0 0 18px 0;font-size:15px;line-height:1.6;">Type this code on the Track Application page to get your ${esc(idName)}.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px 0;"><tr><td style="background:${PALE};border:1px solid ${GOLD};border-radius:12px;padding:16px 28px;font-size:34px;font-weight:700;letter-spacing:10px;color:${NAVY};">${esc(code)}</td></tr></table>
<p style="margin:0 0 8px 0;font-size:13px;line-height:1.6;color:${MUTED};">It works for ${validMinutes} minutes. Please do not share it with anyone. If you did not ask for it, you can ignore this email.</p>`,
  );
}

/** The link to the customer's own application form, with a note about the code they will be asked for. */
export function applicationFormLink(org: Org, name: string, url: string, product: string, validUntil: string, needsCode: boolean): string {
  return frame(
    org,
    `Please fill in your ${product} application`,
    `<h1 style="margin:0 0 12px 0;font-size:22px;line-height:1.3;color:${NAVY};">Your ${esc(product)} application</h1>
<p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;">Hello ${esc(name)}, please fill in your application and upload your documents using the button below. It saves as you go, so you can come back to it.</p>
<p style="margin:0 0 18px 0;"><a href="${esc(url)}" style="display:inline-block;background:${NAVY};color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 26px;border-radius:10px;">Open my application</a></p>
<p style="margin:0 0 8px 0;font-size:13px;line-height:1.6;color:${MUTED};">${needsCode ? "For your safety we will email you a one-time code when you open it, so keep this email address handy. " : ""}The link works until ${esc(validUntil)}. Please do not forward it. Keep your PAN and ID and income documents ready.</p>`,
  );
}

/** The code that opens the customer's application form link. */
export function formCode(org: Org, code: string, validMinutes: number): string {
  return frame(
    org,
    `Your ${org.name} code is ${code}`,
    `<h1 style="margin:0 0 12px 0;font-size:22px;line-height:1.3;color:${NAVY};">Your code to open the application form</h1>
<p style="margin:0 0 18px 0;font-size:15px;line-height:1.6;">Type this code on the form page to open your application.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px 0;"><tr><td style="background:${PALE};border:1px solid ${GOLD};border-radius:12px;padding:16px 28px;font-size:34px;font-weight:700;letter-spacing:10px;color:${NAVY};">${esc(code)}</td></tr></table>
<p style="margin:0 0 8px 0;font-size:13px;line-height:1.6;color:${MUTED};">It works for ${validMinutes} minutes. Please do not share it with anyone. If you did not ask for it, you can ignore this email.</p>`,
  );
}

export type TrackingAccess = { name: string; product: string; gcsId: string; leadNo: number | null; accessCode: string; url: string };

/** What a customer needs to follow their file: the GCS ID, the access code, and the link. */
export function trackingAccess(org: Org, f: TrackingAccess): string {
  const box = (label: string, value: string, spacing: number) =>
    `<p style="margin:0 0 4px 0;font-size:12px;font-weight:700;letter-spacing:1px;color:${MUTED};">${label}</p><table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px 0;"><tr><td style="background:${PALE};border:1px solid ${GOLD};border-radius:10px;padding:12px 22px;font-size:24px;font-weight:700;letter-spacing:${spacing}px;color:${NAVY};">${esc(value)}</td></tr></table>`;
  return frame(
    org,
    `Your GCS ID is ${f.gcsId}`,
    `<h1 style="margin:0 0 12px 0;font-size:22px;line-height:1.3;color:${NAVY};">Track your application</h1>
<p style="margin:0 0 18px 0;font-size:15px;line-height:1.6;">Hello ${esc(f.name)}, your ${esc(f.product)} file is open with us. Use these details to see where it stands and to send us your documents.</p>
${box("YOUR GCS ID", f.gcsId, 2)}${box("YOUR ACCESS CODE", f.accessCode, 6)}${f.leadNo ? `<p style="margin:0 0 16px 0;font-size:14px;color:${MUTED};">Your enquiry (lead) number is <strong style="color:${NAVY};">${f.leadNo}</strong>. It works in place of the GCS ID.</p>` : ""}
<p style="margin:0 0 18px 0;">${button(f.url, "Track my application", true)}</p>
<p style="margin:0 0 8px 0;font-size:13px;line-height:1.6;color:${MUTED};">Please do not share your access code. We will never ask you for a password, PIN or bank OTP.</p>`,
  );
}

/** The one-time code that opens the tracking page. */
export function trackingCode(org: Org, code: string, validMinutes: number, title = "Your code to track your application", ask = "Type this code on the tracking page."): string {
  return frame(
    org,
    `Your ${org.name} code is ${code}`,
    `<h1 style="margin:0 0 12px 0;font-size:22px;line-height:1.3;color:${NAVY};">${title}</h1>
<p style="margin:0 0 18px 0;font-size:15px;line-height:1.6;">${ask}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px 0;"><tr><td style="background:${PALE};border:1px solid ${GOLD};border-radius:12px;padding:16px 28px;font-size:34px;font-weight:700;letter-spacing:10px;color:${NAVY};">${esc(code)}</td></tr></table>
<p style="margin:0 0 8px 0;font-size:13px;line-height:1.6;color:${MUTED};">It works for ${validMinutes} minutes. Please do not share it with anyone. If you did not ask for it, you can ignore this email.</p>`,
  );
}

/** A partner's ID and how to sign in. */
export function partnerAccess(org: Org, f: { name: string; partnerId: string; url: string }): string {
  return frame(
    org,
    `Your Partner ID is ${f.partnerId}`,
    `<h1 style="margin:0 0 12px 0;font-size:22px;line-height:1.3;color:${NAVY};">Your partner portal</h1>
<p style="margin:0 0 18px 0;font-size:15px;line-height:1.6;">Hello ${esc(f.name)}, follow the cases you refer to us and your commission here.</p>
<p style="margin:0 0 4px 0;font-size:12px;font-weight:700;letter-spacing:1px;color:${MUTED};">YOUR PARTNER ID</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px 0;"><tr><td style="background:${PALE};border:1px solid ${GOLD};border-radius:10px;padding:12px 22px;font-size:24px;font-weight:700;letter-spacing:2px;color:${NAVY};">${esc(f.partnerId)}</td></tr></table>
<p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">To sign in, open the link, then choose <strong>Email me a code</strong>.</p>
<p style="margin:0 0 18px 0;">${button(f.url, "Open the partner portal", true)}</p>`,
  );
}

/** A case credited to a partner, or one of theirs that moved. */
export function partnerCase(org: Org, f: { name: string; title: string; rows: [string, string][]; url: string }): string {
  const rows = f.rows.map(([k, v]) => `<tr><td style="padding:6px 16px 6px 0;font-size:13px;color:${MUTED};">${esc(k)}</td><td style="padding:6px 0;font-size:14px;font-weight:700;color:${NAVY};">${esc(v)}</td></tr>`).join("");
  return frame(
    org,
    f.title,
    `<h1 style="margin:0 0 12px 0;font-size:22px;line-height:1.3;color:${NAVY};">${esc(f.title)}</h1>
<p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;">Hello ${esc(f.name)},</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px 0;">${rows}</table>
<p style="margin:0 0 18px 0;">${button(f.url, "See your cases", true)}</p>`,
  );
}

/** The GCS ID(s) a client or partner asked for, sent only to the email address held on their file. */
export function gcsIdMessage(org: Org, idName: string, ids: string[]): string {
  const rows = ids
    .map((id) => `<tr><td style="background:${PALE};border:1px solid ${GOLD};border-radius:10px;padding:12px 22px;font-size:24px;font-weight:700;letter-spacing:2px;color:${NAVY};">${esc(id)}</td></tr><tr><td style="height:8px;"></td></tr>`)
    .join("");
  return frame(
    org,
    `Your ${idName}`,
    `<h1 style="margin:0 0 12px 0;font-size:22px;line-height:1.3;color:${NAVY};">Your ${esc(idName)}</h1>
<p style="margin:0 0 18px 0;font-size:15px;line-height:1.6;">Here ${ids.length > 1 ? "are your IDs, newest first" : "is your ID"}. Use ${ids.length > 1 ? "one" : "it"} with your mobile number on the Track Application page.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 14px 0;">${rows}</table>
<p style="margin:0 0 8px 0;font-size:13px;line-height:1.6;color:${MUTED};">Keep it private. If you did not ask for it, please call us on ${esc(org.phone)}.</p>`,
  );
}

/** The one-time code that signs a visitor in to the website chat. */
export function signInCode(org: Org, firstName: string, code: string, validMinutes: number): string {
  return frame(
    org,
    `Your ${org.name} code is ${code}`,
    `<h1 style="margin:0 0 12px 0;font-size:22px;line-height:1.3;color:${NAVY};">Hi ${esc(firstName)}, here is your code</h1>
<p style="margin:0 0 18px 0;font-size:15px;line-height:1.6;">Type this code in the chat window to start talking to Ria, our assistant.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px 0;"><tr><td style="background:${PALE};border:1px solid ${GOLD};border-radius:12px;padding:16px 28px;font-size:34px;font-weight:700;letter-spacing:10px;color:${NAVY};">${esc(code)}</td></tr></table>
<p style="margin:0 0 8px 0;font-size:13px;line-height:1.6;color:${MUTED};">It works for ${validMinutes} minutes. Please do not share it with anyone. If you did not ask for it, you can ignore this email.</p>`,
  );
}

/** A short note to the team that a file moved a step: what happened, the details, and a button to open it. */
export function stepAlert(org: Org, step: string, headline: string, rows: Row[], openUrl: string, buttonLabel: string): string {
  const table = rows
    .filter(([, v]) => v)
    .map(([k, v]) => `<tr><td style="padding:9px 0;width:130px;font-size:13px;color:${MUTED};border-bottom:1px solid #eef0f6;">${esc(k)}</td><td style="padding:9px 0;font-size:14px;font-weight:600;color:${NAVY};border-bottom:1px solid #eef0f6;">${esc(v)}</td></tr>`)
    .join("");
  return frame(
    org,
    headline,
    `<p style="margin:0 0 6px 0;font-size:12px;font-weight:700;letter-spacing:1.5px;color:${GOLD_DARK};text-transform:uppercase;">${esc(step)}</p>
<h1 style="margin:0 0 18px 0;font-size:21px;line-height:1.3;color:${NAVY};">${esc(headline)}</h1>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px 0;">${table}</table>
<p style="margin:0 0 20px 0;">${button(openUrl, buttonLabel, true)}</p>`,
  );
}
