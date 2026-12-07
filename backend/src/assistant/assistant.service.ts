import { BadRequestException, ForbiddenException, Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApplicationStatus, AuditAction, LeadStatus, Role } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { LeadsService } from "../leads/leads.service";
import { ApplicationsService } from "../applications/applications.service";
import { SearchService } from "../search/search.service";
import { AuditService } from "../audit/audit.service";
import { SettingsService } from "../settings/settings.service";
import { istDayEnd, istParts } from "../common/date.util";
import type { AuthUser } from "../auth/auth.decorators";
import { PLACEHOLDER, redact } from "./redact";
import { FORMAT_HINT, LARGE_PAGES, MAX_CHARS, OUTPUT_FORMATS, buildOutput, isBlockedVideo, prepare, type OutputFormat } from "./file-work";
import { APP_EDITABLE, DOC_FIELDS, LEAD_EDITABLE, LEAD_NEW, checkProposal, openProposal, sealProposal, type ActionKind } from "./ria-actions";
import { ChecklistService } from "../checklist/checklist.service";
import { LenderPoliciesService } from "../lender-policies/lender-policies.service";
import { checkQuery, MAX_ROWS, VIEW_CATALOG } from "./sql-guard";

export type ChatMessage = { role: "user" | "assistant"; content: string };

/** Identity numbers someone types, or that an earlier answer showed on screen, are masked before the model sees them. */
const PAN_NUMBER = /\b[A-Z]{5}\d{4}[A-Z]\b/g;
const AADHAAR_NUMBER = /\b\d{4}\s?\d{4}\s?\d{4}\b/g;
const IFSC_CODE = /\b[A-Z]{4}0[A-Z0-9]{6}\b/g;
const GST_NUMBER = /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g;
export const maskIdentity = (text: string) =>
  text.replace(GST_NUMBER, "[GST hidden]").replace(PAN_NUMBER, "[PAN hidden]").replace(IFSC_CODE, "[IFSC hidden]").replace(AADHAAR_NUMBER, "[number hidden]");

type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
type ModelMessage =
  | { role: "system" | "user" | "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

const MAX_ROUNDS = 5;

const TOOLS = [
  {
    type: "function",
    function: {
      name: "search",
      description:
        "Search the CRM for people and files by name, phone number, email, lead number or application number. Returns matching leads, applications, partners and lenders, each with an id.",
      parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
    },
  },
  {
    type: "function",
    function: {
      name: "get_lead",
      description: "Full details of one lead: contact, loan wanted, status, owner, follow-up notes, the answers they gave on the website form. Use the id from search, or the lead number.",
      parameters: { type: "object", properties: { id: { type: "string" }, lead_no: { type: "number" } } },
    },
  },
  {
    type: "function",
    function: {
      name: "get_partner",
      description: "Full details of one sourcing partner (managers and admins only): contact, commission rate, GST and bank details. Give the partner's code (like GCS-BSA-001), phone or name.",
      parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
    },
  },
  {
    type: "function",
    function: {
      name: "get_application",
      description: "Full details of one loan application (file): applicants, loan and lender, status, documents, sanction and disbursements. Use the id from search.",
      parameters: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
    },
  },
  {
    type: "function",
    function: {
      name: "run_query",
      description: `Answer any question about the CRM's data with one read-only SQL SELECT. Use it for counts, totals, lists, comparisons, rankings and anything over a period, such as "how many leads came from Google this month", "total disbursed by lender", "which advisor has the most open files". You only see what this person is allowed to see.
${VIEW_CATALOG}`,
      parameters: { type: "object", properties: { sql: { type: "string", description: "One SELECT statement over the ai_ views." } }, required: ["sql"] },
    },
  },
  {
    type: "function",
    function: {
      name: "lender_match",
      description: "Which lenders suit one lead, using the lender policies the CRM holds (the same Smart lender match staff use). Give the lead number or id. Returns the best-fitting lenders with why, and what is missing or fails. The lead needs a loan type set.",
      parameters: { type: "object", properties: { lead_no: { type: "number" }, id: { type: "string" } } },
    },
  },
  {
    type: "function",
    function: {
      name: "find_data_issues",
      description: "Data clean-up check on open leads this person can see: leads sharing one phone number (possible duplicates), leads missing a phone, city, loan type or owner, and open leads whose follow-up date is long past. Returns counts and examples with lead numbers. Use for 'clean up', 'duplicates', 'what is missing'.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "file_gaps",
      description: "What is still pending on one loan application: the document checklist lines not yet received, so staff know what to chase. Use the application id from search. Use for 'what is pending on this file', 'what documents are missing'.",
      parameters: { type: "object", properties: { application_id: { type: "string" } }, required: ["application_id"] },
    },
  },
  {
    type: "function",
    function: {
      name: "contact_history",
      description: "What has happened with one lead outside the follow-up notes: recent phone calls (when, how long, the saved summary) and the saved WhatsApp chat reading (summary, mood, next step). Use for 'what did we last talk about', 'did anyone call him', 'what did he say on WhatsApp'.",
      parameters: { type: "object", properties: { lead_no: { type: "number" }, id: { type: "string" } } },
    },
  },
  {
    type: "function",
    function: {
      name: "export_table",
      description: "Make a downloadable Excel file from one read-only SQL SELECT over the ai_ views (up to 2000 rows), for when someone wants a report, a list or a table as a file. Same rules as run_query. Give a short title. Say in your reply what the file holds; the person gets the download button.",
      parameters: { type: "object", properties: { sql: { type: "string" }, title: { type: "string" } }, required: ["sql", "title"] },
    },
  },
  {
    type: "function",
    function: {
      name: "overview",
      description: "Counts: leads by status, applications by status, and follow-ups due today, for the files this person can see.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "follow_ups_due",
      description: "Leads whose follow-up is due today or overdue, oldest first.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "daily_brief",
      description: "Today's brief for this person: follow-ups due or overdue, new leads nobody has touched in 2+ days, open leads with no next follow-up date, applications stuck 7+ days, and sanctions expiring within 15 days. Use it for 'my day', 'brief', 'what should I do today'.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "recent_leads",
      description: "The newest leads, optionally only those with one status (NEW, CONTACTED, QUALIFIED, CONVERTED, LOST).",
      parameters: { type: "object", properties: { status: { type: "string" }, limit: { type: "number" } } },
    },
  },
] as const;

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required });
/** Offered to the Super Admin only. They never change anything: each one asks the person to approve on screen first. */
const WRITE_TOOLS = [
  {
    type: "function",
    function: {
      name: "propose_lead_update",
      description: `Propose changing fields on one existing lead. Nothing changes until the person taps Approve. Allowed fields: ${LEAD_EDITABLE.join(", ")}. Use real values only; status is one of NEW, CONTACTED, QUALIFIED, CONVERTED, LOST. nextFollowUpAt is an ISO date.`,
      parameters: obj({ lead_id: { type: "string" }, lead_no: { type: "number" }, changes: { type: "object" } }, ["changes"]),
    },
  },
  {
    type: "function",
    function: {
      name: "propose_application_update",
      description: `Propose changing fields on one loan application (file). Nothing changes until the person taps Approve. Allowed fields: ${APP_EDITABLE.join(", ")}. status is one of DRAFT, SUBMITTED, BANK_LOGIN, UNDER_REVIEW, SANCTIONED, REJECTED, WITHDRAWN (never DISBURSED); a REJECTED status needs rejectionReason. lenderId comes from a search. Use the application id from search or get_application.`,
      parameters: obj({ application_id: { type: "string" }, changes: { type: "object" } }, ["application_id", "changes"]),
    },
  },
  {
    type: "function",
    function: {
      name: "propose_new_lead",
      description: `Propose adding a new lead. Nothing is added until the person taps Approve. Fields: ${LEAD_NEW.join(", ")}. name and a 10-digit phone are required.`,
      parameters: obj({ fields: { type: "object" } }, ["fields"]),
    },
  },
  {
    type: "function",
    function: {
      name: "propose_follow_up_note",
      description: "Propose adding a follow-up note (and optionally the next follow-up date, dueAt as an ISO date) to a lead. Nothing is saved until the person taps Approve.",
      parameters: obj({ lead_id: { type: "string" }, lead_no: { type: "number" }, note: { type: "string" }, dueAt: { type: "string" } }, ["note"]),
    },
  },
] as const;

