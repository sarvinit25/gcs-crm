import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2, Send, X } from "lucide-react";
import clsx from "clsx";
import { api } from "../lib/api";
import { GiaOrb, type GiaMood } from "./gia-orb";
import { fitted, panelStyle, saveSpot, savedSpot, spotAt } from "../lib/float-spot";

// `content` is what is shown. `raw` is what goes back to the assistant as history: it still holds placeholders where
// a PAN or date of birth was shown, so those numbers are never sent to the AI service.
type Message = { role: "user" | "assistant"; content: string; raw?: string };

const SUGGESTIONS = [
  "Which follow-ups are due today?",
  "Show the newest leads",
  "How is my pipeline?",
  "Tell me about lead #1",
];

/** A read-only chat for staff: ask about a client or the pipeline, answered from the CRM's own data. */
export function AskAi() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  // a short bright flare when an answer arrives
  const [flare, setFlare] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  // The button can be dragged anywhere, so it never has to cover something that is needed. Its place is remembered.
  const [spot, setSpot] = useState(savedSpot);
  const [screen, setScreen] = useState({ w: window.innerWidth, h: window.innerHeight });
  const drag = useRef<{ x: number; y: number; dx: number; dy: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const at = fitted(spot, screen.w, screen.h);

  useEffect(() => {
    const resize = () => setScreen({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  const grab = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    // the round part is at the left of the button, also while its label is showing
    drag.current = { x: e.clientX, y: e.clientY, dx: e.clientX - box.left, dy: e.clientY - box.top, moved: false };
    dragged.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    // a small shake of the hand is still a click
    if (!d || (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6)) return;
    d.moved = true;
    dragged.current = true;
    setSpot(spotAt(e.clientX - Math.min(d.dx, 30), e.clientY - d.dy, window.innerWidth, window.innerHeight));
  };
  const drop = () => {
    if (drag.current?.moved) saveSpot(spot);
    drag.current = null;
  };

  const status = useQuery({
    queryKey: ["assistant-status"],
    queryFn: () => api<{ enabled: boolean }>("/assistant/status"),
    staleTime: 5 * 60_000,
    enabled: open,
  });

  const ask = useMutation({
    mutationFn: (history: Message[]) =>
      api<{ reply: string; raw?: string }>("/assistant/ask", {
        method: "POST",
        body: JSON.stringify({ messages: history.map((m) => ({ role: m.role, content: m.raw ?? m.content })) }),
      }),
    onSuccess: ({ reply, raw }) => {
      setMessages((m) => [...m, { role: "assistant", content: reply, raw: raw ?? reply }]);
      setFlare(true);
    },
    onError: (e) => setError((e as Error).message),
  });

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, ask.isPending, open]);

  useEffect(() => {
    if (!flare) return;
    const t = window.setTimeout(() => setFlare(false), 2500);
    return () => window.clearTimeout(t);
  }, [flare]);

  // The ring around the G shows what the assistant is doing: swirling fast while it looks things up, calm when idle.
  const mood: GiaMood = error ? "concerned" : ask.isPending ? "thinking" : flare ? "joy" : "idle";

  const send = (text: string) => {
    const content = text.trim();
    if (!content || ask.isPending) return;
    const next = [...messages, { role: "user" as const, content }];
    setMessages(next);
    setDraft("");
    setError("");
    ask.mutate(next);
  };

  return (
    <>
      <button
        onClick={() => {
          if (dragged.current) dragged.current = false;
          else setOpen((o) => !o);
        }}
        onPointerDown={grab}
        onPointerMove={move}
        onPointerUp={drop}
        onPointerCancel={drop}
        style={{ [at.side]: at.x, bottom: at.bottom }}
        title="Drag to move"
        onDragStart={(e) => e.preventDefault()}
        aria-label={open ? "Close the assistant" : "Ask the assistant"}
        className="group no-print fixed z-40 flex h-[60px] cursor-grab touch-none select-none items-center rounded-full bg-navy p-1 text-white shadow-lg ring-1 ring-gold/50 transition-[padding,transform] duration-300 active:cursor-grabbing hover:pr-5 focus-visible:pr-5 active:scale-95"
      >
        {open ? (
          <span className="grid h-[52px] w-[52px] place-items-center">
            <X className="h-5 w-5" />
          </span>
        ) : (
          <GiaOrb mood={mood} tone="dark" className="h-[52px] w-[52px]" />
        )}
        <span className="max-w-0 overflow-hidden text-left whitespace-nowrap opacity-0 transition-all duration-300 group-hover:ml-2.5 group-hover:max-w-[8rem] group-hover:opacity-100 group-focus-visible:ml-2.5 group-focus-visible:max-w-[8rem] group-focus-visible:opacity-100">
          <span className="block text-sm leading-tight font-bold">{open ? "Close" : "Ask Ria"}</span>
          <span className="block text-[10px] text-white/70">{open ? "the assistant" : "AI assistant"}</span>
        </span>
      </button>

      {open && (
        <div style={panelStyle(at, screen.w, screen.h)} className="no-print card pop-enter fixed z-40 flex h-[32rem] w-[24rem] max-w-[calc(100vw-2rem)] flex-col overflow-hidden shadow-xl">
          <div className="flex items-center gap-3 bg-navy px-4 py-3 text-white">
            <GiaOrb mood={mood} tone="dark" className="h-[52px] w-[52px]" />
            <div className="min-w-0">
              <p className="text-[14px] leading-tight font-bold">Ria</p>
              <p className="mt-0.5 text-[11px] text-white/70">Ask about a client or your pipeline. It only reads.</p>
            </div>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-[13px]">
            {status.data && !status.data.enabled && (
              <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-800">
                The assistant is not switched on yet. Ask your admin to add the OpenAI key on the server.
              </p>
            )}
            {messages.length === 0 && (
              <div className="space-y-1.5">
                <p className="text-muted">Try asking:</p>
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => send(s)} className="block w-full rounded-md border border-line px-3 py-2 text-left text-navy transition hover:bg-bg-light">
                    {s}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={clsx("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                <p
                  className={clsx(
                    "max-w-[85%] rounded-lg px-3 py-2 break-words whitespace-pre-wrap",
                    m.role === "user" ? "bg-navy text-white" : "bg-bg-light text-navy",
                  )}
                >
                  {m.content}
                </p>
              </div>
            ))}
            {ask.isPending && (
              <p className="flex items-center gap-2 text-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Looking it up…
              </p>
            )}
            {error && <p className="rounded-md bg-red-50 px-3 py-2 text-red-700">{error}</p>}
            <div ref={end} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(draft);
            }}
            className="flex items-center gap-2 border-t border-line p-3"
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask a question…"
              maxLength={1000}
              className="field flex-1 py-2 text-[13px]"
              aria-label="Your question"
            />
            <button className="btn-primary px-3 py-2" disabled={!draft.trim() || ask.isPending} aria-label="Send">
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
