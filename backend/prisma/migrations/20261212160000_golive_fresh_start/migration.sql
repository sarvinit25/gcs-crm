-- Go-live fresh start (asked for by the firm): every customer record entered while testing is cleared, and lead, loan-file and
-- sanction numbers start again from 1. A copy of every cleared table is kept in the schema golive_backup, so it can be brought back.
-- Staff, teams, lenders, policies, partners, products, settings, website content, do-not-call, attendance and the activity
-- history are not touched. No CASCADE: if a table that is kept pointed at one of these, this would fail and change nothing.
CREATE SCHEMA golive_backup;

CREATE TABLE golive_backup."Lead" AS TABLE public."Lead";
CREATE TABLE golive_backup."LeadAnswer" AS TABLE public."LeadAnswer";
CREATE TABLE golive_backup."LeadRequirement" AS TABLE public."LeadRequirement";
CREATE TABLE golive_backup."LeadFile" AS TABLE public."LeadFile";
CREATE TABLE golive_backup."FollowUp" AS TABLE public."FollowUp";
CREATE TABLE golive_backup."Application" AS TABLE public."Application";
CREATE TABLE golive_backup."Applicant" AS TABLE public."Applicant";
CREATE TABLE golive_backup."Reference" AS TABLE public."Reference";
CREATE TABLE golive_backup."Document" AS TABLE public."Document";
CREATE TABLE golive_backup."DocumentReading" AS TABLE public."DocumentReading";
CREATE TABLE golive_backup."Sanction" AS TABLE public."Sanction";
CREATE TABLE golive_backup."Disbursement" AS TABLE public."Disbursement";
CREATE TABLE golive_backup."Commission" AS TABLE public."Commission";
CREATE TABLE golive_backup."SplitPayment" AS TABLE public."SplitPayment";
CREATE TABLE golive_backup."CommissionReceipt" AS TABLE public."CommissionReceipt";
CREATE TABLE golive_backup."CommissionExtra" AS TABLE public."CommissionExtra";
CREATE TABLE golive_backup."CommissionSplit" AS TABLE public."CommissionSplit";
CREATE TABLE golive_backup."BankStatementAnalysis" AS TABLE public."BankStatementAnalysis";
CREATE TABLE golive_backup."ApplicationChecklistMark" AS TABLE public."ApplicationChecklistMark";
CREATE TABLE golive_backup."ExistingLoan" AS TABLE public."ExistingLoan";
CREATE TABLE golive_backup."CreditEvaluation" AS TABLE public."CreditEvaluation";
CREATE TABLE golive_backup."EducationLoanDetail" AS TABLE public."EducationLoanDetail";
CREATE TABLE golive_backup."ApplicationInvite" AS TABLE public."ApplicationInvite";
CREATE TABLE golive_backup."CreditCheck" AS TABLE public."CreditCheck";
CREATE TABLE golive_backup."WebsiteSubmission" AS TABLE public."WebsiteSubmission";
CREATE TABLE golive_backup."WhatsAppConversation" AS TABLE public."WhatsAppConversation";
CREATE TABLE golive_backup."WhatsAppMessage" AS TABLE public."WhatsAppMessage";
CREATE TABLE golive_backup."NotificationLog" AS TABLE public."NotificationLog";
CREATE TABLE golive_backup."ChatOtp" AS TABLE public."ChatOtp";
CREATE TABLE golive_backup."ChatStrike" AS TABLE public."ChatStrike";
CREATE TABLE golive_backup."ChatSession" AS TABLE public."ChatSession";
CREATE TABLE golive_backup."IdRecoveryOtp" AS TABLE public."IdRecoveryOtp";
CREATE TABLE golive_backup."CamCase" AS TABLE public."CamCase";
CREATE TABLE golive_backup."OutboundBatch" AS TABLE public."OutboundBatch";
CREATE TABLE golive_backup."OutboundContact" AS TABLE public."OutboundContact";
CREATE TABLE golive_backup."VoiceCall" AS TABLE public."VoiceCall";
CREATE TABLE golive_backup."Invoice" AS TABLE public."Invoice";
CREATE TABLE golive_backup."InvoiceLine" AS TABLE public."InvoiceLine";
CREATE TABLE golive_backup."InvoicePayment" AS TABLE public."InvoicePayment";
CREATE TABLE golive_backup."PolicyException" AS TABLE public."PolicyException";
CREATE TABLE golive_backup."MatchRun" AS TABLE public."MatchRun";
CREATE TABLE golive_backup."PartnerApplication" AS TABLE public."PartnerApplication";

TRUNCATE TABLE "Lead", "LeadAnswer", "LeadRequirement", "LeadFile", "FollowUp", "Application", "Applicant", "Reference", "Document", "DocumentReading", "Sanction", "Disbursement", "Commission", "SplitPayment", "CommissionReceipt", "CommissionExtra", "CommissionSplit", "BankStatementAnalysis", "ApplicationChecklistMark", "ExistingLoan", "CreditEvaluation", "EducationLoanDetail", "ApplicationInvite", "CreditCheck", "WebsiteSubmission", "WhatsAppConversation", "WhatsAppMessage", "NotificationLog", "ChatOtp", "ChatStrike", "ChatSession", "IdRecoveryOtp", "CamCase", "OutboundBatch", "OutboundContact", "VoiceCall", "Invoice", "InvoiceLine", "InvoicePayment", "PolicyException", "MatchRun", "PartnerApplication" RESTART IDENTITY;
