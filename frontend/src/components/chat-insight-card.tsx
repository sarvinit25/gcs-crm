import { useMutation } from "@tanstack/react-query";
import { Loader2, RefreshCw, Sparkles } from "lucide-react";
import clsx from "clsx";
import { api } from "../lib/api";
import { formatDateTime } from "../lib/format";
import type { ChatInsight } from "../lib/whatsapp";

export const MOOD: Record<ChatInsight["mood"], { label: string; tone: string }> = {
  interested: { label: "Interested", tone: "bg-emerald-50 text-emerald-700" },
  hesitant: { label: "Hesitant", tone: "bg-amber-50 text-amber-800" },
  upset: { label: "Upset", tone: "bg-red-50 text-red-700" },
  unclear: { label: "Mood unclear", tone: "bg-slate-100 text-slate-600" },
};
const KIND: Record<ChatInsight["points"][number]["kind"], string> = { question: "Question", concern: "Concern", request: "Request", other: "Note" };

/** What the customer wants, how they seem, and what they raised outside the form's questions. */
export function ChatInsightCard({ conversationId, insight, at, stale, onDone }: { conversationId: string; insight: ChatInsight | null; at: string | null; stale: boolean; onDone: () => void }) {
  const read = useMutation({ mutationFn: () => api(`/whatsapp/conversations/${conversationId}/insight`, { method: "POST" }), onSuccess: onDone });
  return (
    <div className="space-y-2 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1 text-[11px] font-bold tracking-wide text-muted uppercase">
          <Sparkles className="h-3.5 w-3.5 text-gold-dark" /> Chat summary
        </span>
        {insight && <span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-bold", MOOD[insight.mood].tone)}>{MOOD[insight.mood].label}</span>}
        {insight?.moodWhy && <span className="text-[12px] text-muted">{insight.moodWhy}</span>}
        <button type="button" onClick={() => read.mutate()} disabled={read.isPending} className="ml-auto flex items-center gap-1 text-[12px] font-semibold text-navy hover:text-gold-dark">
          {read.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          {insight ? "Update" : "Summarise now"}
        </button>
      </div>
      {read.isError && <p className="text-[12px] text-red-700">{(read.error as Error).message}</p>}
      {!insight ? (
        <p className="text-[12px] text-muted">Written by itself a few minutes after the customer stops typing.</p>
      ) : (
        <>
          <p className="text-ink">{insight.summary}</p>
          {insight.points.length > 0 && (
            <div className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
              <p className="text-[12px] font-bold">Said outside the questions</p>
              <ul className="mt-1 space-y-1.5">
                {insight.points.map((p, i) => (
                  <li key={i} className="text-[12px] break-words">
                    <span className="mr-1.5 rounded bg-amber-200/70 px-1.5 py-px text-[10px] font-bold uppercase">{KIND[p.kind]}</span>
                    <strong>{p.text}</strong>
                    <span className="block text-amber-800/80">“{p.quote}”</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {insight.nextStep && (
            <p>
              <strong className="text-navy">Next:</strong> {insight.nextStep}
            </p>
          )}
          <p className="text-[11px] text-muted">
            Written by AI{at ? ` on ${formatDateTime(at)}` : ""}. Check the chat before relying on it.{stale ? " The customer has written since." : ""}
          </p>
        </>
      )}
    </div>
  );
}
