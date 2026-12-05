import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { parseLeadFile } from "../../leads/lead-import";
import { appVariables, contactStatus, MAX_BATCH, screenNumbers, type Candidate } from "./outbound-screen";
import { SarvamCampaign, STREAM_LIMIT } from "./sarvam-campaign";


import { cleanRules, rulesText, RULES_KEY } from "./call-rules";

@Injectable()
export class OutboundService {
  private readonly log = new Logger("Outbound");
  constructor(
    private prisma: PrismaService,
    private campaign: SarvamCampaign,
  ) {}

  configured() {
    return this.campaign.settings() !== null;
  }

  private async lists() {
    const [dnc, recent] = await Promise.all([
      this.prisma.doNotCall.findMany({ select: { phone: true } }),
      // only numbers still waiting to be called block a new list: once a call has been made (answered or not) the number is free again
      this.prisma.outboundContact.findMany({ where: { status: { in: ["QUEUED", "SENT"] } }, select: { phone: true } }),
    ]);
    return { dnc: new Set(dnc.map((d) => d.phone)), recent: new Set(recent.map((r) => r.phone)) };
  }

  /** Reads an uploaded list and says, number by number, whether it may be called. Nothing is saved or sent. */
  async preview(buffer: Buffer, fileName: string) {
    const { rows } = await parseLeadFile(buffer, fileName);
    return this.previewRows(rows.map((r) => ({ name: r.name, phone: r.phone, city: r.city, product: r.product, amount: r.amount })));
  }

  /** The same check for numbers typed straight in, with no file. */
  async previewRows(rows: Candidate[]) {
    if (rows.length > MAX_BATCH) throw new BadRequestException(`A list can hold up to ${MAX_BATCH} numbers at a time`);
    const { dnc, recent } = await this.lists();
    const screened = screenNumbers(rows, dnc, recent);
    const leads = await this.prisma.lead.findMany({ where: { phone: { in: screened.map((s) => s.digits).filter((d): d is string => Boolean(d)) } }, select: { phone: true } });
    const known = new Set(leads.map((l) => l.phone));
    const out = screened.map((s) => ({ ...s, alreadyALead: s.digits ? known.has(s.digits) : false }));
    const count = (v: string) => out.filter((s) => s.verdict === v).length;
    return { rows: out, ready: count("READY"), invalid: count("INVALID"), duplicate: count("DUPLICATE"), doNotCall: count("DO_NOT_CALL"), recent: count("RECENT") };
  }

  /** Saves the batch and streams the callable numbers to the dialler. The screening is done again here: the list is never trusted. */
  async launch(name: string, rows: Candidate[], userId: string, confirmed: boolean) {
    if (!confirmed) throw new BadRequestException("Confirm that these people may be called");
    if (!this.configured()) throw new BadRequestException("The Sarvam campaign is not set up on the server yet");
    if (rows.length > MAX_BATCH) throw new BadRequestException(`A list can hold up to ${MAX_BATCH} numbers at a time`);
    const { dnc, recent } = await this.lists();
    const ready = screenNumbers(rows, dnc, recent).filter((r) => r.verdict === "READY" && r.digits);
    if (!ready.length) throw new BadRequestException("None of these numbers can be called");

    const batch = await this.prisma.outboundBatch.create({ data: { name: name.trim().slice(0, 80) || "Batch", createdById: userId, total: ready.length } });
    const contacts = await Promise.all(
      ready.map((r) => this.prisma.outboundContact.create({ data: { batchId: batch.id, phone: r.digits!, name: r.name?.slice(0, 120) || null, city: r.city?.slice(0, 80) || null, loanInterest: r.product?.slice(0, 80) || null, amount: r.amount ?? null } })),
    );
    const allowed = this.campaign.variables();
    // The office's call rules go with every number, once the agent in Sarvam has been given the `call_rules` variable.
    const office = cleanRules((await this.prisma.setting?.findUnique({ where: { key: RULES_KEY } }))?.value);
    const callRules = office.sendOutbound ? rulesText(office.rules) : "";
    let sent = 0;
    let cohortId: string | null = null;
    let problem: string | null = null;
    for (let i = 0; i < contacts.length; i += STREAM_LIMIT) {
      const chunk = contacts.slice(i, i + STREAM_LIMIT);
      try {
        const r = await this.campaign.stream(`${batch.name} ${i / STREAM_LIMIT + 1}`, chunk.map((c) => ({ user_phone_number: `+91${c.phone}`, user_identifier: c.id, app_variables: { ...appVariables({ name: c.name, city: c.city, product: c.loanInterest, amount: c.amount ? Number(c.amount) : null }, allowed), ...(callRules && { call_rules: callRules }) } })));
        cohortId ??= r.cohortId;
        if (r.withoutDetails) problem = "Sarvam did not accept the names and details for this list, so the numbers were sent without them (Ria will ask each person's name).";
        await this.prisma.outboundContact.updateMany({ where: { id: { in: chunk.map((c) => c.id) } }, data: { status: "SENT" } });
        sent += chunk.length;
      } catch (e) {
        problem = (e as Error).message;
        this.log.warn(`A batch was only partly sent: ${problem}`);
        await this.prisma.outboundContact.updateMany({ where: { id: { in: chunk.map((c) => c.id) } }, data: { status: "REJECTED" } });
      }
    }
    await this.prisma.outboundBatch.update({ where: { id: batch.id }, data: { sent, cohortId, note: problem } });
    return { batchId: batch.id, queued: contacts.length, sent, problem };
  }

