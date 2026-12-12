import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";

/** The marketing channels leads can be credited to (the active ones in the lead sources list). */
export const useChannels = () =>
  useQuery({ queryKey: ["marketing-channels"], queryFn: () => api<string[]>("/marketing/channels"), staleTime: 10 * 60_000 });

/**
 * A channel box that suggests the configured channels but lets you type a new one —
 * an offline activity that started last week shouldn't need a settings change first.
 */
export function ChannelInput({
  name,
  id,
  defaultValue,
  onCommit,
  required,
  placeholder = "Channel (e.g. Google Search Ads)",
  className = "field",
}: {
  name?: string;
  id: string;
  defaultValue?: string | null;
  onCommit?: (value: string) => void;
  required?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const channels = useChannels();
  return (
    <>
      <input
        name={name}
        list={id}
        defaultValue={defaultValue ?? ""}
        placeholder={placeholder}
        maxLength={60}
        required={required}
        autoComplete="off"
        className={className}
        onBlur={onCommit ? (e) => onCommit(e.target.value.trim()) : undefined}
      />
      <datalist id={id}>
        {(channels.data ?? []).map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
    </>
  );
}

/** One "where did this come from" box: a sourcing partner or a channel, and anything new can be typed. */
export function resolveSource(text: string, partners: { id: string; name: string }[]) {
  const t = text.trim();
  const partner = partners.find((p) => p.name.trim().toLowerCase() === t.toLowerCase());
  return { channel: partner ? partner.name : t || null, sourcingPartnerId: partner ? partner.id : null };
}

export function SourceInput({ id, name, partners, defaultValue, onCommit, required, className = "field" }: { id: string; name?: string; partners: { id: string; name: string }[]; defaultValue?: string | null; onCommit?: (value: string) => void; required?: boolean; className?: string }) {
  const channels = useChannels();
  const options = [...new Set([...partners.map((p) => p.name), ...(channels.data ?? [])])];
  return (
    <>
      <input key={defaultValue ?? ""} name={name} list={id} defaultValue={defaultValue ?? ""} placeholder="Partner, person or channel: pick or type" maxLength={60} required={required} autoComplete="off" className={className} onBlur={onCommit ? (e) => onCommit(e.target.value.trim()) : undefined} />
      <datalist id={id}>{options.map((o) => <option key={o} value={o} />)}</datalist>
    </>
  );
}
