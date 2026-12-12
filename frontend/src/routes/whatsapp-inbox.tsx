import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, ArrowLeft, Bot, Check, CheckCheck, Clock, FileText, Hand, Loader2, MessageSquarePlus, Search, Send, Trash2 } from "lucide-react";
import clsx from "clsx";
import { api, qs } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDateTime } from "../lib/format";
import { formatTimeIST } from "../lib/date";
import {
  SENDER_LABEL,
  formatPhone,
  noteIsStale,
  windowLeft,
  type Conversation,
  type ConversationList,
  type WhatsAppMessage,
} from "../lib/whatsapp";
import { PageHeader } from "../components/app-shell";
import { TableSkeleton } from "../components/skeleton";
import { ChatInsightCard, MOOD } from "../components/chat-insight-card";

type Thread = { conversation: Conversation; messages: WhatsAppMessage[] };

const timeOf = (iso: string) => {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? formatTimeIST(d) : formatDateTime(iso).split(",")[0];
};

/** Values the server fills in itself; the person only supplies the rest. */
const SERVER_FILLED = ["company", "name"];

function Tick({ status }: { status: WhatsAppMessage["status"] }) {
  if (status === "READ") return <CheckCheck className="h-3.5 w-3.5 text-sky-500" aria-label="Read" />;
  if (status === "DELIVERED") return <CheckCheck className="h-3.5 w-3.5 text-muted" aria-label="Delivered" />;
  if (status === "SENT") return <Check className="h-3.5 w-3.5 text-muted" aria-label="Sent" />;
  if (status === "FAILED") return <span className="text-[10px] font-bold text-red-600">Failed</span>;
  return null;
}

// A link to a picture is signed for a short time and a new one is made on every refresh: keep the first, so the picture does not reload.
const seenUrls = new Map<string, { url: string; at: number }>();
function stableUrl(id: string, url: string) {
  const known = seenUrls.get(id);
  if (known && Date.now() - known.at < 10 * 60_000) return known.url;
  seenUrls.set(id, { url, at: Date.now() });
  return url;
}

function Media({ m }: { m: WhatsAppMessage }) {
  const [broken, setBroken] = useState(false);
  if (!m.mediaUrl) return null;
  const url = stableUrl(m.id, m.mediaUrl);
  const isImage = (m.mediaMime ?? "").startsWith("image/") && !broken;
  if (isImage) {
    return (
      <a href={url} target="_blank" rel="noreferrer" className="mb-1 block">
        <img src={url} alt={m.mediaName ?? "Photo sent on WhatsApp"} loading="lazy" onError={() => setBroken(true)} className="max-h-72 w-full rounded-lg object-contain" />
      </a>
    );
  }
  return (
    <a href={url} target="_blank" rel="noreferrer" className="mb-1 flex items-center gap-2 rounded-lg bg-bg-light px-2.5 py-2 text-[12px] font-semibold text-navy underline-offset-2 hover:underline">
      <FileText className="h-4 w-4 shrink-0" />
      <span className="truncate">{m.mediaName ?? "Open the file"}</span>
    </a>
  );
}

function Bubble({ m }: { m: WhatsAppMessage }) {
  const mine = m.direction === "OUT";
  const automatic = m.sender === "BOT" || m.sender === "SYSTEM";
  const hasMedia = Boolean(m.mediaUrl);
  const text = m.body ?? (m.type === "text" ? "" : hasMedia ? "" : `Sent a ${m.type}. Open WhatsApp on the phone to view it.`);
  return (
    <div className={clsx("flex", mine ? "justify-end" : "justify-start")}>
      <div
        className={clsx(
          "max-w-[82%] rounded-2xl px-3.5 py-2 text-[13px] leading-relaxed",
          !mine && "border border-line bg-white text-ink",
          mine && !automatic && "bg-navy text-white",
          mine && automatic && "border border-gold/30 bg-gold-pale/50 text-ink",
        )}
      >
        {mine && (
          <p className={clsx("mb-0.5 flex items-center gap-1 text-[10px] font-bold tracking-wide uppercase", automatic ? "text-gold-dark" : "text-white/60")}>
            {automatic && <Bot className="h-3 w-3" />} {SENDER_LABEL[m.sender]}
            {m.type === "template" && " · template"}
          </p>
        )}
        <Media m={m} />
        {(text || !hasMedia) && (
          <p className={clsx("whitespace-pre-wrap", !m.body && "italic opacity-80")}>
            {!m.body && !mine && m.type !== "text" && !hasMedia && <FileText className="mr-1 inline h-3.5 w-3.5" />}
            {text}
          </p>
        )}
        <p className={clsx("mt-1 flex items-center justify-end gap-1 text-[10px]", mine && !automatic ? "text-white/55" : "text-muted")}>
          {timeOf(m.createdAt)} {mine && <Tick status={m.status} />}
        </p>
        {m.error && <p className="mt-0.5 text-[11px] text-red-500">{m.error}</p>}
      </div>
    </div>
  );
}

