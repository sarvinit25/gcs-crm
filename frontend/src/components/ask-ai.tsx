import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Copy, Download, Loader2, Paperclip, Send, X } from "lucide-react";
import clsx from "clsx";
import { api, tokenStore } from "../lib/api";
import { GiaOrb, type GiaMood } from "./gia-orb";
import { fitted, panelStyle, saveSpot, savedSpot, spotAt } from "../lib/float-spot";

// `content` is what is shown. `raw` is what goes back to the assistant as history: it still holds placeholders where
// a PAN or date of birth was shown, so those numbers are never sent to the AI service.
type Pending = { token: string; title: string; lines: string[]; state?: "done" | "cancelled" };
type Message = { role: "user" | "assistant"; content: string; raw?: string; pending?: Pending[]; downloads?: { fileName: string; mime: string; base64: string }[]; download?: { fileName: string; mime: string; base64: string } };
type FileReply = { needsConfirm: true; pages: number; message: string } | { needsConfirm: false; fill: true; pending: Pending; trimmed: boolean } | { needsConfirm: false; fill?: undefined; fileName: string; mime: string; base64: string; preview: string; trimmed: boolean };
const FORMATS = [["txt", "Text"], ["md", "Markdown"], ["docx", "Word"], ["pdf", "PDF"], ["xlsx", "Excel"], ["csv", "CSV"], ["json", "JSON"]] as const;

const saveFile = (d: { fileName: string; mime: string; base64: string }) => {
  const bytes = Uint8Array.from(atob(d.base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: d.mime }));
  const a = document.createElement("a");
  a.href = url; a.download = d.fileName; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};