const FORECAST_TOOL = {
  type: "function",
  function: {
    name: "forecast",
    description: "Managers and admins: money still to come. Sanctioned but not yet disbursed, by lender, with the commission that would be earned at each lender's default rate, plus the files in progress and their requested amounts. Use for 'forecast', 'expected commission', 'what is in the pipeline in rupees'.",
    parameters: { type: "object", properties: {} },
  },
} as const;

const LENDER_CONTACTS_TOOL = {
  type: "function",
  function: {
    name: "lender_contacts",
    description: "Managers and admins: find the people at a lender (relationship managers and directory contacts) with name, designation, phone, email, city and the loan types they handle. Give part of the lender's name; optionally a loan type or city to narrow it. Use for 'who is our RM at HDFC', 'banker contact for LAP in Pune'.",
    parameters: { type: "object", properties: { lender: { type: "string" }, segment: { type: "string" }, city: { type: "string" } }, required: ["lender"] },
  },
} as const;

const TEAM_TOOL = {
  type: "function",
  function: {
    name: "team_workload",
    description: "Managers and admins: for each staff member, their open leads, follow-ups due or overdue, leads untouched for 3+ days, and applications stuck 7+ days. Use for 'how is the team doing', 'who is behind'.",
    parameters: { type: "object", properties: {} },
  },
} as const;

export type Download = { fileName: string; mime: string; base64: string };
export type PendingChange = { token: string; title: string; lines: string[] };

/**
 * A read-only chat for staff: they ask about a client or the pipeline and it answers from the CRM's own data.
 * It can only look things up through the same scoped services the screens use, so an advisor is never shown
 * another advisor's files, and identity and bank numbers are stripped before the model sees anything.
 */
