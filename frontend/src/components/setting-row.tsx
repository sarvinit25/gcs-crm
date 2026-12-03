import { useState } from "react";
import { Check, Loader2, RotateCcw } from "lucide-react";
import clsx from "clsx";

export type SettingType = "string" | "text" | "number" | "boolean" | "list" | "email" | "phone" | "time";

export type Setting = {
  key: string;
  group: string;
  label: string;
  help?: string;
  type: SettingType;
  default: unknown;
  value: unknown;
  isDefault: boolean;
  min?: number;
  max?: number;
  publicFacing?: boolean;
};

/** One editor per setting type, so the screen is generated from the registry. */
export function SettingRow({
  setting,
  onSave,
  onReset,
  saving,
}: {
  setting: Setting;
  onSave: (value: unknown) => void;
  onReset: () => void;
  saving: boolean;
}) {
  const [draft, setDraft] = useState<unknown>(setting.value);
  const dirty = JSON.stringify(draft) !== JSON.stringify(setting.value);

  return (
    <div id={`setting-${setting.key}`} className="scroll-mt-24 border-b border-line py-5 first:pt-1 last:border-0 last:pb-1">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-navy">
            {setting.label}
            {setting.publicFacing && (
              <span className="ml-2 rounded-full bg-gold-pale px-1.5 py-0.5 text-[10px] font-bold text-gold-dark">
                PUBLIC
              </span>
            )}
            {!setting.isDefault && (
              <span className="ml-2 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">CHANGED</span>
            )}
          </p>
          {setting.help && <p className="mt-0.5 text-[12px] text-muted">{setting.help}</p>}
        </div>

        <div className="flex w-full max-w-sm shrink-0 items-start gap-2">
          <div className="flex-1">
            {setting.type === "boolean" ? (
              <button
                onClick={() => {
                  setDraft(!draft);
                  onSave(!draft);
                }}
                className={clsx(
                  "inline-flex h-6 w-11 items-center rounded-full transition",
                  draft ? "bg-navy" : "bg-line",
                )}
              >
                <span
                  className={clsx(
                    "h-5 w-5 rounded-full bg-white transition",
                    draft ? "translate-x-5" : "translate-x-0.5",
                  )}
                />
              </button>
            ) : setting.type === "list" ? (
              <textarea
                rows={Math.max(3, (draft as string[]).length)}
                value={(draft as string[]).join("\n")}
                onChange={(e) => setDraft(e.target.value.split("\n"))}
                className="field resize-y font-mono text-[12px]"
                placeholder="One per line"
              />
            ) : setting.type === "text" ? (
              <textarea
                rows={3}
                value={String(draft ?? "")}
                onChange={(e) => setDraft(e.target.value)}
                className="field resize-y"
              />
            ) : (
              <input
                type={setting.type === "number" ? "number" : setting.type === "time" ? "time" : "text"}
                min={setting.min}
                max={setting.max}
                value={String(draft ?? "")}
                onChange={(e) =>
                  setDraft(setting.type === "number" ? Number(e.target.value) : e.target.value)
                }
                className="field"
              />
            )}
          </div>

          {setting.type !== "boolean" && (
            <button
              onClick={() => onSave(draft)}
              disabled={!dirty || saving}
              className={clsx("btn-primary shrink-0 px-3", !dirty && "invisible")}
              title="Save"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            </button>
          )}

          <button
            onClick={() => {
              setDraft(setting.default);
              onReset();
            }}
            disabled={setting.isDefault}
            className={clsx(
              "shrink-0 rounded p-2 text-muted transition hover:bg-bg-light hover:text-navy",
              setting.isDefault && "invisible",
            )}
            title="Reset to default"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