  async batches() {
    const rows = await this.prisma.outboundBatch.findMany({ orderBy: { createdAt: "desc" }, take: 30, include: { contacts: { select: { status: true, leadId: true } } } });
    return rows.map((b) => {
      const by = (s: string) => b.contacts.filter((c) => c.status === s).length;
      return { id: b.id, name: b.name, createdAt: b.createdAt, total: b.total, sent: b.sent, note: b.note, waiting: by("SENT"), connected: by("CONNECTED"), noAnswer: by("NO_ANSWER"), busy: by("BUSY"), failed: by("FAILED") + by("REJECTED"), leads: b.contacts.filter((c) => c.leadId).length };
    });
  }

  /** Removes a list and its numbers from the CRM. Leads it made stay. A call already queued with the dialler is not recalled: pause the campaign there. */
  async deleteBatch(id: string) {
    const found = await this.prisma.outboundBatch.findUnique({ where: { id }, select: { id: true } });
    if (!found) throw new BadRequestException("That list is already gone");
    await this.prisma.outboundBatch.delete({ where: { id } });
    return { ok: true };
  }

  async contacts(batchId: string) {
    return this.prisma.outboundContact.findMany({ where: { batchId }, orderBy: { createdAt: "asc" }, take: 2000 });
  }

  /** The dialler reported a call attempt: the contact's status follows, and a lead made from it is linked. Never throws. */
  async recordResult(r: { contactId: string | null; phone: string | null; connectivity: string | null; connected: boolean; callId: string | null; leadId: string | null }) {
    try {
      const contact = r.contactId
        ? await this.prisma.outboundContact.findUnique({ where: { id: r.contactId }, select: { id: true, attempts: true } })
        : r.phone
          ? await this.prisma.outboundContact.findFirst({ where: { phone: r.phone, status: { in: ["SENT", "NO_ANSWER", "BUSY", "FAILED"] } }, orderBy: { createdAt: "desc" }, select: { id: true, attempts: true } })
          : null;
      if (!contact) return;
      await this.prisma.outboundContact.update({ where: { id: contact.id }, data: { status: contactStatus(r.connectivity, r.connected), attempts: contact.attempts + 1, lastAttemptAt: new Date(), ...(r.callId && { callId: r.callId }), ...(r.leadId && { leadId: r.leadId }) } });
    } catch (e) {
      this.log.warn(`Could not note a call result on its contact: ${(e as Error).message.slice(0, 160)}`);
    }
  }

  async doNotCallList() {
    return this.prisma.doNotCall.findMany({ orderBy: { createdAt: "desc" }, take: 500 });
  }

  async addDoNotCall(phone: string, reason: string | null, source: string) {
    const digits = (await import("../voice-payload")).indianMobile(phone);
    if (!digits) throw new BadRequestException("Not a ten-digit mobile number");
    return this.prisma.doNotCall.upsert({ where: { phone: digits }, create: { phone: digits, reason: reason?.slice(0, 200) || null, source }, update: {} });
  }

  async removeDoNotCall(phone: string) {
    await this.prisma.doNotCall.deleteMany({ where: { phone } });
    return { ok: true };
  }
}
