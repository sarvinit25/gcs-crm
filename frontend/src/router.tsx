import {
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
  Outlet,
} from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { AppShell } from "./components/app-shell";
import { PartnerShell } from "./components/partner-shell";
import { TrackShell } from "./components/track-shell";
import { useAuth } from "./lib/auth";
import { usePartnerAuth } from "./lib/partner-auth";
import { useBorrowerAuth } from "./lib/borrower-auth";
import { LoginPage } from "./routes/login";
import { PartnerLoginPage } from "./routes/partner-login";
import { PartnerDashboardPage } from "./routes/partner-dashboard";
import { TrackLoginPage } from "./routes/track-login";
import { TrackDashboardPage } from "./routes/track-dashboard";
import { DashboardPage } from "./routes/dashboard";
import { LeadsPage } from "./routes/leads";
import { LeadDetailPage } from "./routes/lead-detail";
import { ApplicationsPage } from "./routes/applications";
import { ApplicationDetailPage } from "./routes/application-detail";
import { SanctionsPage } from "./routes/sanctions";
import { TeamPage } from "./routes/team";
import { IdDirectoryPage } from "./routes/id-directory";
import { AuditPage } from "./routes/audit";
import { DisbursementsPage } from "./routes/disbursements";
import { PartnersPage } from "./routes/partners";
import { TeamsPage } from "./routes/teams";
import { LoanTypesPage } from "./routes/loan-types";
import { DocumentTypesPage } from "./routes/document-types";
import { CommissionsPage } from "./routes/commissions";
import { LendersPage } from "./routes/lenders";
import { LenderDetailPage } from "./routes/lender-detail";
import { LenderFormPage } from "./routes/lender-form";
import { LenderPoliciesPage } from "./components/lender-policies";
import { LenderOffersPage } from "./routes/lender-offers";
import { DsaPartnersPage } from "./routes/dsa-partners";
import { InvoicesPage } from "./routes/invoices";
import { MarketingKpiPage } from "./routes/marketing-kpi";
import { OfficeExpensesPage } from "./routes/expenses";
import { ExpenseReportPage } from "./routes/expense-report";
import { AttendancePage } from "./routes/attendance";
import { ReportsPage } from "./routes/reports";
import { ReportsHubPage } from "./routes/reports-hub";
import { ReportDetailPage } from "./routes/report-detail";
import { CibilPage } from "./routes/cibil";
import { WebsitePage } from "./routes/website";
import { SettingsPage } from "./routes/settings";
import { SearchPage } from "./routes/search";
import { AccountPage, ForcePasswordChange } from "./routes/account";
import { ApplyPage } from "./routes/apply";
import { TestimonialPage } from "./routes/testimonial";
import { CamPublicPage } from "./routes/cam-public";
import { LeadCamPage } from "./routes/lead-cam";
import { CamsPage } from "./routes/cams";

function RootLayout() {
  return <Outlet />;
}

import { WhatsAppInboxPage } from "./routes/whatsapp-inbox";
import { WhatsAppSetupPage } from "./routes/whatsapp-setup";
import { TelephonyPage } from "./routes/telephony";
import { CaLegalPage } from "./routes/ca-legal";
import { parseLeadSearch } from "./lib/lead-filters";
import { VoiceCallsPage } from "./routes/voice-calls";
import { ApiUsagePage } from "./routes/api-usage";

const rootRoute = createRootRoute({ component: RootLayout });

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  component: LoginPage,
});

/** The customer's own application form: no login, the link's token is the credential. */
const applyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/apply/$token",
  component: ApplyPage,
});

/** The page a client opens from a link to share their experience: no login, and nothing it receives is published. */
const testimonialRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/testimonial",
  component: TestimonialPage,
});

/** The customer's CAM information form: no login, the link's token is the credential. */
const camPublicRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/cam/$token",
  component: CamPublicPage,
});

/** Everything under here needs a session; unauthenticated users bounce to /login. */
function ProtectedLayout() {
  const { user, ready } = useAuth();

  if (!ready) {
    return (
      <div className="grid h-full place-items-center">
        <Loader2 className="h-5 w-5 animate-spin text-navy" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" />;
  if (user.mustChangePassword) return <ForcePasswordChange />;

  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

const protectedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "protected",
  component: ProtectedLayout,
});

const partnerLoginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/partner-login",
  component: PartnerLoginPage,
});

/** Fully separate from the staff session — its own auth, its own shell. */
function PartnerProtectedLayout() {
  const { partner, ready } = usePartnerAuth();

  if (!ready) {
    return (
      <div className="grid h-full place-items-center">
        <Loader2 className="h-5 w-5 animate-spin text-navy" />
      </div>
    );
  }
  if (!partner) return <Navigate to="/partner-login" />;

  return (
    <PartnerShell>
      <Outlet />
    </PartnerShell>
  );
}

const partnerProtectedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "partner-protected",
  component: PartnerProtectedLayout,
});

const trackLoginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/track-login",
  component: TrackLoginPage,
});

/** A borrower's own session — its own auth, its own shell, one application only. */
function TrackProtectedLayout() {
  const { borrower, ready } = useBorrowerAuth();

  if (!ready) {
    return (
      <div className="grid h-full place-items-center">
        <Loader2 className="h-5 w-5 animate-spin text-navy" />
      </div>
    );
  }
  if (!borrower) return <Navigate to="/track-login" />;

  return (
    <TrackShell>
      <Outlet />
    </TrackShell>
  );
}

const trackProtectedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "track-protected",
  component: TrackProtectedLayout,
});

const routeTree = rootRoute.addChildren([
  loginRoute,
  partnerLoginRoute,
  trackLoginRoute,
  applyRoute,
  testimonialRoute,
  camPublicRoute,
  partnerProtectedRoute.addChildren([
    createRoute({
      getParentRoute: () => partnerProtectedRoute,
      path: "/partner",
      component: PartnerDashboardPage,
    }),
  ]),
  trackProtectedRoute.addChildren([
    createRoute({
      getParentRoute: () => trackProtectedRoute,
      path: "/track",
      component: TrackDashboardPage,
    }),
  ]),
  protectedRoute.addChildren([
    createRoute({ getParentRoute: () => protectedRoute, path: "/", component: DashboardPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/leads", component: LeadsPage, validateSearch: parseLeadSearch }),
    createRoute({
      getParentRoute: () => protectedRoute,
      path: "/leads/$leadId",
      component: LeadDetailPage,
    }),
    createRoute({
      getParentRoute: () => protectedRoute,
      path: "/leads/$leadId/cam",
      component: LeadCamPage,
    }),
    createRoute({
      getParentRoute: () => protectedRoute,
      path: "/applications",
      component: ApplicationsPage,
    }),
    createRoute({
      getParentRoute: () => protectedRoute,
      path: "/applications/$applicationId",
      component: ApplicationDetailPage,
    }),
    createRoute({
      getParentRoute: () => protectedRoute,
      path: "/sanctions",
      component: SanctionsPage,
    }),
    createRoute({
      getParentRoute: () => protectedRoute,
      path: "/disbursements",
      component: DisbursementsPage,
    }),
    createRoute({
      getParentRoute: () => protectedRoute,
      path: "/commissions",
      component: CommissionsPage,
    }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/lenders", component: LendersPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/lenders/new", component: LenderFormPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/lenders/$lenderId", component: LenderDetailPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/lenders/$lenderId/edit", component: LenderFormPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/lender-policies", component: LenderPoliciesPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/lender-offers", component: LenderOffersPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/dsa-partners", component: DsaPartnersPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/invoices", component: InvoicesPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/marketing-kpi", component: MarketingKpiPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/office-expenses", component: OfficeExpensesPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/expense-report", component: ExpenseReportPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/cams", component: CamsPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/partners", component: PartnersPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/loan-types", component: LoanTypesPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/document-types", component: DocumentTypesPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/team", component: TeamPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/teams", component: TeamsPage }),
    createRoute({
      getParentRoute: () => protectedRoute,
      path: "/id-directory",
      component: IdDirectoryPage,
    }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/audit", component: AuditPage }),
    createRoute({
      getParentRoute: () => protectedRoute,
      path: "/attendance",
      component: AttendancePage,
    }),
    createRoute({
      getParentRoute: () => protectedRoute,
      path: "/cibil",
      component: CibilPage,
      validateSearch: (s: Record<string, unknown>) => ({ q: typeof s.q === "string" ? s.q : "" }),
    }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/website", component: WebsitePage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/whatsapp", component: WhatsAppInboxPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/whatsapp/setup", component: WhatsAppSetupPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/telephony", component: TelephonyPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/ca-legal", component: CaLegalPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/voice-calls", component: VoiceCallsPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/api-usage", component: ApiUsagePage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/reports", component: ReportsHubPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/reports/analysis", component: ReportsPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/reports/$kind", component: ReportDetailPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/settings", component: SettingsPage }),
    createRoute({ getParentRoute: () => protectedRoute, path: "/account", component: AccountPage }),
    createRoute({
      getParentRoute: () => protectedRoute,
      path: "/search",
      component: SearchPage,
      validateSearch: (s: Record<string, unknown>) => ({ q: typeof s.q === "string" ? s.q : "" }),
    }),
  ]),
]);

export const router = createRouter({ routeTree, basepath: "/crm" });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