const SUGGESTIONS = [
  "Give me my brief for today",
  "Draft a WhatsApp follow-up for lead #1",
  "Check my leads for duplicates and missing details",
  "Which lenders suit lead #1?",
  "Excel of disbursals by lender this month",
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
    queryFn: () => api<{ enabled: boolean; canUpload?: boolean; canEdit?: boolean }>("/assistant/status"),
    staleTime: 5 * 60_000,
    enabled: open,
  });

  const ask = useMutation({
    mutationFn: (history: Message[]) =>
      api<{ reply: string; raw?: string; pending?: Pending[]; downloads?: { fileName: string; mime: string; base64: string }[] }>("/assistant/ask", {
        method: "POST",
        body: JSON.stringify({ messages: history.filter((m) => m.raw !== "").map((m) => ({ role: m.role, content: m.raw ?? m.content })) }),
      }),
    onSuccess: ({ reply, raw, pending, downloads }) => {
      setMessages((m) => [...m, { role: "assistant", content: reply, raw: raw ?? reply, ...(pending?.length && { pending }), ...(downloads?.length && { downloads }) }]);
      setFlare(true);
    },
    onError: (e) => setError((e as Error).message),
  });

  const setPending = (token: string, state: "done" | "cancelled") =>
    setMessages((ms) => ms.map((m) => (m.pending ? { ...m, pending: m.pending.map((p) => (p.token === token ? { ...p, state } : p)) } : m)));
  const approve = useMutation({
    mutationFn: (token: string) => api("/assistant/approve", { method: "POST", body: JSON.stringify({ token }) }).then(() => token),
    onSuccess: (token) => { setPending(token, "done"); setError(""); },
    onError: (e) => setError((e as Error).message),
  });

  const approveAll = useMutation({
    mutationFn: async (tokens: string[]) => {
      for (const t of tokens) {
        await api("/assistant/approve", { method: "POST", body: JSON.stringify({ token: t }) });
        setPending(t, "done");
      }
    },
    onSuccess: () => setError(""),
    onError: (e) => setError(`Stopped: ${(e as Error).message}`),
  });

  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [format, setFormat] = useState<string>("txt");
  const [fillNo, setFillNo] = useState("");
  const [large, setLarge] = useState<{ pages: number; message: string; instruction: string } | null>(null);

  const work = useMutation({
    mutationFn: async (v: { instruction: string; confirm: boolean }) => {
      const body = new FormData();
      body.append("file", file!);
      body.append("instruction", v.instruction);
      body.append("format", format);
      if (v.confirm) body.append("confirmLarge", "true");
      if (fillNo.trim()) body.append("fillLeadNo", fillNo.trim());
      const res = await fetch("/crm/api/assistant/file", { method: "POST", headers: { Authorization: `Bearer ${tokenStore.get()}` }, body });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(Array.isArray(json?.message) ? json.message.join(", ") : (json?.message ?? "Ria could not do that"));
      return { reply: json as FileReply, instruction: v.instruction };
    },
    onSuccess: ({ reply, instruction }) => {
      if (reply.needsConfirm) {
        setLarge({ pages: reply.pages, message: reply.message, instruction });
        return;
      }
      setLarge(null); setFile(null); setFillNo("");
      if (fileInput.current) fileInput.current.value = "";
      if (reply.fill) {
        setMessages((m) => [...m, { role: "assistant", content: "Here is what I read from the paper. Nothing is saved until you approve.", raw: "", pending: [reply.pending] }]);
        return;
      }
      setMessages((m) => [...m, { role: "assistant", content: `${reply.preview}${reply.preview.length >= 600 ? "…" : ""}${reply.trimmed ? "\n\n(The file was long, so only the first part was used.)" : ""}`, raw: "", download: { fileName: reply.fileName, mime: reply.mime, base64: reply.base64 } }]);
      setFlare(true);
    },
    onError: (e) => setError((e as Error).message),
  });

  const sendFile = (instruction: string, confirm = false) => {
    const text = instruction.trim();
    if (!file || !text || work.isPending) return;
    if (!confirm) setMessages((m) => [...m, { role: "user", content: `📎 ${file.name} → ${fillNo.trim() ? `lead #${fillNo.trim()}` : format.toUpperCase()}\n${text}`, raw: "" }]);
    setDraft(""); setError(""); setLarge(null);
    work.mutate({ instruction: text, confirm });
  };

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, ask.isPending, work.isPending, large, open]);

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
              <p className="mt-0.5 text-[11px] text-white/70">Ask about a client or your pipeline. Changes always wait for approval.</p>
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
                  {m.role === "assistant" && !m.download && m.content.length > 20 && (
                    <button type="button" onClick={() => void navigator.clipboard?.writeText(m.content)} className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-muted hover:text-navy">
                      <Copy className="h-3 w-3" /> Copy
                    </button>
                  )}
                  {m.downloads?.map((d) => (
                    <button key={d.fileName} type="button" onClick={() => saveFile(d)} className="mt-2 flex items-center gap-1.5 rounded-md bg-navy px-2.5 py-1.5 text-[12px] font-semibold text-white">
                      <Download className="h-3.5 w-3.5" /> Download {d.fileName}
                    </button>
                  ))}
                  {m.download && (
                    <button type="button" onClick={() => saveFile(m.download!)} className="mt-2 flex items-center gap-1.5 rounded-md bg-navy px-2.5 py-1.5 text-[12px] font-semibold text-white">
                      <Download className="h-3.5 w-3.5" /> Download {m.download.fileName}
                    </button>
                  )}
                </p>
              </div>
            ))}
            {ask.isPending && (
              <p className="flex items-center gap-2 text-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Looking it up…
              </p>
            )}
            {(() => {
              const waiting = messages.flatMap((m) => m.pending ?? []).filter((p) => !p.state);
              return waiting.length > 1 ? (
                <button type="button" className="btn-primary w-full px-3 py-2 text-[12px]" disabled={approveAll.isPending || approve.isPending} onClick={() => approveAll.mutate(waiting.map((p) => p.token))}>
                  {approveAll.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : `Approve all ${waiting.length} changes`}
                </button>
              ) : null;
            })()}
            {messages.flatMap((m) => m.pending ?? []).map((p) => (
              <div key={p.token} className="rounded-md border border-gold/60 bg-amber-50 px-3 py-2 text-navy">
                <p className="font-semibold">{p.title}</p>
                <ul className="mt-1 list-disc pl-4 text-[12px]">{p.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
                {p.state === "done" ? (
                  <p className="mt-2 flex items-center gap-1 text-[12px] font-semibold text-emerald-700"><Check className="h-3.5 w-3.5" /> Done</p>
                ) : p.state === "cancelled" ? (
                  <p className="mt-2 text-[12px] text-muted">Cancelled. Nothing was changed.</p>
                ) : (
                  <div className="mt-2 flex gap-2">
                    <button type="button" className="btn-primary px-3 py-1.5 text-[12px]" disabled={approve.isPending} onClick={() => approve.mutate(p.token)}>
                      {approve.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Approve and make the change"}
                    </button>
                    <button type="button" className="rounded-md border border-line px-3 py-1.5 text-[12px] font-semibold" onClick={() => setPending(p.token, "cancelled")}>Cancel</button>
                  </div>
                )}
              </div>
            ))}
            {work.isPending && (
              <p className="flex items-center gap-2 text-muted"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Ria is working on your file…</p>
            )}
            {large && (
              <div className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
                <p className="font-semibold">This file is large ({large.pages} pages)</p>
                <p className="mt-1">{large.message}</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" className="btn-primary px-3 py-1.5 text-[12px]" onClick={() => sendFile(large.instruction, true)}>Send it anyway</button>
                  <button type="button" className="rounded-md border border-amber-300 px-3 py-1.5 text-[12px] font-semibold" onClick={() => { setLarge(null); setFile(null); if (fileInput.current) fileInput.current.value = ""; }}>I will shorten it</button>
                </div>
              </div>
            )}
            {error && <p className="rounded-md bg-red-50 px-3 py-2 text-red-700">{error}</p>}
            <div ref={end} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (file) sendFile(draft);
              else send(draft);
            }}
            className="flex flex-wrap items-center gap-2 border-t border-line p-3"
          >
            {status.data?.canUpload && (
              <>
                <input ref={fileInput} type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0] ?? null; if (f && /\.(mp4|m4v|mov|avi|mkv|webm)$/i.test(f.name)) { setError("Video files (mp4 and other videos) cannot be sent to Ria."); e.target.value = ""; return; } setError(""); setFile(f); }} />
                <button type="button" onClick={() => fileInput.current?.click()} className="rounded-md border border-line p-2 text-navy hover:bg-bg-light" aria-label="Attach a file" title="Attach a file for Ria to work on (any format except mp4)">
                  <Paperclip className="h-4 w-4" />
                </button>
              </>
            )}
            {file && (
              <div className="flex w-full items-center gap-2 text-[12px] text-navy">
                <span className="min-w-0 flex-1 truncate font-semibold">📎 {file.name}</span>
                {status.data?.canEdit && (
                  <label className="flex items-center gap-1 text-muted" title="Optional: read the paper and propose filling this lead's job and income">Fill lead #
                    <input value={fillNo} onChange={(e) => setFillNo(e.target.value.replace(/\D/g, "").slice(0, 8))} className="field w-16 py-1 text-[12px]" inputMode="numeric" />
                  </label>
                )}
                <label className="flex items-center gap-1 text-muted">Give back as
                  <select value={format} onChange={(e) => setFormat(e.target.value)} className="field py-1 text-[12px]">
                    {FORMATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
                <button type="button" onClick={() => { setFile(null); setLarge(null); if (fileInput.current) fileInput.current.value = ""; }} aria-label="Remove the file"><X className="h-3.5 w-3.5" /></button>
              </div>
            )}
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={file ? "What should Ria do with the file?" : "Ask a question…"}
              maxLength={1000}
              className="field flex-1 py-2 text-[13px]"
              aria-label="Your question"
            />
            <button className="btn-primary px-3 py-2" disabled={!draft.trim() || ask.isPending || work.isPending} aria-label="Send">
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