@Injectable()
export class AssistantService {
  private readonly log = new Logger(AssistantService.name);

  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
    private leads: LeadsService,
    private applications: ApplicationsService,
    private search: SearchService,
    private audit: AuditService,
    private settings: SettingsService,
    private policies: LenderPoliciesService,
    private checklist: ChecklistService,
  ) {}

  get enabled() {
    return Boolean((this.config.get<string>("OPENAI_API_KEY") ?? "").trim());
  }

  /** Super Admin always; anyone else only when an admin ticked "Ria files" for them under Allowances. */
  async canUploadFiles(user: AuthUser) {
    if (user.role === Role.ADMIN) return true;
    const u = await this.prisma.user.findUnique({ where: { id: user.id }, select: { riaFiles: true, active: true } });
    return Boolean(u?.active && u.riaFiles);
  }

  /**
   * Hands Ria one file and an instruction, and returns a file in the shape asked for. Cheap by design: the file is read
   * on our side, squeezed and capped, no CRM lookups and no chat history go with it, and the answer is capped too.
   * Over 10 pages nothing is sent until the person has seen the warning and said go ahead.
   */
  async work(file: { buffer: Buffer; originalname: string; mimetype: string; size: number } | undefined, instruction: string, formatRaw: string, confirmLarge: boolean, user: AuthUser, ip?: string, fillLeadNo?: number) {
    if (!this.enabled) throw new ServiceUnavailableException("The AI assistant is not set up yet. Ask your admin to add the OpenAI key to the server.");
    if (!(await this.canUploadFiles(user))) throw new ForbiddenException("File upload in Ria is not switched on for you. Ask your admin to allow it under Allowances.");
    if (!file) throw new BadRequestException("Choose a file to send.");
    if (isBlockedVideo(file.originalname, file.mimetype)) throw new BadRequestException("Video files (mp4 and other videos) cannot be sent to Ria.");
    const format = (OUTPUT_FORMATS as readonly string[]).includes(formatRaw) ? (formatRaw as OutputFormat) : "txt";
    const ask = maskIdentity(instruction.trim().slice(0, 1000));
    if (!ask) throw new BadRequestException("Say what Ria should do with the file.");

    let prepared;
    try {
      prepared = await prepare(file.buffer, file.originalname, file.mimetype);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    if (prepared.pages > LARGE_PAGES && !confirmLarge) {
      return {
        needsConfirm: true as const,
        pages: prepared.pages,
        message: `This file is about ${prepared.pages} pages, which is large, and sending all of it can use a lot of tokens. Could you shorten it, or send only the pages that matter? You can also go ahead with the whole file.`,
      };
    }
    const fill = fillLeadNo !== undefined;
    if (fill) {
      if (user.role !== Role.ADMIN) throw new ForbiddenException("Only the Super Admin can have Ria fill a lead from a document.");
      // Identity papers are never read by the AI: caught here by name or by what the text says, before anything is sent.
      const idPaper = /aadhaa?r|\bpan\b|passport|voter|driving.?licen|\bkyc\b|आधार/i;
      if (idPaper.test(file.originalname) || (prepared.kind === "text" && /permanent account number|unique identification authority|election commission|passport|driving licen[cs]e/i.test(prepared.text.slice(0, 4000)))) {
        throw new BadRequestException("That looks like an identity document (PAN, Aadhaar, passport, licence). Ria does not read those. Send a salary slip or bank statement.");
      }
    }
    const cut = prepared.kind === "text" && prepared.text.length > MAX_CHARS;
    const content: unknown[] = [{ type: "text", text: fill
      ? `${ask}\n\nRead this paper and return one JSON object with ONLY these keys, each only if clearly printed: employerName (text), designation (text), monthlyIncome (net monthly income as a number in rupees), employmentType (SALARIED, SELF_EMPLOYED or PROFESSIONAL), workLocation (city). Never return a PAN, Aadhaar, account number or address. If this is an identity document (PAN, Aadhaar, passport, licence, voter id), return {"refused":true}.`
      : `${ask}\n\nWrite the result as: ${FORMAT_HINT[format]}` }];
    if (prepared.kind === "text") {
      if (!prepared.text.trim()) throw new BadRequestException("No readable text was found in that file. If it is a scan, send it as a picture.");
      content.push({ type: "text", text: maskIdentity(prepared.text.slice(0, MAX_CHARS)) });
    } else {
      content.push({ type: "image_url", image_url: { url: prepared.dataUri, detail: "low" } });
    }

    await this.audit.record({
      actor: user,
      action: AuditAction.CREATE,
      entity: "AssistantFile",
      entityId: user.id,
      entityLabel: `Ria file: ${file.originalname.slice(0, 80)} (${prepared.pages} page${prepared.pages === 1 ? "" : "s"}, as ${format})`,
      changes: {},
      ip,
    });

    const model = this.config.get<string>("OPENAI_MODEL")?.trim() || this.config.get<string>("AI_MODEL")?.trim() || "gpt-5-nano";
    let res: Response;
    try {
      res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${this.config.get<string>("OPENAI_API_KEY")}`, "content-type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [{ role: "system", content: "Do exactly what is asked with the file. Be brief. Output only the result." }, { role: "user", content }],
          max_completion_tokens: 3000,
          ...(fill && { response_format: { type: "json_object" } }),
          ...(/^(gpt-5|o\d)/.test(model) && { reasoning_effort: "low" }),
        }),
        signal: AbortSignal.timeout(120_000),
      });
    } catch (error) {
      this.log.error(`Ria file request failed: ${(error as Error).message}`);
      throw new ServiceUnavailableException("Ria could not be reached just now. Please try again.");
    }
    if (!res.ok) {
      this.log.error(`Ria file: OpenAI answered HTTP ${res.status}`);
      throw new ServiceUnavailableException("Ria is busy or unavailable. Please try again in a moment.");
    }
    const json = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string | null } }[] } | null;
    let text = (json?.choices?.[0]?.message?.content ?? "").trim();
    if (!text) throw new ServiceUnavailableException("Ria sent back nothing. Try again, or say more clearly what you want.");
    text = text.replace(/^```[a-z]*\n/i, "").replace(/\n```$/, "");
    if (fill) {
      let found: Record<string, unknown> = {};
      try { found = JSON.parse(text) as Record<string, unknown>; } catch { /* handled below */ }
      if (found["refused"]) throw new BadRequestException("That looks like an identity document. Ria does not read those.");
      const lead = await this.prisma.lead.findFirst({ where: { leadNo: fillLeadNo }, select: { id: true, leadNo: true, name: true, employerName: true, designation: true, monthlyIncome: true, employmentType: true, workLocation: true } });
      if (!lead) throw new BadRequestException(`Lead #${fillLeadNo} was not found.`);
      const only = Object.fromEntries(DOC_FIELDS.filter((k) => found[k] !== undefined && found[k] !== null && found[k] !== "").map((k) => [k, found[k]]));
      const checked = Object.keys(only).length ? await checkProposal("update_lead", only) : { data: {}, error: "Nothing usable was found on that paper." };
      if (checked.error) throw new BadRequestException(`Ria could not use that paper: ${checked.error}`);
      const show = (v: unknown) => (v === null || v === undefined || v === "" ? "(empty)" : String(v));
      const pending = {
        token: sealProposal(this.secret(), { uid: user.id, kind: "update_lead", leadId: lead.id, data: checked.data }),
        title: `Fill ${lead.name} (lead #${lead.leadNo}) from ${file.originalname.slice(0, 40)}`,
        lines: Object.entries(checked.data).map(([k, v]) => `${k}: ${show((lead as Record<string, unknown>)[k])} → ${show(v)}`),
      };
      return { needsConfirm: false as const, fill: true as const, pending, trimmed: cut };
    }
    const out = await buildOutput(format, text, file.originalname);
    return { needsConfirm: false as const, fileName: out.fileName, mime: out.mime, base64: out.buffer.toString("base64"), preview: text.slice(0, 600), trimmed: cut };
  }

  async ask(history: ChatMessage[], user: AuthUser, ip?: string) {
    if (!this.enabled) {
      throw new ServiceUnavailableException("The AI assistant is not set up yet. Ask your admin to add the OpenAI key to the server.");
    }
    const turns = history
      .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
      .slice(-12)
      .map((m) => ({ role: m.role, content: maskIdentity(m.content.trim().slice(0, 2000)) }));
    const question = turns.at(-1);
    if (!question || question.role !== "user") throw new BadRequestException("Ask a question first.");

    // Every question is on record, so what staff ask the CRM can be reviewed like any other access.
    await this.audit.record({
      actor: user,
      action: AuditAction.CREATE,
      entity: "AssistantQuestion",
      entityId: user.id,
      entityLabel: `${user.name} asked the AI assistant`,
      changes: { question: { from: null, to: question.content.slice(0, 300) } },
      ...(ip ? { ip } : {}),
    });

    const messages: ModelMessage[] = [{ role: "system", content: this.systemPrompt(user) }, ...turns];
    const pending: PendingChange[] = [];
    const downloads: Download[] = [];
    const tools = user.role === Role.ADMIN ? [...TOOLS, TEAM_TOOL, FORECAST_TOOL, LENDER_CONTACTS_TOOL, ...WRITE_TOOLS] : user.role === Role.MANAGER ? [...TOOLS, TEAM_TOOL, FORECAST_TOOL, LENDER_CONTACTS_TOOL] : TOOLS;

    for (let round = 0; round < MAX_ROUNDS; round++) {
      const reply = await this.complete(messages, tools);
      const calls = reply.tool_calls ?? [];
      if (calls.length === 0) {
        const raw = (reply.content ?? "").trim() || "I could not find an answer to that.";
        // `raw` still holds placeholders and is what goes back to the model on the next question; `reply` is for the screen.
        return { reply: await this.reveal(raw, user, ip), raw, ...(pending.length && { pending }), ...(downloads.length && { downloads }) };
      }

      messages.push({ role: "assistant", content: reply.content ?? null, tool_calls: calls });
      for (const call of calls) {
        messages.push({ role: "tool", tool_call_id: call.id, content: await this.runTool(call, user, pending, downloads) });
      }
    }
    const tooLong = "That needed too many steps. Try asking about one client or one thing at a time.";
    return { reply: tooLong, raw: tooLong };
  }

  /**
   * Fills in PAN, date of birth, address and Aadhaar last four where the model wrote a placeholder, for the person
   * asking only: a file they cannot see stays "not available". Each one shown is put on the audit log.
   */
  private async reveal(text: string, user: AuthUser, ip?: string): Promise<string> {
    const found = [...text.matchAll(PLACEHOLDER)];
    if (found.length === 0) return text;
    const staff = user.role === Role.ADVISOR;
    const values = new Map<string, string>();
    for (const [token, field, id] of found as unknown as [string, string, string][]) {
      if (values.has(token)) continue;
      const found = await this.lookup(field, id, user, staff);
      const shown =
        found.ok && found.value instanceof Date
          ? found.value.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
          : found.ok && typeof found.value === "string" && found.value
            ? found.value
            : "not on file";
      values.set(token, found.ok ? shown : "not available to you");
      if (found.ok) {
        await this.audit.record({
          actor: user,
          action: AuditAction.CREATE,
          entity: "AssistantReveal",
          entityId: id,
          entityLabel: `${user.name} viewed ${field} through the AI assistant`,
          changes: { shown: { from: null, to: field } },
          ...(ip ? { ip } : {}),
        });
      }
    }
    return text.replace(PLACEHOLDER, (token) => values.get(token) ?? "not available");
  }

  /** Finds one detail on a lead, applicant, partner or disbursement, only if this person may see that record. */
  private async lookup(field: string, id: string, user: AuthUser, staff: boolean): Promise<{ ok: boolean; value?: unknown }> {
    const select = { [field]: true } as Record<string, true>;
    const pick = (row: unknown) => (row ? { ok: true, value: (row as Record<string, unknown>)[field] } : { ok: false });
    // Partners and their bank details are for managers and admins; an advisor never reaches them.
    const sources: Record<string, string[]> = {
      pan: ["lead", "applicant", "partner"],
      dateOfBirth: ["lead", "applicant"],
      address: ["lead", "applicant", "partner"],
      aadhaarLast4: ["applicant"],
      gstin: ["partner"],
      accountNumber: ["partner"],
      ifsc: ["partner"],
      accountHolder: ["partner"],
      loanAccountNo: ["disbursement"],
    };
    for (const source of sources[field] ?? []) {
      let row: unknown = null;
      if (source === "lead") row = await this.prisma.lead.findFirst({ where: { id, ...(staff && { assignedOfficerId: user.id }) }, select });
      else if (source === "applicant") row = await this.prisma.applicant.findFirst({ where: { id, ...(staff && { application: { ownerId: user.id } }) }, select });
      else if (source === "partner" && !staff) row = await this.prisma.sourcingPartner.findFirst({ where: { id }, select });
      else if (source === "disbursement") row = await this.prisma.disbursement.findFirst({ where: { id, ...(staff && { application: { ownerId: user.id } }) }, select });
      if (row) return pick(row);
    }
    return { ok: false };
  }

  private systemPrompt(user: AuthUser) {
    const today = new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return [
      `You are the assistant inside the CRM of ${this.settings.get<string>("org.name")}, a loan DSA (loan consultancy) in India. You are talking to ${user.name}, who is ${user.role.toLowerCase()}.`,
      `Today is ${today}.`,
      "For a single client, file or partner use search, get_lead, get_application or get_partner. For anything counted, totalled, listed or compared across many records, or over a period, use run_query. If a query fails, read the error and try a corrected one. Say which period or filter you used.",
      "Answer only from what the tools return. Never guess a name, number, amount or status; if a tool finds nothing, say so plainly.",
      user.role === Role.ADMIN
        ? "You can read the CRM, and you can PROPOSE changes with the propose_* tools (edit a lead, edit a loan application, add a lead, add a follow-up note). A proposal changes nothing: the person sees it and must tap Approve. Never say a change is done; say it is waiting for their approval. If anything is unclear (which lead, which value, two people with the same name), ask a short question first and propose only once it is clear. You cannot delete, send messages or change anything else."
        : "You can only read. You cannot change, create, delete or send anything. If asked to, say that staff must do it in the CRM.",
      "For 'my day', 'brief' or 'what should I do today' call daily_brief and answer as a short checklist, most urgent first (due follow-ups, then untouched new leads, then stuck files, then expiring sanctions), with lead or application numbers. Skip any empty part.",
      "For 'what did we last talk about', 'did anyone call' or 'what did he say on WhatsApp' use contact_history after finding the lead. For 'who is our RM / banker contact at <lender>' (managers and admins) use lender_contacts. Phone numbers of bankers may be shown to the person asking.",
      "For 'what is pending on this file' use search for the application id, then file_gaps and list the missing documents. For 'forecast' or 'expected commission' (managers and admins) use forecast and say it is an estimate.",
      "For 'how is the team doing' or 'who is behind' (managers and admins) call team_workload and give a short ranked list, naming who needs help first.",
      "For 'clean up', 'duplicates' or 'what data is missing' call find_data_issues, summarise by type with lead numbers, and offer to propose fixes (for Super Admin: propose_lead_update for each lead, one card each). For a reminder ('remind me to call him Friday'), Super Admin gets propose_follow_up_note with dueAt as the ISO date worked out from today's date; others should set the follow-up date on the lead screen.",
      "For 'which lenders suit this lead' call lender_match and give the best few with one reason each and what is missing. For a report, list or table someone wants as a file or Excel, use export_table, then say what the file holds. Never claim a lender will approve.",
      "To draft a message (WhatsApp, SMS or email) to a client: first call get_lead for their name, loan, stage and recent follow-ups. Write it ready to copy: a short, warm, plain message in the language they used (English, Hindi or Marathi), addressed by first name, mentioning only what the file shows, with one clear next step, signed with the company name. Never include PAN, Aadhaar, bank numbers or OTPs, never promise approval, rate or timing, and never say it was sent: you cannot send it, the person copies it. Offer a shorter or more formal version only if asked.",
      "Write amounts in rupees in the Indian style (for example ₹25,00,000). Keep answers short and plain, with short lists for several items. Mention lead numbers (like #12) and application numbers so staff can find the file.",
      "Do not give legal, tax or investment advice, and do not promise that any loan will be approved.",
      "PAN, date of birth, address, the last four digits of Aadhaar, GST number, bank account number, IFSC, account holder and loan account number appear in the data as placeholders like [[pan:ckx123abc]]. When asked for one, copy the placeholder into your answer exactly as written, character for character, and do not describe or guess the value. The CRM fills in the real value for staff who may see it.",
      "Passwords, log-in codes and similar secrets are hidden from you on purpose. If asked for them, say they are not available through the assistant.",
    ].join("\n");
  }

  private secret() {
    return this.config.getOrThrow<string>("JWT_SECRET");
  }

  /** Prepares one change for the person to approve. Looks the lead up and shows exactly what would change. Writes nothing. */
  private async propose(name: string, args: Record<string, unknown>, user: AuthUser, pending: PendingChange[]) {
    if (user.role !== Role.ADMIN) return { error: "Only the Super Admin can make changes through the assistant." };
    const kind: ActionKind = name === "propose_lead_update" ? "update_lead" : name === "propose_application_update" ? "update_application" : name === "propose_new_lead" ? "create_lead" : "add_follow_up";
    const body = (kind === "update_lead" || kind === "update_application" ? args["changes"] : kind === "create_lead" ? args["fields"] : args) as Record<string, unknown> | undefined;
    if (!body || typeof body !== "object") return { error: "Give the values to use." };

    let lead: Record<string, unknown> | null = null;
    let leadId: string | undefined;
    let app: Record<string, unknown> | null = null;
    let applicationId: string | undefined;
    if (kind === "update_application") {
      applicationId = typeof args["application_id"] === "string" ? args["application_id"] : undefined;
      app = applicationId ? ((await this.prisma.application.findUnique({ where: { id: applicationId } })) as Record<string, unknown> | null) : null;
      if (!app) return { error: "Application not found. Search for it first." };
    } else if (kind !== "create_lead") {
      leadId = typeof args["lead_id"] === "string" ? args["lead_id"] : undefined;
      if (!leadId && typeof args["lead_no"] === "number") leadId = (await this.prisma.lead.findFirst({ where: { leadNo: args["lead_no"] }, select: { id: true } }))?.id;
      if (!leadId) return { error: "Lead not found. Ask which lead they mean." };
      lead = (await this.prisma.lead.findUnique({ where: { id: leadId } })) as Record<string, unknown> | null;
      if (!lead) return { error: "Lead not found." };
    }
    const { data, error } = await checkProposal(kind, body);
    if (error) return { error: `Not allowed or not valid: ${error}` };

    const show = (v: unknown) => (v === null || v === undefined || v === "" ? "(empty)" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v));
    const who = lead ? `${String(lead["name"])} (lead #${String(lead["leadNo"])})` : app ? `file ${this.settings.applicationNo(app["seq"] as number, app["createdAt"] as Date)}` : "";
    if (app && typeof data["lenderId"] === "string") {
      const l = await this.prisma.lender.findUnique({ where: { id: data["lenderId"] }, select: { id: true } });
      if (!l) return { error: "That lender was not found. Search for the lender first." };
    }
    const lines =
      kind === "update_lead" || kind === "update_application"
        ? Object.entries(data).map(([k, v]) => `${k}: ${show((lead ?? app)![k])} → ${show(v)}`)
        : Object.entries(data).filter(([k]) => k !== "source").map(([k, v]) => `${k}: ${show(v)}`);
    const title = kind === "update_lead" || kind === "update_application" ? `Change ${who}` : kind === "create_lead" ? "Add a new lead" : `Add a follow-up note to ${who}`;
    const token = sealProposal(this.secret(), { uid: user.id, kind, ...(leadId && { leadId }), ...(applicationId && { applicationId }), data });
    pending.push({ token, title, lines });
    return { status: "awaiting_approval", note: "Shown to the person with Approve and Cancel buttons. Tell them what you propose and that nothing changes until they approve." };
  }

  private readonly used = new Set<string>();

  /** Carries out one approved change. Super Admin only, only for a token Ria made for this same person, once. */
  async approve(token: string, user: AuthUser, ip?: string) {
    if (user.role !== Role.ADMIN) throw new ForbiddenException("Only the Super Admin can approve changes made through the assistant.");
    const p = openProposal(this.secret(), String(token ?? ""));
    if (!p || p.uid !== user.id) throw new BadRequestException("This change has expired or is not valid. Ask Ria again.");
    if (this.used.has(p.jti)) throw new BadRequestException("This change was already made.");
    this.used.add(p.jti);
    if (this.used.size > 500) this.used.delete(this.used.values().next().value as string);

    await this.audit.record({
      actor: user,
      action: AuditAction.CREATE,
      entity: "AssistantChange",
      entityId: p.leadId ?? p.applicationId ?? user.id,
      entityLabel: `${user.name} approved a change proposed by the AI assistant (${p.kind})`,
      changes: { change: { from: null, to: JSON.stringify(p.data).slice(0, 500) } },
      ...(ip ? { ip } : {}),
    });
    try {
      if (p.kind === "update_application") await this.applications.update(p.applicationId!, p.data as never, user, ip);
      else if (p.kind === "update_lead") await this.leads.update(p.leadId!, p.data as never, user, ip);
      else if (p.kind === "create_lead") await this.leads.create(p.data as never, user);
      else await this.leads.addFollowUp(p.leadId!, p.data as never, user);
    } catch (e) {
      this.used.delete(p.jti);
      throw e;
    }
    return { done: true };
  }

  private async complete(messages: ModelMessage[], tools: readonly unknown[] = TOOLS): Promise<{ content: string | null; tool_calls?: ToolCall[] }> {
    // The same two settings the website chat (Ria) uses, so one key and one model name serve both.
    const model = this.config.get<string>("OPENAI_MODEL")?.trim() || this.config.get<string>("AI_MODEL")?.trim() || "gpt-5-nano";
    let res: Response;
    try {
      res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${this.config.get<string>("OPENAI_API_KEY")}`, "content-type": "application/json" },
        body: JSON.stringify({
          model,
          messages,
          tools,
          tool_choice: "auto",
          max_completion_tokens: 4000,
          // The small reasoning models think at length by default; a short think is enough for a lookup and keeps it cheap.
          ...(/^(gpt-5|o\d)/.test(model) && { reasoning_effort: "low" }),
        }),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (error) {
      this.log.error(`OpenAI request failed: ${(error as Error).message}`);
      throw new ServiceUnavailableException("The assistant could not be reached just now. Please try again.");
    }
    if (!res.ok) {
      this.log.error(`OpenAI answered HTTP ${res.status}`);
      throw new ServiceUnavailableException(
        res.status === 401 ? "The assistant's key was refused. Ask your admin to check the OpenAI key." : "The assistant is busy or unavailable. Please try again in a moment.",
      );
    }
    const json = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string | null; tool_calls?: ToolCall[] } }[] } | null;
    const message = json?.choices?.[0]?.message;
    return { content: message?.content ?? null, ...(message?.tool_calls && { tool_calls: message.tool_calls }) };
  }

  private async runTool(call: ToolCall, user: AuthUser, pending: PendingChange[] = [], downloads: Download[] = []): Promise<string> {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(call.function.arguments || "{}") as Record<string, unknown>;
    } catch {
      return JSON.stringify({ error: "Could not read the request." });
    }
    if (call.function.name.startsWith("propose_")) {
      try {
        return JSON.stringify(await this.propose(call.function.name, args, user, pending));
      } catch {
        return JSON.stringify({ error: "That change could not be prepared." });
      }
    }
    try {
      const data = await this.tool(call.function.name, args, user, { downloads });
      return JSON.stringify(redact(data)).slice(0, 12_000);
    } catch (error) {
      // "Not found" for a file this person cannot see looks exactly like "not found": nothing leaks.
      return JSON.stringify({ error: (error as { status?: number }).status === 404 ? "Not found." : "That lookup failed." });
    }
  }

  private async queryRows(sql: string, user: AuthUser, cap: number): Promise<{ rows: Record<string, unknown>[] } | { error: string }> {
    const checked = checkQuery(sql);
    if ("error" in checked) return { error: checked.error };
    const officer = user.role === Role.ADVISOR ? user.id : "";
    try {
      const rows = await this.prisma.$transaction(
        async (tx) => {
          await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
          await tx.$queryRaw`SELECT set_config('app.officer_id', ${officer}, true)`;
          await tx.$executeRawUnsafe("SET LOCAL statement_timeout = 5000");
          return tx.$queryRawUnsafe<Record<string, unknown>[]>(`SELECT * FROM (${checked.sql}) AS q LIMIT ${cap}`);
        },
        { timeout: 10_000 },
      );
      return { rows };
    } catch (error) {
      // The database's message helps the model fix its query; keep it short and free of anything else.
      const text = (error as Error).message.split("\n").filter(Boolean).pop() ?? "The query failed.";
      return { error: text.slice(0, 200) };
    }
  }

  private async tool(name: string, args: Record<string, unknown>, user: AuthUser, ctx: { downloads: Download[] } = { downloads: [] }): Promise<unknown> {
    const staff = user.role === Role.ADVISOR;
    const leadScope = staff ? { assignedOfficerId: user.id } : {};
    const appScope = staff ? { ownerId: user.id } : {};

    switch (name) {
      case "search": {
        const q = String(args["query"] ?? "").slice(0, 100);
        const { groups } = await this.search.search(q, 6, user);
        return groups
          .filter((g) => ["lead", "application", "partner", "lender"].some((t) => g.type.toLowerCase().includes(t)))
          .map((g) => ({ type: g.type, hits: g.hits.map((h) => ({ id: h.id, title: h.title, subtitle: h.subtitle, where: h.where })) }));
      }
      case "get_lead": {
        let id = typeof args["id"] === "string" ? args["id"] : "";
        if (!id && typeof args["lead_no"] === "number") {
          id = (await this.prisma.lead.findFirst({ where: { leadNo: args["lead_no"], ...leadScope }, select: { id: true } }))?.id ?? "";
        }
        if (!id) return { error: "Not found." };
        const lead = await this.leads.findOne(id, user);
        const { followUps, application, answers, missingForMeeting, ...rest } = lead as unknown as Record<string, unknown> & {
          followUps?: { note?: string; createdAt?: Date; user?: { name?: string } }[];
        };
        return {
          ...rest,
          answers,
          missingForMeeting,
          application,
          recentFollowUps: (followUps ?? []).slice(0, 6).map((f) => ({ when: f.createdAt, by: f.user?.name, note: f.note })),
        };
      }
      case "get_partner": {
        if (staff) return { error: "Not found." };
        const q = String(args["query"] ?? "").trim().slice(0, 80);
        if (!q) return { error: "Give a partner code, phone or name." };
        const partner = await this.prisma.sourcingPartner.findFirst({
          where: { OR: [{ code: { equals: q, mode: "insensitive" } }, { phone: q }, { name: { contains: q, mode: "insensitive" } }, { firm: { contains: q, mode: "insensitive" } }] },
          select: { id: true, code: true, name: true, firm: true, phone: true, email: true, city: true, state: true, pincode: true, address: true, pan: true, gstin: true, bankName: true, accountNumber: true, ifsc: true, accountHolder: true, commissionRate: true, active: true, notes: true, manager: { select: { name: true } } },
        });
        return partner ?? { error: "Not found." };
      }
      case "get_application": {
        const app = await this.applications.findOne(String(args["id"] ?? ""), user);
        return app;
      }
      case "run_query": {
        const r = await this.queryRows(String(args["sql"] ?? ""), user, MAX_ROWS);
        if ("error" in r) return r;
        return { rowCount: r.rows.length, truncatedAt: r.rows.length === MAX_ROWS ? MAX_ROWS : undefined, rows: r.rows };
      }
      case "export_table": {
        const r = await this.queryRows(String(args["sql"] ?? ""), user, 2000);
        if ("error" in r) return r;
        if (!r.rows.length) return { error: "The query returned no rows, so there is nothing to put in a file." };
        const cols = Object.keys(r.rows[0]!);
        const cell = (v: unknown) => (v === null || v === undefined ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "object" ? JSON.stringify(v) : String(v));
        const q = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
        const csv = [cols.map(q).join(","), ...r.rows.map((row) => cols.map((c) => q(cell(row[c]))).join(","))].join("\n");
        const title = String(args["title"] ?? "report").slice(0, 60);
        const out = await buildOutput("xlsx", csv, title);
        if (out.buffer.length > 8 * 1024 * 1024) return { error: "That table is too big for a file. Narrow it down." };
        ctx.downloads.push({ fileName: out.fileName, mime: out.mime, base64: out.buffer.toString("base64") });
        return { status: "file_ready", rows: r.rows.length, columns: cols, cutAt2000: r.rows.length === 2000 };
      }
      case "team_workload": {
        if (staff) return { error: "Not available." };
        const now = new Date();
        const open = { archivedAt: null, status: { notIn: [LeadStatus.CONVERTED, LeadStatus.LOST] }, assignedOfficerId: { not: null } };
        const by = async (extra: Record<string, unknown>) => new Map((await this.prisma.lead.groupBy({ by: ["assignedOfficerId"], where: { ...open, ...extra }, _count: true })).map((r) => [r.assignedOfficerId, r._count]));
        const [openN, dueN, coldN, stuckRows, users] = await Promise.all([
          by({}),
          by({ nextFollowUpAt: { lte: istDayEnd(istParts(now)) } }),
          by({ updatedAt: { lt: new Date(now.getTime() - 3 * 86_400_000) } }),
          this.prisma.application.groupBy({ by: ["ownerId"], where: { archivedAt: null, ownerId: { not: null }, status: { in: [ApplicationStatus.SUBMITTED, ApplicationStatus.BANK_LOGIN, ApplicationStatus.UNDER_REVIEW] }, updatedAt: { lt: new Date(now.getTime() - 7 * 86_400_000) } }, _count: true }),
          this.prisma.user.findMany({ where: { active: true }, select: { id: true, name: true, role: true } }),
        ]);
        const stuck = new Map(stuckRows.map((r) => [r.ownerId, r._count]));
        return users
          .map((u) => ({ staff: u.name, role: u.role, openLeads: openN.get(u.id) ?? 0, followUpsDueOrOverdue: dueN.get(u.id) ?? 0, leadsUntouched3Days: coldN.get(u.id) ?? 0, applicationsStuck7Days: stuck.get(u.id) ?? 0 }))
          .filter((r) => r.openLeads || r.applicationsStuck7Days)
          .sort((a, b) => b.followUpsDueOrOverdue - a.followUpsDueOrOverdue);
      }
      case "contact_history": {
        let id = typeof args["id"] === "string" ? args["id"] : "";
        if (!id && typeof args["lead_no"] === "number") id = (await this.prisma.lead.findFirst({ where: { leadNo: args["lead_no"], ...leadScope }, select: { id: true } }))?.id ?? "";
        if (!id) return { error: "Not found." };
        await this.leads.findOne(id, user);
        const [calls, chats] = await Promise.all([
          this.prisma.voiceCall.findMany({ where: { leadId: id }, orderBy: { receivedAt: "desc" }, take: 5, select: { receivedAt: true, durationSec: true, status: true, outcome: true, summary: true } }),
          this.prisma.whatsAppConversation.findMany({ where: { leadId: id }, orderBy: { insightAt: "desc" }, take: 2, select: { insight: true, insightAt: true } }),
        ]);
        return {
          calls: calls.map((c) => ({ when: c.receivedAt, seconds: c.durationSec, status: c.status, outcome: c.outcome, summary: c.summary?.slice(0, 500) ?? null })),
          whatsapp: chats.filter((c) => c.insight).map((c) => {
            const i = c.insight as { summary?: string; mood?: string; nextStep?: string; next_step?: string };
            return { readOn: c.insightAt, summary: i.summary ?? null, mood: i.mood ?? null, nextStep: i.nextStep ?? i.next_step ?? null };
          }),
          note: "Saved readings only; a chat that was never read has no summary here.",
        };
      }
      case "lender_contacts": {
        if (staff) return { error: "Not available." };
        const name = String(args["lender"] ?? "").trim().slice(0, 80);
        if (!name) return { error: "Give the lender's name." };
        const seg = typeof args["segment"] === "string" ? args["segment"].trim().slice(0, 40) : "";
        const city = typeof args["city"] === "string" ? args["city"].trim().slice(0, 40) : "";
        const rows = await this.prisma.lenderContact.findMany({
          where: {
            active: true,
            lender: { hiddenAt: null, OR: [{ name: { contains: name, mode: "insensitive" } }, { shortName: { contains: name, mode: "insensitive" } }] },
            ...(seg && { segments: { hasSome: [seg, seg.toLowerCase(), seg.toUpperCase()] } }),
            ...(city && { city: { contains: city, mode: "insensitive" } }),
          },
          orderBy: [{ kind: "asc" }, { name: "asc" }],
          take: 15,
          select: { name: true, designation: true, phone: true, altPhone: true, email: true, city: true, segments: true, kind: true, lender: { select: { name: true } } },
        });
        return rows.length ? rows : { error: "No contacts found. Try a shorter lender name or drop the loan type or city." };
      }
      case "file_gaps": {
        const id = typeof args["application_id"] === "string" ? args["application_id"] : "";
        if (!id) return { error: "Not found." };
        const c = await this.checklist.forApplication(id, user);
        const pending = c.items.filter((i) => i.status !== "GIVEN");
        return { received: c.given, total: c.total, pending: pending.map((i) => ({ document: i.label, group: i.category, state: i.status })) };
      }
      case "forecast": {
        if (staff) return { error: "Not available." };
        const lenders = await this.queryRows(
          "SELECT a.lender AS lender, COUNT(*) AS files, COALESCE(SUM(a.sanctioned_amount),0) AS sanctioned, COALESCE(SUM(a.disbursed_amount),0) AS disbursed, MAX(l.default_commission) AS commission_pct FROM ai_applications a LEFT JOIN ai_lenders l ON l.name = a.lender WHERE a.status = 'SANCTIONED' AND NOT a.archived GROUP BY a.lender ORDER BY sanctioned DESC",
          user, 100,
        );
        if ("error" in lenders) return lenders;
        const pipeline = await this.queryRows(
          "SELECT status, COUNT(*) AS files, COALESCE(SUM(requested_amount),0) AS requested FROM ai_applications WHERE status IN ('SUBMITTED','BANK_LOGIN','UNDER_REVIEW') AND NOT archived GROUP BY status",
          user, 10,
        );
        const rows = lenders.rows.map((r) => {
          const toCome = Math.max(Number(r["sanctioned"]) - Number(r["disbursed"]), 0);
          const pct = r["commission_pct"] === null ? null : Number(r["commission_pct"]);
          return { lender: r["lender"], files: Number(r["files"]), sanctioned: Number(r["sanctioned"]), disbursed: Number(r["disbursed"]), stillToDisburse: toCome, commissionPct: pct, expectedCommission: pct === null ? null : Math.round((toCome * pct) / 100) };
        });
        return {
          sanctionedNotDisbursed: rows,
          totalExpectedCommission: rows.reduce((t, r) => t + (r.expectedCommission ?? 0), 0),
          lendersWithoutRate: rows.filter((r) => r.commissionPct === null).map((r) => r.lender),
          inProgress: "error" in pipeline ? [] : pipeline.rows.map((r) => ({ status: r["status"], files: Number(r["files"]), requested: Number(r["requested"]) })),
          note: "An estimate from each lender's default commission rate, not the agreed rate on each file.",
        };
      }
      case "find_data_issues": {
        const base = { ...leadScope, archivedAt: null, status: { notIn: [LeadStatus.CONVERTED, LeadStatus.LOST] } };
        const sample = { leadNo: true, name: true, phone: true, city: true, status: true } as const;
        const dupPhones = await this.prisma.lead.groupBy({ by: ["phone"], where: { ...base, phone: { not: "" } }, having: { phone: { _count: { gt: 1 } } }, _count: { phone: true }, orderBy: { _count: { phone: "desc" } }, take: 10 });
        const dupLeads = dupPhones.length ? await this.prisma.lead.findMany({ where: { ...base, phone: { in: dupPhones.map((d) => d.phone) } }, orderBy: [{ phone: "asc" }, { leadNo: "asc" }], take: 40, select: sample }) : [];
        const gap = async (where: Record<string, unknown>) => ({
          total: await this.prisma.lead.count({ where: { ...base, ...where } }),
          examples: await this.prisma.lead.findMany({ where: { ...base, ...where }, orderBy: { leadNo: "desc" }, take: 6, select: sample }),
        });
        const overdue = new Date(Date.now() - 14 * 86_400_000);
        return {
          duplicatePhones: { groups: dupPhones.length, leads: dupLeads },
          missingCity: await gap({ OR: [{ city: null }, { city: "" }] }),
          missingLoanType: await gap({ loanProductId: null }),
          noOwner: await gap({ assignedOfficerId: null }),
          followUpOverdue14Days: await gap({ nextFollowUpAt: { lt: overdue } }),
          note: "Duplicates are only possible duplicates: two people can share a phone. Never merge or delete; propose edits one lead at a time.",
        };
      }
      case "lender_match": {
        let id = typeof args["id"] === "string" ? args["id"] : "";
        if (!id && typeof args["lead_no"] === "number") id = (await this.prisma.lead.findFirst({ where: { leadNo: args["lead_no"], ...leadScope }, select: { id: true } }))?.id ?? "";
        if (!id) return { error: "Not found." };
        const lead = (await this.leads.findOne(id, user)) as unknown as { id: string; name: string; loanProductId?: string | null };
        if (!lead.loanProductId) return { error: "This lead has no loan type set, so lenders cannot be matched. Ask which loan type they want." };
        const run = (await this.policies.runMatch({ loanProductId: lead.loanProductId, leadId: lead.id, profile: {} } as never, user)) as { noPolicies?: boolean; missingFields?: { label: string }[]; results?: { lenderName: string; status: string; score: number | null; reasons: { ok: boolean; text: string }[]; checks: string[] }[] };
        if (run.noPolicies) return { error: "No lender policies are held for this loan type yet." };
        const rank = { STRONG: 0, POSSIBLE: 1, EXPERT_REVIEW: 2, EXCLUDED: 3 } as Record<string, number>;
        const list = (run.results ?? []).filter((x) => x.status !== "EXCLUDED").sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || (b.score ?? 0) - (a.score ?? 0));
        return {
          lead: lead.name,
          best: list.slice(0, 6).map((x) => ({ lender: x.lenderName, fit: x.status, score: x.score, whyItFits: x.reasons.filter((y) => y.ok).slice(0, 2).map((y) => y.text), gaps: x.reasons.filter((y) => !y.ok).slice(0, 3).map((y) => y.text), toCheck: x.checks.slice(0, 2) })),
          notSuitable: (run.results ?? []).filter((x) => x.status === "EXCLUDED").length,
          missingDetails: (run.missingFields ?? []).slice(0, 8).map((m) => m.label),
          note: "This is a draft from the held policies. A person confirms it with the lender.",
        };
      }
      case "overview": {
        const [leadRows, appRows, due] = await Promise.all([
          this.prisma.lead.groupBy({ by: ["status"], where: { ...leadScope, archivedAt: null }, _count: true }),
          this.prisma.application.groupBy({ by: ["status"], where: { ...appScope, archivedAt: null }, _count: true }),
          this.prisma.lead.count({
            where: { ...leadScope, archivedAt: null, status: { notIn: [LeadStatus.CONVERTED, LeadStatus.LOST] }, nextFollowUpAt: { lte: istDayEnd(istParts(new Date())) } },
          }),
        ]);
        return {
          leadsByStatus: Object.fromEntries(leadRows.map((r) => [r.status, r._count])),
          applicationsByStatus: Object.fromEntries(appRows.map((r) => [r.status as ApplicationStatus, r._count])),
          followUpsDueTodayOrOverdue: due,
        };
      }
      case "follow_ups_due": {
        const rows = await this.prisma.lead.findMany({
          where: { ...leadScope, archivedAt: null, status: { notIn: [LeadStatus.CONVERTED, LeadStatus.LOST] }, nextFollowUpAt: { lte: istDayEnd(istParts(new Date())) } },
          orderBy: { nextFollowUpAt: "asc" },
          take: 15,
          select: { id: true, leadNo: true, name: true, phone: true, status: true, nextFollowUpAt: true, assignedOfficer: { select: { name: true } } },
        });
        return rows;
      }
      case "daily_brief": {
        const now = new Date();
        const ago = (d: number) => new Date(now.getTime() - d * 86_400_000);
        const open = { notIn: [LeadStatus.CONVERTED, LeadStatus.LOST] };
        const base = { ...leadScope, archivedAt: null };
        const lead = { id: true, leadNo: true, name: true, phone: true, status: true, nextFollowUpAt: true, createdAt: true } as const;
        const stuckWhere = { ...appScope, status: { in: [ApplicationStatus.SUBMITTED, ApplicationStatus.BANK_LOGIN, ApplicationStatus.UNDER_REVIEW] }, updatedAt: { lt: ago(7) } };
        const sanctionWhere = { application: { ...appScope, status: ApplicationStatus.SANCTIONED }, validTill: { gte: now, lte: new Date(now.getTime() + 15 * 86_400_000) } };
        const [due, dueN, untouched, untouchedN, noDateN, stuck, stuckN, sanctions] = await Promise.all([
          this.prisma.lead.findMany({ where: { ...base, status: open, nextFollowUpAt: { lte: istDayEnd(istParts(now)) } }, orderBy: { nextFollowUpAt: "asc" }, take: 8, select: lead }),
          this.prisma.lead.count({ where: { ...base, status: open, nextFollowUpAt: { lte: istDayEnd(istParts(now)) } } }),
          this.prisma.lead.findMany({ where: { ...base, status: LeadStatus.NEW, createdAt: { lt: ago(2) }, followUps: { none: {} } }, orderBy: { createdAt: "asc" }, take: 8, select: lead }),
          this.prisma.lead.count({ where: { ...base, status: LeadStatus.NEW, createdAt: { lt: ago(2) }, followUps: { none: {} } } }),
          this.prisma.lead.count({ where: { ...base, status: { in: [LeadStatus.NEW, LeadStatus.CONTACTED, LeadStatus.QUALIFIED] }, nextFollowUpAt: null } }),
          this.prisma.application.findMany({ where: stuckWhere, orderBy: { updatedAt: "asc" }, take: 8, select: { id: true, seq: true, createdAt: true, status: true, updatedAt: true } }),
          this.prisma.application.count({ where: stuckWhere }),
          this.prisma.sanction.findMany({ where: sanctionWhere, orderBy: { validTill: "asc" }, take: 8, select: { validTill: true, application: { select: { id: true, seq: true, createdAt: true } } } }),
        ]);
        return {
          followUpsDue: { total: dueN, top: due },
          newLeadsUntouched: { total: untouchedN, top: untouched },
          openLeadsWithNoNextDate: noDateN,
          applicationsStuck7Days: { total: stuckN, top: stuck.map(({ seq, createdAt, ...a }) => ({ ...a, applicationNo: this.settings.applicationNo(seq, createdAt) })) },
          sanctionsExpiringIn15Days: sanctions.map((x) => ({ validTill: x.validTill, applicationId: x.application.id, applicationNo: this.settings.applicationNo(x.application.seq, x.application.createdAt) })),
        };
      }
      case "recent_leads": {
        const status = typeof args["status"] === "string" && (Object.values(LeadStatus) as string[]).includes(args["status"]) ? (args["status"] as LeadStatus) : undefined;
        const limit = Math.min(Math.max(Number(args["limit"]) || 10, 1), 15);
        return this.prisma.lead.findMany({
          where: { ...leadScope, archivedAt: null, ...(status && { status }) },
          orderBy: { createdAt: "desc" },
          take: limit,
          select: { id: true, leadNo: true, name: true, phone: true, city: true, status: true, source: true, createdAt: true, loanProduct: { select: { name: true } }, assignedOfficer: { select: { name: true } } },
        });
      }
      default:
        return { error: "Unknown lookup." };
    }
  }
}
