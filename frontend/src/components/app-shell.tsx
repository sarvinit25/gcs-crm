import { LogoMark } from "./logo";
import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  BadgeIndianRupee,
  Banknote,
  BarChart3,
  Calendar,
  FileText,
  Gauge,
  Globe,
  History,
  Handshake,
  IdCard,
  Scale,
  ScanText,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Layers,
  Landmark,
  UsersRound,
  FileCheck2,
  Megaphone,
  Settings,
  X,
  ShieldCheck,
  Users,
  UserSquare,
} from "lucide-react";
import { BellRing, Gavel, Star, Headphones, MessageCircle, Phone, PhoneOutgoing, Plug, ScrollText } from "lucide-react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import clsx from "clsx";
import { useAuth } from "../lib/auth";
import { ROLE_LABEL, type Role } from "../lib/types";
import { GlobalSearch } from "./global-search";
import { NotificationsBell } from "./notifications-bell";
import { AskAi } from "./ask-ai";
import { useScrollToHash } from "../lib/use-scroll-to-hash";

type NavItem = { to: string; label: string; icon: LucideIcon; roles?: Role[]; exact?: boolean; badge?: "whatsapp" | "testimonials"; hash?: string };

const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: "Pipeline",
    items: [
      { to: "/", label: "Dashboard", icon: LayoutDashboard },
      { to: "/leads", label: "Leads", icon: Users },
      { to: "/cams", label: "CAM", icon: FileSpreadsheet },
      { to: "/applications", label: "Applications", icon: FileText },
      { to: "/cibil", label: "CIBIL", icon: Gauge },
      { to: "/sanctions", label: "Sanctions", icon: ShieldCheck },
      { to: "/disbursements", label: "Disbursements", icon: Banknote },
      {
        to: "/commissions",
        label: "Commissions",
        icon: BadgeIndianRupee,
        roles: ["ADMIN", "MANAGER"],
      },
    ],
  },
  {
    section: "Messaging",
    items: [
      { to: "/whatsapp", label: "WhatsApp Inbox", icon: MessageCircle, exact: true, badge: "whatsapp" },
      { to: "/notifications/templates", label: "Notification templates", icon: BellRing, roles: ["ADMIN"] },
      { to: "/notifications/logs", label: "Notification logs", icon: ScrollText, roles: ["ADMIN", "MANAGER"] },
      { to: "/whatsapp/setup", label: "WhatsApp setup", icon: Plug, roles: ["ADMIN"] },
      { to: "/telephony", label: "Telecaller", icon: Phone, roles: ["ADMIN", "MANAGER"] },
      { to: "/voice-calls", label: "Voice calls", icon: Headphones, roles: ["ADMIN", "MANAGER"] },
      { to: "/outbound-calls", label: "Outbound calls", icon: PhoneOutgoing, roles: ["ADMIN", "MANAGER"] },
      { to: "/api-usage", label: "API usage", icon: Gauge, roles: ["ADMIN"] },
    ],
  },
  {
    section: "People",
    items: [
      { to: "/partners", label: "Sourcing Partners", icon: Handshake, roles: ["ADMIN", "MANAGER"] },
      { to: "/lead-sources", label: "Lead sources", icon: Megaphone, roles: ["ADMIN"] },
      { to: "/loan-types", label: "Loan types", icon: Layers, roles: ["ADMIN"] },
      { to: "/document-types", label: "Document types", icon: FileCheck2, roles: ["ADMIN"] },
      { to: "/lenders", label: "Lenders", icon: Landmark },
      { to: "/lender-policies", label: "Lender policies", icon: Scale, roles: ["ADMIN", "MANAGER"] },
      { to: "/lender-offers", label: "Lender offers", icon: ScanText, roles: ["ADMIN", "MANAGER"] },
      { to: "/id-directory", label: "GCS IDs", icon: IdCard, roles: ["ADMIN"] },
      { to: "/team", label: "Team", icon: UserSquare, roles: ["ADMIN"] },
      { to: "/teams", label: "Teams", icon: UsersRound, roles: ["ADMIN"] },
    ],
  },
  {
    section: "Operations",
    items: [
      {
        to: "/attendance",
        label: "Attendance & Payroll",
        icon: Calendar,
        roles: ["ADMIN", "MANAGER"],
      },
      { to: "/reports", label: "Reports", icon: BarChart3 },
      { to: "/audit", label: "Audit log", icon: History, roles: ["ADMIN"] },
      { to: "/website", label: "Website", icon: Globe, roles: ["ADMIN", "MANAGER"] },
      { to: "/settings", hash: "clientstories", label: "Client reviews", icon: Star, roles: ["ADMIN"], badge: "testimonials" },
      { to: "/ca-legal", label: "CA & Legal", icon: Gavel, roles: ["ADMIN", "MANAGER"] },
      { to: "/settings", label: "Settings", icon: Settings, roles: ["ADMIN"] },
    ],
  },
];

