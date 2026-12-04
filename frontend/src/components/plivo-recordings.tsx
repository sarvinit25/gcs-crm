import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Loader2, Mic } from "lucide-react";
import { api, tokenStore } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { formatPhone } from "../lib/whatsapp";

type Rec = { id: string; at: string | null; seconds: number; direction: "inbound" | "outbound" | null; number: string | null; lead: { id: string; name: string } | null };
type Resp = { partial: boolean; recordings: Rec[] };

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Loads the audio with the staff login (a plain audio tag cannot send it), then plays it. */
function Player({ id }: { id: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [message, setMessage] = useState("");
  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  const load = async () => {
    setState("loading");
    try {
      const token = tokenStore.get();
      const res = await fetch(`/crm/api/telephony/recordings/${encodeURIComponent(id)}/audio`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? "Could not load the recording");
      setSrc(URL.createObjectURL(await res.blob()));
      setState("idle");
    } catch (e) {
      setMessage((e as Error).message);
      setState("error");
    }
  };
  if (src) return <audio controls autoPlay src={src} className="h-8 w-56" />;
  return (
    <span>
      <button className="btn-ghost" onClick={() => void load()} disabled={state === "loading"}>
        {state === "loading" && <Loader2 className="h-4 w-4 animate-spin" />} Play
      </button>
      {state === "error" && <span className="ml-2 text-[12px] text-red-700">{message}</span>}
    </span>
  );
}

/** Copies Plivo's direct link to the recording; if the browser will not copy, the link is shown to copy by hand. */
function CopyLink({ id }: { id: string }) {
  const [note, setNote] = useState("");
  const [url, setUrl] = useState("");
  const copy = async () => {
    setNote("");
    try {
      const { url } = await api<{ url: string }>(`/telephony/recordings/${encodeURIComponent(id)}/link`);
      try {
        await navigator.clipboard.writeText(url);
        setNote("Link copied");
      } catch {
        setUrl(url);
      }
    } catch (e) {
      setNote((e as Error).message);
    }
  };
  return (
    <span className="inline-flex items-center gap-2">
      <button className="btn-ghost" onClick={() => void copy()}>Copy link</button>
      {url && <a href={url} target="_blank" rel="noreferrer" className="text-[12px] text-navy underline">Open link</a>}
      {note && <span className="text-[12px] text-muted">{note}</span>}
    </span>
  );
}

/** Plivo call recordings (last 7 days), playable in place and linked to the lead when the number matches one. */
export function PlivoRecordings() {
  const q = useQuery({ queryKey: ["telephony-recordings"], queryFn: () => api<Resp>("/telephony/recordings?range=7d"), retry: false });
  return (
    <section className="card overflow-x-auto">
      <h2 className="flex items-center gap-2 px-4 pt-4 text-sm font-bold text-navy">
        <Mic className="h-4 w-4" /> Call recordings <span className="font-normal text-muted">(last 7 days)</span>
      </h2>
      {q.isPending ? (
        <p className="p-4 text-sm text-muted">Loading…</p>
      ) : q.isError ? (
        <p className="p-4 text-sm text-red-600">{(q.error as Error).message}</p>
      ) : q.data.recordings.length === 0 ? (
        <p className="p-4 text-sm text-muted">No recordings. Plivo only keeps a recording when recording is switched on for the call (in the Plivo application or the call settings).</p>
      ) : (
        <table className="mt-2 w-full text-left text-[13px]">
          <thead className="border-y border-line bg-bg-light/60 text-[11px] tracking-wide text-muted uppercase">
            <tr>
              <th className="px-4 py-2.5 font-bold">When</th>
              <th className="px-4 py-2.5 font-bold">Number / lead</th>
              <th className="px-4 py-2.5 font-bold">Direction</th>
              <th className="px-4 py-2.5 font-bold">Length</th>
              <th className="px-4 py-2.5 font-bold">Recording</th>
            </tr>
          </thead>
          <tbody>
            {q.data.recordings.map((r) => (
              <tr key={r.id} className="border-b border-line/70 last:border-0">
                <td className="px-4 py-2.5">{formatDateTime(r.at)}</td>
                <td className="px-4 py-2.5">
                  {r.lead ? (
                    <Link to="/leads/$leadId" params={{ leadId: r.lead.id }} className="font-semibold text-navy underline">{r.lead.name}</Link>
                  ) : (
                    r.number ? formatPhone(r.number) : "—"
                  )}
                </td>
                <td className="px-4 py-2.5 capitalize">{r.direction ?? "—"}</td>
                <td className="px-4 py-2.5 tabular-nums">{mmss(r.seconds)}</td>
                <td className="px-4 py-2.5 whitespace-nowrap">
                  <span className="inline-flex items-center gap-2"><Player id={r.id} /><CopyLink id={r.id} /></span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {q.data?.partial && <p className="px-4 pb-3 text-[12px] text-muted">Showing the newest recordings only.</p>}
    </section>
  );
}
