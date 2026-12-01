// The GCS loan application form that goes to the bank with a file: only what lenders' own forms have in common, kept short.
// Applicants sit side by side, with a photograph box each, then accounts and loans, property, references, documents and
// signatures. Pure: it takes the file and returns the PDF. What the CRM does not hold is left blank, to be filled by hand.
import { textWidth, wrap, plain } from "../applications/simple-pdf";
import { amount, date, type Brand, type SheetApplication } from "./sheet-build";
import { assemblePdf, readLogo, type PdfPage } from "./sheet-draw";
import { rupeeNumber, type Details } from "./sheet-fields";

export type FormExtras = { advisor: string | null; documents: { category: string; fileName: string }[] };

const NAVY = "0B1849";
const GOLD = "E4B028";
const LABEL = "5B6478";
const LINE = "BFC5D8";
const PALE = "FBF0D2";
const TINT = "F4F5F9";

const W = 595;
const H = 842;
const M = 28;
const WIDE = W - M * 2;
const FOOT = 40;

type Cell = { label: string; value?: string; span?: number };
type Person = SheetApplication["applicants"][number];

const bag = (v: unknown): Details => (v && typeof v === "object" ? (v as Details) : {});
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const rgb = (hex: string) => [0, 2, 4].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(" ");
const esc = (t: string) => t.replace(/[\\()]/g, "\\$&");

const PRODUCTS: [string, RegExp][] = [
  ["Home loan", /home loan|housing/i],
  ["Loan against property", /against property|\blap\b/i],
  ["Business loan", /business/i],
  ["Working capital / OD / CC", /working capital|overdraft|cash credit|\bdod\b/i],
  ["Personal loan", /personal/i],
  ["Education loan", /education/i],
  ["Vehicle loan", /car|vehicle/i],
];