function initials(name: string) {
  return name
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}

/** How many WhatsApp messages are waiting to be read; it quietly checks again every half minute. */
function UnreadBadge() {
  const q = useQuery({
    queryKey: ["wa-unread"],
    queryFn: () => api<{ unread: number }>("/whatsapp/conversations/unread"),
    refetchInterval: 30_000,
  });
  const n = q.data?.unread ?? 0;
  if (!n) return null;
  return <span className="grid h-5 min-w-5 place-items-center rounded-full bg-emerald-500 px-1 text-[10px] font-bold text-white">{n > 99 ? "99+" : n}</span>;
}

/** How many client testimonials are waiting for review; it quietly checks again every minute. */
function TestimonialBadge() {
  const q = useQuery({
    queryKey: ["testimonials-pending"],
    queryFn: () => api<{ pending: number }>("/testimonial-submissions/count"),
    refetchInterval: 60_000,
  });
  const n = q.data?.pending ?? 0;
  if (!n) return null;
  return <span title="Client testimonials waiting for review" className="grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-[10px] font-bold text-navy">{n > 99 ? "99+" : n}</span>;
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  if (!user) return null;

  return (
    <>
        <div className="flex h-16 items-center gap-2.5 border-b border-white/10 px-5">
          <LogoMark size="md" />
          <div className="leading-tight">
            <p className="text-sm font-bold">GCS</p>
            <p className="text-[11px] text-white/50">Back office</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4">
          {NAV.map((group) => {
            const items = group.items.filter((i) => !i.roles || i.roles.includes(user.role));
            if (!items.length) return null;

            return (
              <div key={group.section} className="mb-5">
                <p className="px-2 pb-1.5 text-[10px] font-bold tracking-[0.14em] text-white/35 uppercase">
                  {group.section}
                </p>
                {items.map((item) => {
                  const active =
                    !item.hash &&
                    (item.to === "/" || item.exact ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`));
                  return (
                    <Link
                      key={item.to + (item.hash ?? "")}
                      to={item.to}
                      hash={item.hash}
                      onClick={onNavigate}
                      className={clsx(
                        "mb-0.5 flex items-center gap-2.5 rounded-full px-3 py-2 text-[13px] font-semibold transition",
                        active
                          ? "bg-gold text-navy shadow-sm"
                          : "text-white/65 hover:bg-white/5 hover:text-white",
                      )}
                    >
                      <item.icon className={clsx("h-4 w-4", !active && "text-white/45")} />
                      <span className="flex-1">{item.label}</span>
                      {item.badge === "whatsapp" && <UnreadBadge />}
                      {item.badge === "testimonials" && <TestimonialBadge />}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-3">
          <div className="flex items-center gap-2.5 px-2 py-1.5">
            <Link to={"/account" as never} onClick={onNavigate} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md transition hover:bg-white/5" title="My account">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/10 text-[11px] font-bold">
              {initials(user.name)}
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[13px] font-semibold">{user.name}</p>
              <p className="text-[11px] text-white/45">{ROLE_LABEL[user.role]}</p>
            </div>
            </Link>
            <button
              onClick={logout}
              title="Sign out"
              className="rounded p-1.5 text-white/50 transition hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
    </>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  // On a wide screen the sidebar can be tucked away with the arrow; it slides back when the pointer touches the left edge, or
  // stays open once pinned. The choice is remembered on this computer.
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem("crm-sidebar-hidden") === "1";
    } catch {
      return false;
    }
  });
  const [peek, setPeek] = useState(false);
  const setPinned = (hide: boolean) => {
    setHidden(hide);
    setPeek(false);
    try {
      localStorage.setItem("crm-sidebar-hidden", hide ? "1" : "0");
    } catch {
      /* private window: just not remembered */
    }
  };
  useScrollToHash();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  // Navigating by any route (search result, in-page link) should close the drawer.
  useEffect(() => setMenuOpen(false), [pathname]);

  if (!user) return null;

  return (
    <div className="flex min-h-full">
      {/* The thin strip at the screen edge that brings a tucked-away sidebar back when the pointer touches it. */}
      {hidden && !peek && <div className="fixed inset-y-0 left-0 z-40 hidden w-2.5 lg:block" onMouseEnter={() => setPeek(true)} aria-hidden />}
      <aside
        onMouseLeave={() => hidden && setPeek(false)}
        className={clsx(
          "no-print fixed inset-y-0 left-0 z-40 hidden w-60 flex-col bg-navy text-white transition-transform duration-200 lg:flex",
          hidden && !peek ? "-translate-x-full" : "translate-x-0",
          hidden && peek && "shadow-2xl",
        )}
      >
        <SidebarContent />
      </aside>
      <button
        onClick={() => setPinned(!hidden)}
        aria-label={hidden ? "Show the menu" : "Hide the menu"}
        title={hidden ? "Show the menu" : "Hide the menu"}
        style={{ left: hidden ? (peek ? "calc(15rem - 14px)" : "6px") : "calc(15rem - 14px)" }}
        className="no-print fixed top-24 z-[45] hidden h-7 w-7 place-items-center rounded-full border border-line bg-white text-navy shadow-md transition-all duration-200 hover:bg-gold hover:text-navy lg:grid"
      >
        {hidden && !peek ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
      </button>

      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="overlay-enter absolute inset-0 bg-navy/50" onClick={() => setMenuOpen(false)} />
          <aside className="drawer-enter absolute inset-y-0 left-0 flex w-64 flex-col bg-navy text-white shadow-xl">
            <button
              onClick={() => setMenuOpen(false)}
              className="absolute top-4 right-3 rounded p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
              aria-label="Close menu"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent onNavigate={() => setMenuOpen(false)} />
          </aside>
        </div>
      )}

      {/* min-w-0: a flex item defaults to min-width:auto, so a wide table would
          push the whole page sideways instead of scrolling inside its own card. */}
      <main className={clsx("min-w-0 flex-1 transition-[padding] duration-200", hidden ? "lg:pl-0" : "lg:pl-60")}>
        <div className="no-print sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-white/90 px-4 backdrop-blur lg:px-6">
          <button
            onClick={() => setMenuOpen(true)}
            className="rounded p-1.5 text-navy hover:bg-bg-light lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <GlobalSearch />
          <div className="ml-auto flex shrink-0 items-center gap-2.5 whitespace-nowrap">
            <NotificationsBell />
            <Link to={"/account" as never} className="hidden items-center gap-2.5 rounded-full py-1 pr-1 pl-3 transition hover:bg-bg-light md:flex" title="My account">
            <div className="text-right leading-tight">
              <p className="text-[13px] font-semibold text-navy">{user.name}</p>
              <p className="text-[11px] text-muted">{ROLE_LABEL[user.role]}</p>
            </div>
            <span className="grid h-8 w-8 place-items-center rounded-full bg-navy text-[11px] font-bold text-white">
              {initials(user.name)}
            </span>
            </Link>
          </div>
        </div>
        <div key={pathname} className="page-enter">
          {children}
        </div>
      </main>
      <AskAi />
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="no-print sticky top-14 z-20 border-b border-line bg-bg-light/85 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div>
          <h1 className="text-lg font-bold text-navy">{title}</h1>
          {subtitle && <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p>}
        </div>
        {actions}
      </div>
    </header>
  );
}
