import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { formatDateTime } from "../lib/format";

type Rule = { type: "IF_THEN" | "NEVER" | "ALWAYS" | "UPDATE"; when: string; text: string; on: boolean };
type Saved = { rules: Rule[]; sendOutbound: boolean; text: string; updatedBy?: string; updatedAt?: string };

const TYPES: Record<Rule["type"], { label: string; hint: string }> = {
  IF_THEN: { label: "If this, then that", hint: "What the AI should say or do" },
  NEVER: { label: "Never say", hint: "What the AI must never say or do" },
  ALWAYS: { label: "Always say", hint: "What the AI must say on every call" },
  UPDATE: { label: "Update", hint: "News for current calls" },
};

/** The office's rules for the AI telecaller. */
export function CallRulesPanel() {
  const q = useQuery({ queryKey: ["call-rules"], queryFn: () => api<Saved>("/outbound-calls/rules"), refetchOnWindowFocus: false });
  if (q.isPending) return <p className="px-4 py-6 text-sm text-muted lg:px-6">Loading…</p>;
  if (q.isError) return <p className="px-4 py-6 text-sm text-red-700 lg:px-6">{(q.error as Error).message}</p>;
  return <Editor saved={q.data} />;
}

function Editor({ saved }: { saved: Saved }) {
  const queryClient = useQueryClient();
  const [rules, setRules] = useState<Rule[]>(saved.rules);
  const [send, setSend] = useState(saved.sendOutbound);
  const [copied, setCopied] = useState("");
  const save = useMutation({
    mutationFn: () => api<Saved>("/outbound-calls/rules", { method: "PUT", body: JSON.stringify({ rules, sendOutbound: send }) }),
    onSuccess: (data) => {
      queryClient.setQueryData(["call-rules"], data);
      setRules(data.rules);
    },
  });
  const change = (i: number, patch: Partial<Rule>) => setRules((all) => all.map((r, n) => (n === i ? { ...r, ...patch } : r)));
  const incomplete = rules.some((r) => !r.text.trim() || (r.type === "IF_THEN" && !r.when.trim()));
  const dirty = JSON.stringify(rules) !== JSON.stringify(saved.rules) || send !== saved.sendOutbound;
  const last = save.data ?? saved;
  const copy = async () => setCopied(await navigator.clipboard.writeText(last.text).then(() => "Copied. Paste it into the inbound agent in Sarvam.", () => "Could not copy. Select the text below and copy it."));

  return (
    <div className="max-w-3xl space-y-3 px-4 py-4 lg:px-6">
      <section className="card space-y-3 p-5">
        {!rules.length && <p className="text-[13px] text-muted">No rules yet. Add one below.</p>}
        {rules.map((r, i) => (
          <div key={i} className="space-y-2 rounded-lg border border-line p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-[13px] font-semibold text-navy">
                <input type="checkbox" checked={r.on} onChange={(e) => change(i, { on: e.target.checked })} /> {TYPES[r.type].label}
              </label>
              <button type="button" className="text-muted hover:text-red-700" aria-label="Remove rule" onClick={() => window.confirm("Remove this rule?") && setRules((all) => all.filter((_, n) => n !== i))}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            {r.type === "IF_THEN" && <input className="field w-full" maxLength={300} aria-label="If" placeholder="If the customer…" value={r.when} onChange={(e) => change(i, { when: e.target.value })} />}
            <textarea className="field w-full" rows={2} maxLength={300} aria-label={TYPES[r.type].hint} placeholder={TYPES[r.type].hint} value={r.text} onChange={(e) => change(i, { text: e.target.value })} />
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          {(Object.keys(TYPES) as Rule["type"][]).map((t) => (
            <button key={t} type="button" className="btn-ghost" disabled={rules.length >= 30} onClick={() => setRules((all) => [...all, { type: t, when: "", text: "", on: true }])}>
              <Plus className="h-4 w-4" /> {TYPES[t].label}
            </button>
          ))}
        </div>
      </section>

      <section className="card space-y-2 p-5">
        <label className="flex items-start gap-2 text-[13px] font-semibold text-navy">
          <input type="checkbox" className="mt-1" checked={send} onChange={(e) => setSend(e.target.checked)} /> Send these rules with outbound calls
        </label>
        <p className="text-[12px] text-muted">
          Turn this on only after the outbound agent in Sarvam has a variable named <b>call_rules</b> and this line in its script: “Follow these office rules: {"{{call_rules}}"}” (use Sarvam's own way of inserting a variable).
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-primary" disabled={save.isPending || incomplete || !dirty} onClick={() => save.mutate()}>Save rules</button>
          {incomplete && <span className="text-[12px] text-red-700">Fill in every rule, or remove it.</span>}
          {save.isError && <span className="text-[12px] text-red-700">{(save.error as Error).message}</span>}
          {!dirty && last.updatedAt && <span className="text-[12px] text-muted">Saved by {last.updatedBy} on {formatDateTime(last.updatedAt)}</span>}
        </div>
      </section>

      {last.text && (
        <section className="card space-y-2 p-5">
          <h2 className="text-sm font-bold text-navy">For incoming calls</h2>
          <p className="text-[12px] text-muted">Incoming calls do not get these by themselves. After each change, copy the saved text into the inbound agent in Sarvam.</p>
          <button type="button" className="btn-ghost" disabled={dirty} onClick={() => void copy()}>Copy rules</button>
          {copied && <p className="text-[12px] text-muted">{copied}</p>}
          <pre className="rounded-md bg-bg-light p-3 text-[12px] whitespace-pre-wrap text-navy">{last.text}</pre>
        </section>
      )}
    </div>
  );
}