export function WhatsAppInboxPage() {
  const queryClient = useQueryClient();
  // A lead's "WhatsApp chat" button opens the inbox already searching for that customer.
  const [search, setSearch] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get("search") ?? "";
    } catch {
      return "";
    }
  });
  const [needsOnly, setNeedsOnly] = useState(false);
  const [archived, setArchived] = useState(false);
  // "Select" mode: tick several chats, then archive or delete them together.
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const { user } = useAuth();
  const canDelete = user?.role === "ADMIN" || user?.role === "MANAGER";
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [showNote, setShowNote] = useState(true);
  const bottom = useRef<HTMLDivElement>(null);

  const list = useQuery({
    queryKey: ["wa-conversations", { search, needsOnly, archived }],
    queryFn: () => api<ConversationList>(`/whatsapp/conversations${qs({ search, needsHuman: needsOnly ? "true" : undefined, archived: archived ? "true" : undefined })}`),
    refetchInterval: 10_000,
  });

  const thread = useQuery({
    queryKey: ["wa-thread", selected],
    queryFn: () => api<Thread>(`/whatsapp/conversations/${selected}`),
    enabled: Boolean(selected),
    refetchInterval: 8_000,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["wa-thread", selected] });
    void queryClient.invalidateQueries({ queryKey: ["wa-conversations"] });
    void queryClient.invalidateQueries({ queryKey: ["wa-unread"] });
  };

  const send = useMutation({
    mutationFn: (body: { text: string }) =>
      api(`/whatsapp/conversations/${selected}/messages`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      setDraft("");
      refresh();
    },
  });

  const bulk = useMutation({
    mutationFn: (v: { ids: string[]; action: "archive" | "unarchive" | "delete" }) => api<{ done: number }>("/whatsapp/conversations/bulk", { method: "POST", body: JSON.stringify(v) }),
    onSuccess: (_r, v) => {
      if (selected && v.ids.includes(selected)) setSelected(null);
      setPicked(new Set());
      setPicking(false);
      void queryClient.invalidateQueries({ queryKey: ["wa-conversations"] });
      void queryClient.invalidateQueries({ queryKey: ["wa-unread"] });
    },
  });
  const shown = list.data?.items ?? [];
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const runBulk = (action: "archive" | "unarchive" | "delete") => {
    const ids = [...picked];
    if (!ids.length) return;
    if (action === "delete" && !window.confirm(`Delete ${ids.length} chat${ids.length === 1 ? "" : "s"} and all their messages for good? This cannot be undone. If you only want them out of the way, use Archive.`)) return;
    bulk.mutate({ ids, action });
  };
  const flag = useMutation({
    mutationFn: (needsHuman: boolean) => api(`/whatsapp/conversations/${selected}`, { method: "PATCH", body: JSON.stringify({ needsHuman }) }),
    onSuccess: refresh,
  });

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [thread.data?.messages.length, selected]);

  // Opening a thread marks it read, so the badge in the menu should follow.
  useEffect(() => {
    if (thread.data) void queryClient.invalidateQueries({ queryKey: ["wa-unread"] });
  }, [thread.dataUpdatedAt, queryClient, thread.data]);

  const c = thread.data?.conversation;
  const left = useMemo(() => (c ? windowLeft(c.lastInboundAt) : null), [c]);

  return (
    <>
      <PageHeader
        title="WhatsApp Inbox"
        subtitle={list.data ? `${list.data.total} conversation${list.data.total === 1 ? "" : "s"}${list.data.needsHuman ? ` · ${list.data.needsHuman} need${list.data.needsHuman === 1 ? "s" : ""} you` : ""}` : "Every customer conversation in one place"}
      />

      <div className="px-4 py-4 lg:px-6">
        <div className="card grid h-[calc(100vh-12rem)] min-h-[28rem] overflow-hidden lg:grid-cols-[22rem_1fr]">
          {/* Conversations */}
          <div className={clsx("flex min-h-0 flex-col border-r border-line", selected && "hidden lg:flex")}>
            <div className="space-y-2 border-b border-line p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted/60" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or number" className="field pl-9" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 text-[12px] font-semibold text-muted">
                  <input type="checkbox" checked={needsOnly} onChange={(e) => setNeedsOnly(e.target.checked)} />
                  Needs me (human takeover)
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => { setArchived((v) => !v); setPicked(new Set()); }}
                    aria-pressed={archived}
                    className={clsx("rounded-full border px-2.5 py-1 text-[11px] font-semibold", archived ? "border-navy bg-navy text-white" : "border-line text-navy hover:border-navy/40")}
                  >
                    Archived{list.data?.archivedCount ? ` (${list.data.archivedCount})` : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setPicking((v) => !v); setPicked(new Set()); }}
                    aria-pressed={picking}
                    className={clsx("rounded-full border px-2.5 py-1 text-[11px] font-semibold", picking ? "border-navy bg-navy text-white" : "border-line text-navy hover:border-navy/40")}
                  >
                    {picking ? "Cancel" : "Select"}
                  </button>
                </div>
              </div>
              {picking && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-bg-light px-2.5 py-2 text-[12px]">
                  <label className="flex cursor-pointer items-center gap-1.5 font-semibold text-navy">
                    <input type="checkbox" checked={shown.length > 0 && picked.size === shown.length} onChange={(e) => setPicked(e.target.checked ? new Set(shown.map((c) => c.id)) : new Set())} />
                    All ({shown.length})
                  </label>
                  <span className="text-muted">{picked.size} chosen</span>
                  <span className="flex-1" />
                  <button type="button" disabled={!picked.size || bulk.isPending} onClick={() => runBulk(archived ? "unarchive" : "archive")} className="btn-ghost !px-2 !py-1 text-[12px]">
                    {archived ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />} {archived ? "Move back" : "Archive"}
                  </button>
                  {canDelete && (
                    <button type="button" disabled={!picked.size || bulk.isPending} onClick={() => runBulk("delete")} className="btn-ghost !border-red-200 !px-2 !py-1 text-[12px] !text-red-700 hover:!bg-red-50">
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  )}
                </div>
              )}
              {bulk.isError && <p className="text-[12px] text-red-600">{(bulk.error as Error).message}</p>}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {list.isPending ? (
                <TableSkeleton />
              ) : list.isError ? (
                <p className="p-4 text-sm text-red-600">{(list.error as Error).message}</p>
              ) : !list.data.items.length ? (
                <p className="p-6 text-center text-[13px] text-muted">
                  {archived ? "No archived chats." : search || needsOnly ? "No conversation matches." : "No conversations yet. They appear here when a customer writes in."}
                </p>
              ) : (
                list.data.items.map((conv) => (
                  <button
                    key={conv.id}
                    onClick={() => (picking ? toggle(conv.id) : setSelected(conv.id))}
                    className={clsx("flex w-full items-start gap-3 border-b border-line/70 px-3 py-3 text-left transition hover:bg-bg-light", selected === conv.id && !picking && "bg-gold-pale/30", picking && picked.has(conv.id) && "bg-gold-pale/40")}
                  >
                    {picking && <input type="checkbox" readOnly checked={picked.has(conv.id)} aria-label={`Choose ${conv.name ?? conv.phone}`} className="mt-2.5 shrink-0" />}
                    <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-navy/10 text-[12px] font-bold text-navy">
                      {(conv.name ?? "#").slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-semibold text-navy">{conv.name ?? formatPhone(conv.phone)}</span>
                        <span className="shrink-0 text-[11px] text-muted">{timeOf(conv.lastMessageAt)}</span>
                      </span>
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-[12px] text-muted">{conv.lastPreview ?? "—"}</span>
                        <span className="flex shrink-0 items-center gap-1">
                          {conv.needsHuman && <Hand className="h-3.5 w-3.5 text-amber-600" aria-label="Needs a person" />}
                          {conv.unreadCount > 0 && (
                            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-emerald-500 px-1 text-[10px] font-bold text-white">{conv.unreadCount}</span>
                          )}
                        </span>
                      </span>
                      {conv.insight && (conv.insight.points.length > 0 || conv.insight.mood === "upset") && (
                        <span className="mt-1 flex flex-wrap items-center gap-1">
                          {conv.insight.mood === "upset" && <span className={clsx("rounded-full px-1.5 py-px text-[10px] font-bold", MOOD.upset.tone)}>{MOOD.upset.label}</span>}
                          {conv.insight.points.length > 0 && (
                            <span title={conv.insight.points.map((p) => p.text).join("\n")} className="rounded-full bg-amber-100 px-1.5 py-px text-[10px] font-bold text-amber-800">
                              {conv.insight.points.length} to note
                            </span>
                          )}
                        </span>
                      )}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Thread */}
          <div className={clsx("flex min-h-0 flex-col bg-bg-light/50", !selected && "hidden lg:flex")}>
            {!selected || !c ? (
              <div className="grid flex-1 place-items-center p-6 text-center">
                {selected && thread.isPending ? (
                  <Loader2 className="h-5 w-5 animate-spin text-muted" />
                ) : (
                  <div>
                    <MessageSquarePlus className="mx-auto h-8 w-8 text-emerald-600/70" />
                    <p className="mt-2 text-[13px] text-muted">Select a conversation to view messages</p>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3 border-b border-line bg-white px-4 py-3">
                  <button onClick={() => setSelected(null)} className="rounded p-1 text-muted hover:bg-bg-light lg:hidden" aria-label="Back to conversations">
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-navy">{c.name ?? formatPhone(c.phone)}</p>
                    <p className="text-[12px] text-muted">
                      {formatPhone(c.phone)}
                      {c.lead && (
                        <>
                          {" · "}
                          <Link to="/leads/$leadId" params={{ leadId: c.lead.id }} className="font-semibold text-navy hover:text-gold-dark">
                            Lead #{c.lead.leadNo}
                          </Link>
                        </>
                      )}
                      {c.application && (
                        <>
                          {" · "}
                          <Link to="/applications/$applicationId" params={{ applicationId: c.application.id }} className="font-semibold text-navy hover:text-gold-dark">
                            {c.application.applicationNo}
                          </Link>
                        </>
                      )}
                    </p>
                  </div>
                  <span className={clsx("inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-bold", left ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600")}>
                    <Clock className="h-3 w-3" /> {left ?? "24h window closed"}
                  </span>
                  <button
                    onClick={() => bulk.mutate({ ids: [c.id], action: c.archivedAt ? "unarchive" : "archive" })}
                    disabled={bulk.isPending}
                    title={c.archivedAt ? "Bring this chat back to the inbox" : "Put this chat away. It comes back by itself if the customer writes again"}
                    className="btn-ghost"
                  >
                    {c.archivedAt ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />} {c.archivedAt ? "Move back" : "Archive"}
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      className="btn-ghost !border-red-200 !px-2 !py-1 text-[12px] !text-red-700 hover:!bg-red-50"
                      disabled={bulk.isPending}
                      onClick={() => {
                        if (window.confirm("Delete this chat and all its messages for good? This cannot be undone. If you only want it out of the way, use Archive.")) bulk.mutate({ ids: [c.id], action: "delete" });
                      }}
                    >
                      <Trash2 className="h-4 w-4" /> Delete
                    </button>
                  )}
                  <button
                    onClick={() => flag.mutate(!c.needsHuman)}
                    title={c.needsHuman ? "A person is handling this chat and Ria stays quiet. Click to hand it back to Ria" : "Take over this chat: Ria stays quiet until you hand it back. Sending a reply does this automatically"}
                    className={clsx("btn-ghost", c.needsHuman && "!border-amber-300 !bg-amber-50 !text-amber-800")}
                  >
                    <Hand className="h-4 w-4" /> {c.needsHuman ? "You have it · hand back to Ria" : "Take over"}
                  </button>
                </div>

                {(c.lead || c.application) && (
                  <div className="border-b border-line bg-white px-4 py-2">
                    {showNote && (
                      <div className="max-h-[28vh] overflow-y-auto">
                        <ChatInsightCard key={c.id} conversationId={c.id} insight={c.insight} at={c.insightAt} stale={noteIsStale(c)} onDone={refresh} />
                      </div>
                    )}
                    <button type="button" onClick={() => setShowNote(!showNote)} className="mt-1 text-[11px] font-semibold text-muted hover:text-navy">
                      {showNote ? "Hide summary" : `Show chat summary${c.insight?.points.length ? ` (${c.insight.points.length} to note)` : ""}`}
                    </button>
                  </div>
                )}

                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-4">
                  {(thread.data?.messages ?? []).map((m) => (
                    <Bubble key={m.id} m={m} />
                  ))}
                  <div ref={bottom} />
                </div>

                <div className="border-t border-line bg-white p-3">
                  {send.isError && <p className="mb-2 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{(send.error as Error).message}</p>}
                  {left ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (draft.trim()) send.mutate({ text: draft });
                      }}
                      className="flex items-end gap-2"
                    >
                      <textarea
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            if (draft.trim() && !send.isPending) send.mutate({ text: draft });
                          }
                        }}
                        rows={1}
                        maxLength={4000}
                        placeholder="Type a reply…"
                        className="field max-h-32 min-h-[2.5rem] flex-1 resize-none py-2"
                      />
                      <button type="submit" disabled={!draft.trim() || send.isPending} className="btn-primary !px-3 !py-2.5" aria-label="Send">
                        {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      </button>
                    </form>
                  ) : (
                    <p className="text-[12px] text-muted">
                      The customer last wrote more than 24 hours ago, so WhatsApp does not let you send a message now. You can call them, or reply when they write again.
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

    </>
  );
}
