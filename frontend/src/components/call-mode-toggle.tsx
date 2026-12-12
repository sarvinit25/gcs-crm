import clsx from "clsx";
import { ListChecks, PhoneIncoming, PhoneOutgoing } from "lucide-react";

export type CallMode = "inbound" | "outbound" | "rules";

/** Switches the Telecaller page between calls we receive (with their statistics) and the lists of numbers we send out to be called. */
export function CallModeToggle({ mode, onChange }: { mode: CallMode; onChange: (mode: CallMode) => void }) {
  const items: { value: CallMode; label: string; icon: typeof PhoneIncoming }[] = [
    { value: "inbound", label: "Inbound", icon: PhoneIncoming },
    { value: "outbound", label: "Outbound", icon: PhoneOutgoing },
    { value: "rules", label: "Call rules", icon: ListChecks },
  ];
  return (
    <div role="tablist" aria-label="Inbound or outbound calls" className="inline-flex rounded-lg border border-line bg-white p-1">
      {items.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          role="tab"
          aria-selected={mode === value}
          onClick={() => onChange(value)}
          className={clsx("inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-semibold transition", mode === value ? "bg-navy text-white" : "text-muted hover:text-navy")}
        >
          <Icon className="h-4 w-4" /> {label}
        </button>
      ))}
    </div>
  );
}
