import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2 } from "lucide-react";
import clsx from "clsx";
import { api } from "../lib/api";

type Question = { key: string; label: string; kind: string; section: string | null; options: string[] | null; help: string | null };
type Group = { loan: string; slug: string; remaining: number; questions: Question[] };
type Open = { loan: string | null; remaining: number; questions: Question[]; groups?: Group[] };

/** One open question, answered with a tap (choices) or a short entry (amounts and text). Saved as soon as it is given. */
function Row({ leadId, q, loan, onSaved }: { leadId: string; q: Question; loan?: string; onSaved: () => void }) {
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const save = useMutation({
    mutationFn: (value: string) => api(`/leads/${leadId}/answers`, { method: "PUT", body: JSON.stringify({ key: q.key, value, ...(loan && { loan }) }) }),
    onSuccess: onSaved,
  });
  const error = save.error as Error | null;
  const numeric = q.kind === "amount" || q.kind === "percent";

  return (
    <li className="rounded-lg border border-line bg-white p-3">
      <p className="text-[13px] font-semibold text-navy">{q.label}</p>
      {q.help && <p className="mt-0.5 text-[11px] text-muted">{q.help}</p>}
      {q.kind === "choice" && q.options && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {q.options.map((o) => (
            <button key={o} type="button" disabled={save.isPending} onClick={() => save.mutate(o)} className="rounded-full border border-line px-2.5 py-1 text-[12px] font-semibold text-navy transition hover:border-navy hover:bg-navy hover:text-white disabled:opacity-50">
              {o}
            </button>
          ))}
        </div>
      )}
      {q.kind === "multi" && q.options && (
        <div className="mt-2">
          <div className="flex flex-wrap gap-1.5">
            {q.options.map((o) => (
              <button key={o} type="button" onClick={() => setPicked(picked.includes(o) ? picked.filter((p) => p !== o) : [...picked, o])} className={clsx("rounded-full border px-2.5 py-1 text-[12px] font-semibold", picked.includes(o) ? "border-navy bg-navy text-white" : "border-line text-navy hover:bg-bg-light")}>
                {o}
              </button>
            ))}
          </div>
          <button type="button" disabled={!picked.length || save.isPending} onClick={() => save.mutate(picked.join(", "))} className="btn-ghost mt-2">
            Save
          </button>
        </div>
      )}
      {q.kind !== "choice" && q.kind !== "multi" && (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) save.mutate(text.trim());
          }}
        >
          <input value={text} onChange={(e) => setText(e.target.value)} inputMode={numeric ? "decimal" : "text"} placeholder={q.kind === "amount" ? "e.g. 25 lakh or 2500000" : q.kind === "percent" ? "e.g. 9.5" : "Type the answer"} className="field flex-1" />
          <button type="submit" disabled={!text.trim() || save.isPending} className="btn-ghost" aria-label="Save answer">
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          </button>
        </form>
      )}
      {error && <p className="mt-1.5 text-[11px] text-red-600">{error.message}</p>}
    </li>
  );
}

/** The questions the customer has not answered yet, so staff can ask them on a call and key the answers in. */
export function LeadQuestions({ leadId, onSaved }: { leadId: string; onSaved: () => void }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["lead-questions", leadId], queryFn: () => api<Open>(`/leads/${leadId}/questions`) });
  if (!query.data) return null;
  const groups = (query.data.groups ?? []).filter((g) => g.questions.length);
  if (!groups.length) {
    return query.data.loan ? null : <p className="mt-3 text-[12px] text-muted">Choose the loan type on this lead to see the questions to ask.</p>;
  }
  const saved = () => {
    void queryClient.invalidateQueries({ queryKey: ["lead-questions", leadId] });
    onSaved();
  };
  return (
    <div className="mt-4 space-y-4 border-t border-line pt-4">
      {groups.map((g) => (
        <div key={g.slug}>
          <h3 className="text-[12px] font-bold text-navy">
            Still to ask ({g.remaining} left) <span className="font-normal text-muted">· {g.loan}</span>
          </h3>
          <p className="mt-0.5 text-[11px] text-muted">Tap an option or type the answer: it is saved on the lead at once. Answers the client already gave for another loan are not asked again.</p>
          <ul className="mt-2.5 space-y-2.5">
            {g.questions.map((q) => (
              <Row key={`${g.slug}-${q.key}`} leadId={leadId} q={q} loan={g.slug} onSaved={saved} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
