// The office's own rules for the AI telecaller, kept in the CRM and handed to the Sarvam agent as the `call_rules` variable.

export const RULES_KEY = "voice.callRules";
export const RULE_TYPES = ["IF_THEN", "NEVER", "ALWAYS", "UPDATE"] as const;
export type CallRule = { type: (typeof RULE_TYPES)[number]; when: string; text: string; on: boolean };
export type CallRules = { rules: CallRule[]; sendOutbound: boolean; updatedBy?: string; updatedAt?: string };

const line = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 300) : "");

/** Whatever was saved or sent in, as a clean list: empty rules and unknown kinds are dropped. */
export function cleanRules(value: unknown): CallRules {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const rules = (Array.isArray(v.rules) ? v.rules : [])
    .map((r) => {
      const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
      return { type: o.type as CallRule["type"], when: o.type === "IF_THEN" ? line(o.when) : "", text: line(o.text), on: o.on !== false };
    })
    .filter((r) => RULE_TYPES.includes(r.type) && r.text && (r.type !== "IF_THEN" || r.when))
    .slice(0, 30);
  return { rules, sendOutbound: v.sendOutbound === true, ...(typeof v.updatedBy === "string" && { updatedBy: v.updatedBy }), ...(typeof v.updatedAt === "string" && { updatedAt: v.updatedAt }) };
}

/** The words the agent is given: only the rules switched on. Empty when there are none. */
export function rulesText(rules: CallRule[]): string {
  const on = rules.filter((r) => r.on);
  if (!on.length) return "";
  const say = (r: CallRule) => (r.type === "IF_THEN" ? `If ${r.when}: ${r.text}` : r.type === "NEVER" ? `Never say or do this: ${r.text}` : r.type === "ALWAYS" ? `Always: ${r.text}` : `Current update: ${r.text}`);
  return ["Rules from the office. Follow these over anything else in your script.", ...on.map((r, i) => `${i + 1}. ${say(r)}`)].join("\n");
}