export function applicationFormPdf(app: SheetApplication, extras: FormExtras, brand: Brand): Buffer {
  const logo = readLogo();
  const pages: PdfPage[] = [];
  let ops: string[] = [];
  let y = 0;

  const write = (t: string, x: number, at: number, size: number, bold = false, colour = NAVY) => {
    const text = plain(t);
    if (text) ops.push(`${rgb(colour)} rg BT /F${bold ? 2 : 1} ${size} Tf ${x.toFixed(1)} ${at.toFixed(1)} Td (${esc(text)}) Tj ET`);
  };
  const fill = (x: number, top: number, w: number, h: number, colour: string) => ops.push(`${rgb(colour)} rg ${x.toFixed(1)} ${(top - h).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);
  const frame = (x: number, top: number, w: number, h: number, colour = LINE) => ops.push(`${rgb(colour)} RG 0.7 w ${x.toFixed(1)} ${(top - h).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re S`);
  /** Text held to a width: the lines that fit, made smaller first if one long word would not. */
  const lines = (t: string, size: number, width: number) => (t ? wrap(t, size, width) : []);

  const open = () => {
    ops = [];
    pages.push({ w: W, h: H, ops });
    y = H - M;
    if (pages.length === 1) {
      if (logo) ops.push(`q ${((52 * logo.width) / logo.height).toFixed(1)} 0 0 52 ${M} ${y - 52} cm /Logo Do Q`);
      else write(brand.company, M, y - 26, 14, true);
      const title = "LOAN APPLICATION FORM";
      write(title, W - M - textWidth(title, 16), y - 18, 16, true);
      const contact = plain(brand.contact);
      write(contact, W - M - textWidth(contact, 7.5), y - 31, 7.5, false, LABEL);
      const ref = `Application No. ${brand.reference}   |   Date ${brand.date}`;
      write(ref, W - M - textWidth(ref, 9), y - 46, 9, true);
      y -= 58;
      fill(M, y, WIDE, 2.5, GOLD);
      y -= 10;
    } else {
      write(`${brand.company}  |  Loan Application Form`, M, y - 8, 8.5, true);
      const right = [brand.customer, brand.reference].filter(Boolean).join("  |  ");
      write(right, W - M - textWidth(plain(right), 8), y - 8, 8, false, LABEL);
      y -= 14;
      fill(M, y, WIDE, 1.2, GOLD);
      y -= 10;
    }
  };
  const room = (need: number) => {
    if (y - need < FOOT) open();
  };

  let number = 0;
  const section = (title: string, keep = 60) => {
    room(keep + 22);
    y -= 6;
    fill(M, y, WIDE, 16, NAVY);
    fill(M, y, 22, 16, GOLD);
    number += 1;
    write(String(number), M + 8, y - 11.2, 9, true);
    write(title.toUpperCase(), M + 29, y - 11.2, 9, true, "FFFFFF");
    y -= 20;
  };
  /** A row of boxed answers, `per` to a row; a cell may span several. */
  const fields = (cells: Cell[], per = 2, width = WIDE) => {
    let row: Cell[] = [];
    let used = 0;
    const flush = () => {
      if (!row.length) return;
      const unit = width / per;
      const laid = row.map((c) => ({ c, w: unit * (c.span ?? 1), text: lines(s(c.value), 9, unit * (c.span ?? 1) - 8) }));
      const h = Math.max(25, ...laid.map((l) => 15 + Math.max(1, l.text.length) * 10.5));
      room(h);
      let x = M;
      for (const l of laid) {
        frame(x, y, l.w, h);
        write(l.c.label, x + 4, y - 8, 6.5, false, LABEL);
        l.text.forEach((t, i) => write(t, x + 4, y - 19 - i * 10.5, 9, true));
        x += l.w;
      }
      y -= h;
      row = [];
      used = 0;
    };
    for (const c of cells) {
      const span = c.span ?? 1;
      if (used + span > per) flush();
      row.push(c);
      used += span;
    }
    flush();
  };

  /** A question answered by ticking: the box matching `chosen` is ticked. An answer outside the list ticks "Other". */
  const ticks = (label: string, options: string[], chosen: string | string[], width = WIDE) => {
    const picked = (Array.isArray(chosen) ? chosen : [chosen]).filter(Boolean).map((c) => c.toLowerCase());
    const isOn = (o: string) => picked.includes(o.toLowerCase()) || (o === "Other" && picked.length > 0 && !picked.some((p) => options.some((x) => x.toLowerCase() === p)));
    const start = M + 118;
    const places: { o: string; x: number; row: number }[] = [];
    let x = start;
    let row = 0;
    for (const o of options) {
      const w = 15 + textWidth(o, 8) + 12;
      if (x + w > M + width && x > start) {
        x = start;
        row += 1;
      }
      places.push({ o, x, row });
      x += w;
    }
    const h = 17 + row * 13;
    room(h);
    frame(M, y, width, h);
    fill(M, y, 112, h, TINT);
    lines(label, 7.5, 102).forEach((t, i) => write(t, M + 5, y - 11 - i * 9, 7.5, true, LABEL));
    for (const p of places) {
      const top = y - 4.5 - p.row * 13;
      const on = isOn(p.o);
      if (on) fill(p.x, top, 8.5, 8.5, NAVY);
      frame(p.x, top, 8.5, 8.5, on ? NAVY : "8A92AB");
      if (on) ops.push(`${rgb("FFFFFF")} RG 1.1 w ${(p.x + 1.8).toFixed(1)} ${(top - 4.4).toFixed(1)} m ${(p.x + 3.6).toFixed(1)} ${(top - 6.4).toFixed(1)} l ${(p.x + 6.9).toFixed(1)} ${(top - 2.2).toFixed(1)} l S`);
      write(p.o, p.x + 12, top - 7, 8, on);
    }
    y -= h;
  };

  const table = (head: string[], widths: number[], rows: string[][], minRows = 2) => {
    const total = widths.reduce((a, b) => a + b, 0);
    const cols = widths.map((w) => (w / total) * WIDE);
    const body = [...rows];
    while (body.length < minRows) body.push(head.map(() => ""));
    const draw = (cells: string[], heading: boolean) => {
      const text = cells.map((c, i) => lines(c, heading ? 7 : 8, cols[i]! - 8));
      const h = Math.max(heading ? 16 : 18, ...text.map((t) => 7 + t.length * 9.5));
      if (y - h < FOOT) {
        open();
        if (!heading) draw(head, true);
      }
      let x = M;
      text.forEach((t, i) => {
        if (heading) fill(x, y, cols[i]!, h, PALE);
        frame(x, y, cols[i]!, h);
        t.forEach((line, n) => write(line, x + 4, y - 11 - n * 9.5, heading ? 7 : 8, heading));
        x += cols[i]!;
      });
      y -= h;
    };
    room(52);
    draw(head, true);
    for (const r of body) draw(r, false);
  };

  const people = [...app.applicants].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  const who = (i: number) => (i === 0 ? "Applicant" : `Co-applicant ${i}`);

  /** One question a row, one column a person; three people to a block so the columns stay readable. */
  const beside = (rows: [string, (p: Person) => string][], photo = false) => {
    const NAMES = 112;
    for (let from = 0; from < people.length; from += 3) {
      const group = people.slice(from, from + 3);
      const w = (WIDE - NAMES) / Math.max(2, group.length);
      const columns = Math.max(2, group.length);
      const heading = () => {
        for (let n = -1; n < columns; n++) {
          const x = n < 0 ? M : M + NAMES + n * w;
          fill(x, y, n < 0 ? NAMES : w, 14, PALE);
          frame(x, y, n < 0 ? NAMES : w, 14);
          if (n >= 0 && group[n]) write(who(from + n), x + 5, y - 10, 8, true);
        }
        y -= 14;
      };
      room(photo ? 130 : 50);
      heading();
      if (photo) {
        const h = 76;
        fill(M, y, NAMES, h, TINT);
        frame(M, y, NAMES, h);
        write("Photograph", M + 5, y - h / 2 - 3, 7.5, true, LABEL);
        for (let n = 0; n < columns; n++) {
          const x = M + NAMES + n * w;
          frame(x, y, w, h);
          if (!group[n]) continue;
          frame(x + w / 2 - 30, y - 4, 60, h - 8, "8A92AB");
          ["Photo", "sign across"].forEach((t, k) => write(t, x + w / 2 - textWidth(t, 7) / 2, y - h / 2 + 3 - k * 9, 7, false, LABEL));
        }
        y -= h;
      }
      for (const [label, of] of rows) {
        const text = group.map((p) => lines(of(p), 8.5, w - 10));
        const name = lines(label, 7.5, NAMES - 8);
        const h = Math.max(15, 5 + Math.max(1, name.length) * 9, ...text.map((t) => 5 + t.length * 10));
        if (y - h < FOOT) {
          open();
          heading();
        }
        fill(M, y, NAMES, h, TINT);
        frame(M, y, NAMES, h);
        name.forEach((t, k) => write(t, M + 5, y - 10.5 - k * 9, 7.5, true, LABEL));
        for (let n = 0; n < columns; n++) {
          const x = M + NAMES + n * w;
          frame(x, y, w, h);
          text[n]?.forEach((t, k) => write(t, x + 5, y - 10.5 - k * 10, 8.5));
        }
        y -= h;
      }
      y -= 2;
    }
  };

  const detail = (key: string) => (p: Person) => bag(p.details)[key] ?? "";
  const words = (v: unknown) => s(v).toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()).replace(/\bllp\b/i, "LLP");
  const joined = (...v: string[]) => v.filter(Boolean).join(" / ");
  open();

  section("Loan requirement", 90);
  const product = app.loanProduct?.name ?? "";
  const matched = PRODUCTS.find(([, re]) => re.test(product))?.[0];
  ticks("Loan type", [...PRODUCTS.map((p) => p[0]), "Other"], matched ?? product);
  fields([
    { label: "Loan amount required (Rs)", value: amount(app.requestedAmount) },
    { label: "Tenure (months)", value: s(app.tenureMonths) },
    { label: "Bank / NBFC", value: app.lender?.name ?? "" },
    { label: "Purpose of loan", value: app.purpose ?? "", span: 3 },
  ], 3);

  section("Personal details", 200);
  beside([
    ["Full name (as per PAN)", (p) => p.name],
    ["Relationship", (p) => (p.isPrimary ? "Self" : s(p.relation))],
    ["Date of birth", (p) => date(p.dateOfBirth)],
    ["Gender / marital status", (p) => joined(detail("gender")(p), detail("maritalStatus")(p))],
    ["Mobile number", (p) => s(p.phone)],
    ["Email", (p) => s(p.email)],
    ["PAN", (p) => s(p.pan)],
    ["Aadhaar (last 4 digits)", (p) => s(p.aadhaarLast4)],
    ["Father's name", detail("fatherName")],
    ["Mother's name", detail("motherName")],
    ["Qualification", detail("education")],
    ["Present address", (p) => [p.address, p.city && !p.address?.toLowerCase().includes(p.city.toLowerCase()) ? p.city : null, p.pincode && !p.address?.includes(p.pincode) ? p.pincode : null].filter(Boolean).join(", ")],
    ["Residence type / since", (p) => joined(detail("residenceType")(p), detail("currentSince")(p))],
    ["Permanent address", detail("permanentAddress")],
  ], true);

  section("Occupation and income", 110);
  beside([
    ["Occupation", (p) => words(p.employmentType)],
    ["Company / business name", (p) => s(p.employerName)],
    ["Constitution / designation", (p) => joined(words(p.constitution), detail("designation")(p))],
    ["Office / business address", detail("businessAddress")],
    ["In this job or business", detail("currentExperience")],
    ["Total experience", detail("totalExperience")],
    ["GSTIN (if registered)", detail("gstin")],
    ["Net monthly income (Rs)", (p) => amount(p.monthlyIncome)],
    ["Annual turnover (Rs)", (p) => amount(bag(p.details).annualTurnover)],
  ]);

  section("Bank account", 80);
  const accounts = people.flatMap((p, i) => {
    const d = bag(p.details);
    return d.bank1Name || d.bank1Account ? [[who(i), d.bank1Name ?? "", d.bank1Branch ?? "", d.bank1Account ?? "", d.bank1Type ?? ""]] : [];
  });
  table(["Account holder", "Bank", "Branch", "Account number", "Type"], [18, 24, 20, 24, 14], accounts, 2);

  section("Existing loans and EMIs", 80);
  const loans = app.existingLoans.map((l) => {
    const d = bag(l.details);
    return [l.lenderName, s(l.loanType), amount(d.amount), amount(l.outstanding), amount(l.emi), people.find((p) => p.id === l.applicantId)?.name ?? ""];
  });
  const emi = app.existingLoans.reduce((sum, l) => sum + (rupeeNumber(s(l.emi)) ?? 0), 0);
  if (loans.length > 1 && emi) loans.push(["Total", "", "", "", amount(emi), ""]);
  table(["Bank / NBFC", "Type", "Loan amount", "Outstanding", "EMI", "Borrower"], [22, 17, 15, 15, 11, 20], loans, 2);

  // only for a loan that has a property behind it
  const property = bag(app.sheetProperty);
  if (Object.values(property).some(Boolean) || /home|property|mortgage|\blap\b|lease/i.test(product)) {
    section("Property offered as security", 90);
    fields([
      { label: "Property address", value: property.propertyAddress ?? "", span: 3 },
      { label: "Type / stage", value: joined(property.propertyType ?? "", property.propertyStatus ?? "") },
      { label: "Present use", value: property.propertyUse ?? "" },
      { label: "Area (sq. ft.)", value: property.propertyArea ?? "" },
      { label: "Owner(s)", value: property.propertyOwner ?? "" },
      { label: "Agreement value (Rs)", value: amount(property.agreementValue) },
      { label: "Market value (Rs)", value: amount(property.marketValue || app.creditEvaluation?.propertyValue) },
    ], 3);
  }

  section("References", 60);
  const refs = [...app.references].sort((a, b) => Number(a.kind === "TRADE") - Number(b.kind === "TRADE"));
  table(["Name", "Relationship", "Mobile number", "Address"], [24, 20, 18, 38], refs.map((r) => [r.name, r.kind === "TRADE" ? joined("Business", s(r.relation)) : s(r.relation), r.phone, s(r.address)]), 2);

  section("Documents enclosed", 40);
  const kinds = ["KYC", "Income proof", "Bank statement", "Business proof", "Property papers", "Sanction letter", "Other"];
  const have = new Set(extras.documents.map((d) => (kinds.includes(d.category) ? d.category : "Other")));
  ticks("Enclosed", kinds, kinds.filter((k) => have.has(k)));

  section("Declaration", 140);
  const terms = [
    "I/We confirm that the details in this form are true and complete, and agree that they may be shared with banks and NBFCs for this loan application.",
    "I/We authorise the lender to verify them, to obtain my/our credit report and to contact me/us about this application.",
    "I/We understand that sanction, amount, rate and terms are decided by the lender alone.",
  ];
  terms.forEach((t, i) => {
    const text = lines(t, 8, WIDE - 18);
    room(text.length * 10 + 3);
    write(`${i + 1}.`, M + 2, y - 9, 8, true);
    text.forEach((line, n) => write(line, M + 16, y - 9 - n * 10, 8));
    y -= text.length * 10 + 3;
  });
  y -= 4;
  // up to three signature boxes to a row
  for (let i = 0; i < people.length; i += 3) {
    room(64);
    const group = people.slice(i, i + 3);
    const w = (WIDE - 12) / Math.max(2, group.length);
    group.forEach((p, n) => {
      const x = M + n * (w + 6);
      frame(x, y, w, 58, NAVY);
      fill(x, y, w, 13, TINT);
      write(lines(`${who(i + n)}: ${p.name}`, 7.5, w - 10)[0] ?? "", x + 5, y - 9.5, 7.5, true);
      write("Signature", x + 5, y - 43, 7, false, LABEL);
      write("Date and place", x + 5, y - 53, 7, false, LABEL);
    });
    y -= 64;
  }

  pages.forEach((p, i) => {
    ops = p.ops;
    fill(M, 31, WIDE, 0.8, GOLD);
    write("Confidential: for loan assessment only", M, 20, 7, false, LABEL);
    const n = `Page ${i + 1} of ${pages.length}`;
    write(n, W - M - textWidth(n, 7), 20, 7, false, LABEL);
    const initials = "Initials: ______________";
    write(initials, (W - textWidth(initials, 7)) / 2, 20, 7, false, LABEL);
    write(lines(brand.address, 6.5, WIDE)[0] ?? "", M, 10, 6.5, false, LABEL);
  });
  return assemblePdf(pages, logo);
}
