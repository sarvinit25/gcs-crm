import { CustomerSheetModule } from "./customer-sheet/customer-sheet.module";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { PrismaModule } from "./prisma/prisma.module";
import { AuthModule } from "./auth/auth.module";
import { JwtAuthGuard, PasswordChangeGuard, RolesGuard } from "./auth/auth.guards";
import { LeadsModule } from "./leads/leads.module";
import { DashboardModule } from "./dashboard/dashboard.module";
import { ApplicationsModule } from "./applications/applications.module";
import { DsaPartnersModule } from "./dsa-partners/dsa-partners.module";
import { InvoicesModule } from "./invoices/invoices.module";
import { ExpensesModule } from "./expenses/expenses.module";
import { MarketingKpiModule } from "./marketing-kpi/marketing-kpi.module";
import { LendersModule } from "./lenders/lenders.module";
import { LenderPoliciesModule } from "./lender-policies/lender-policies.module";
import { LenderOffersModule } from "./lender-offers/lender-offers.module";
import { SanctionsModule } from "./sanctions/sanctions.module";
import { AuditModule } from "./audit/audit.module";
import { TeamModule } from "./team/team.module";
import { DocumentsModule } from "./documents/documents.module";
import { DisbursementsModule } from "./disbursements/disbursements.module";
import { CommissionsModule } from "./commissions/commissions.module";
import { ChecklistModule } from "./checklist/checklist.module";
import { SiteContentModule } from "./site-content/site-content.module";
import { TestimonialsModule } from "./testimonials/testimonials.module";
import { AlertsModule } from "./alerts/alerts.module";
import { EducationLoanDetailModule } from "./education-loan-detail/education-loan-detail.module";
import { PartnersModule } from "./partners/partners.module";
import { AttendanceModule } from "./attendance/attendance.module";
import { ReportsModule } from "./reports/reports.module";
import { SettingsModule } from "./settings/settings.module";
import { PartnerPortalModule } from "./partner-portal/partner-portal.module";
import { BorrowerPortalModule } from "./borrower-portal/borrower-portal.module";
import { SearchModule } from "./search/search.module";
import { AssistantModule } from "./assistant/assistant.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { MaintenanceModule } from "./maintenance/maintenance.module";
import { HealthModule } from "./health/health.module";
import { CustomerFormModule } from "./customer-form/customer-form.module";
import { CamModule } from "./cam/cam.module";
import { DocumentReaderModule } from "./document-reader/document-reader.module";
import { MarketingModule } from "./marketing/marketing.module";
import { LeadSourcesModule } from "./lead-sources/lead-sources.module";
import { CreditEvaluationModule } from "./credit-evaluation/credit-evaluation.module";
import { TeamsModule } from "./teams/teams.module";
import { LoanTypesModule } from "./loan-types/loan-types.module";
import { DocumentTypesModule } from "./document-types/document-types.module";
import { CreditModule } from "./credit/credit.module";
import { WebsiteModule } from "./website/website.module";
import { SecurityModule } from "./security/security.module";
import { ChatAuthModule } from "./chat-auth/chat-auth.module";
import { IdDirectoryModule } from "./id-directory/id-directory.module";
import { EventsModule } from "./events/events.module";
import { VoiceModule } from "./voice/voice.module";
import { ApiUsageModule } from "./api-usage/api-usage.module";
import { WhatsAppModule } from "./whatsapp/whatsapp.module";
import { TelephonyModule } from "./telephony/telephony.module";
import { LoanProfileModule } from "./loan-profile/loan-profile.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Headroom for staff browsing; public intake and login tighten this per-route.
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 120 }],
      // Test runs sign in dozens of times a minute; the one test about throttling turns it back on.
      skipIf: () =>
        (process.env.NODE_ENV === "test" && process.env.ENABLE_THROTTLE_IN_TESTS !== "true") ||
        // Local testing only: set DISABLE_THROTTLE=true in .env. Never set it on a live server.
        (process.env.NODE_ENV !== "production" && process.env.DISABLE_THROTTLE === "true"),
    }),
    PrismaModule,
    SecurityModule,
    AuthModule,
    LeadsModule,
    SearchModule,
    AssistantModule,
    NotificationsModule,
    MaintenanceModule,
    HealthModule,
    DashboardModule,
    ApplicationsModule,
    CustomerSheetModule,
    LendersModule,
    DsaPartnersModule,
    InvoicesModule,
    MarketingKpiModule,
    ExpensesModule,
    LenderPoliciesModule,
    LenderOffersModule,
    SanctionsModule,
    AuditModule,
    TeamModule,
    DocumentsModule,
    DisbursementsModule,
    CommissionsModule,
    ChecklistModule,
    SiteContentModule,
    TestimonialsModule,
    AlertsModule,
    EducationLoanDetailModule,
    PartnersModule,
    AttendanceModule,
    ReportsModule,
    SettingsModule,
    PartnerPortalModule,
    BorrowerPortalModule,
    CustomerFormModule,
    CamModule,
    DocumentReaderModule,
    MarketingModule,
    LeadSourcesModule,
    LoanTypesModule,
    TeamsModule,
    CreditEvaluationModule,
    DocumentTypesModule,
    CreditModule,
    WebsiteModule,
    ChatAuthModule,
    IdDirectoryModule,
    EventsModule,
    WhatsAppModule,
    VoiceModule,
    ApiUsageModule,
    TelephonyModule,
    LoanProfileModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Everything is authenticated unless a route opts out with @Public().
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PasswordChangeGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
