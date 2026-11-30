import { LogoMark } from "./logo";
import { LogOut } from "lucide-react";
import { useBorrowerAuth } from "../lib/borrower-auth";

/**
 * Deliberately not the staff AppShell or the PartnerShell — a borrower is
 * neither internal staff nor a referral partner, and should see nothing
 * beyond their own single file's status.
 */
export function TrackShell({ children }: { children: React.ReactNode }) {
  const { borrower, logout } = useBorrowerAuth();
  if (!borrower) return null;

  return (
    <div className="min-h-full bg-bg-light">
      <header className="border-b-2 border-gold bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <LogoMark size="md" />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-extrabold text-navy">Growth Capital Services</p>
              <p className="text-[11px] text-muted">Track your application</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="rounded-lg bg-bg-light px-3 py-1.5 text-right leading-tight">
              <p className="text-[10px] font-bold tracking-wide text-muted uppercase">GCS ID</p>
              <p className="text-[12px] font-bold whitespace-nowrap text-navy">{borrower.applicationNo}</p>
            </div>
            <button onClick={logout} title="Sign out" aria-label="Sign out" className="flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-2 text-[12px] font-bold text-navy transition hover:border-navy">
              <LogOut className="h-4 w-4" /> <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-6">{children}</main>
    </div>
  );
}
