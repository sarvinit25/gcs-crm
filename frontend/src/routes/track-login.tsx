import { LogoFull } from "../components/logo";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, KeyRound, Loader2, Mail } from "lucide-react";
import { useBorrowerAuth } from "../lib/borrower-auth";
import { borrowerApi } from "../lib/borrower-api";

/** The GCS ID the website (or the link in our email) passed along. It is not a secret: the code or the emailed OTP is. */
const idFromAddress = () => {
  try {
    return (new URLSearchParams(window.location.search).get("id") ?? "").trim().toUpperCase().slice(0, 40);
  } catch {
    return "";
  }
};

type Step = "id" | "choose" | "otp" | "code";

export function TrackLoginPage() {
  const { login } = useBorrowerAuth();
  const navigate = useNavigate();
  const [gcsId, setGcsId] = useState(idFromAddress);
  const [step, setStep] = useState<Step>("id");
  const [emailHint, setEmailHint] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };
  const go = (next: Step) => {
    setStep(next);
    setValue("");
    setError(null);
  };

  const find = () =>
    run(async () => {
      const found = await borrowerApi<{ emailHint: string | null }>("/borrower/auth/start", { method: "POST", body: JSON.stringify({ gcsId }) });
      setEmailHint(found.emailHint);
      go(found.emailHint ? "choose" : "code");
    });
  const sendCode = () =>
    run(async () => {
      await borrowerApi("/borrower/auth/code", { method: "POST", body: JSON.stringify({ gcsId }) });
      go("otp");
    });
  const signIn = () =>
    run(async () => {
      await login(gcsId, step === "otp" ? { otp: value } : { accessCode: value });
      await navigate({ to: "/track" });
    });

  // Arriving with the ID already filled in, the first step is done for them.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !idFromAddress()) return;
    started.current = true;
    void find();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (step === "id") void find();
    else if (step === "choose") void sendCode();
    else void signIn();
  };

  const primary = "btn-primary mt-5 w-full py-2.5";
  const spinner = busy && <Loader2 className="h-4 w-4 animate-spin" />;

  return (
    <div className="grid min-h-full place-items-center bg-navy px-4 py-8">
      <div className="w-full max-w-sm">
        <p className="mb-4 text-center text-xs font-semibold tracking-[0.2em] text-white/60 uppercase">Track Your Application</p>

        <form onSubmit={submit} className="card dialog-enter p-6">
          <LogoFull className="-mt-3 mb-4" />
          <h1 className="text-base font-bold text-navy">{step === "id" ? "Track your file" : step === "otp" ? "Enter the code we emailed" : step === "code" ? "Enter your access code" : "Confirm it is you"}</h1>

          {step === "id" ? (
            <>
              <p className="mt-1 text-[13px] text-muted">Enter your GCS ID. It is in the email we sent you when your file was opened.</p>
              <label className="mt-5 block text-[13px] font-semibold text-navy">
                GCS ID
                <input required autoFocus autoComplete="username" maxLength={40} value={gcsId} onChange={(e) => setGcsId(e.target.value.toUpperCase())} className="field mt-1.5 font-normal uppercase tracking-widest" placeholder="e.g. GCS-2026-0042" />
              </label>
            </>
          ) : (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-bg-light px-3 py-2">
              <span className="min-w-0">
                <span className="block text-[11px] font-bold tracking-wide text-muted uppercase">GCS ID</span>
                <span className="block truncate text-[14px] font-bold tracking-widest text-navy">{gcsId}</span>
              </span>
              <button type="button" className="flex shrink-0 items-center gap-1 text-[12px] font-semibold text-muted hover:text-navy" onClick={() => go("id")}>
                <ArrowLeft className="h-3.5 w-3.5" /> Change
              </button>
            </div>
          )}

          {step === "choose" && (
            <p className="mt-4 text-[13px] text-muted">
              Email on your file: <span className="font-semibold text-navy">{emailHint}</span>
            </p>
          )}

          {step === "otp" && (
            <label className="mt-4 block text-[13px] font-semibold text-navy">
              6-digit code sent to {emailHint}
              <input required autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))} className="field mt-1.5 text-center text-lg font-bold tracking-[0.5em]" />
            </label>
          )}

          {step === "code" && (
            <label className="mt-4 block text-[13px] font-semibold text-navy">
              Access code
              <input required autoFocus autoComplete="off" maxLength={24} value={value} onChange={(e) => setValue(e.target.value.toUpperCase())} className="field mt-1.5 font-normal uppercase tracking-widest" placeholder="From your email" />
              {!emailHint && <span className="mt-1.5 block text-[12px] font-normal text-muted">We could not find an email to send a code to for this ID. Use your access code, or contact your GCS expert.</span>}
            </label>
          )}

          {error && <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{error}</p>}

          <button type="submit" disabled={busy} className={primary}>
            {spinner}
            {step === "choose" && !busy && <Mail className="h-4 w-4" />}
            {step === "id" ? "Continue" : step === "choose" ? "Email me a code" : "Track application"}
          </button>

          {step === "choose" && (
            <button type="button" className="btn-ghost mt-2 w-full justify-center py-2.5" onClick={() => go("code")}>
              <KeyRound className="h-4 w-4" /> I have my access code
            </button>
          )}
          {(step === "otp" || step === "code") && emailHint && (
            <div className="mt-3 flex justify-between text-[12px] font-semibold text-navy">
              <button type="button" className="hover:text-gold-dark" disabled={busy} onClick={() => (step === "otp" ? void sendCode() : go("choose"))}>
                {step === "otp" ? "Send the code again" : "Email me a code instead"}
              </button>
              {step === "otp" && (
                <button type="button" className="hover:text-gold-dark" onClick={() => go("code")}>
                  Use access code
                </button>
              )}
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
