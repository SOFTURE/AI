// Server-only logic of @softure-ai/mailing. Functions receive a context and never read request
// scope; `next/*` imports are not allowed here (ESLint `no-restricted-imports`, NFR-3).
export { getCampaignProblems, parseCampaignFile, parseRecipientList, type CampaignContent, type CampaignFile, type CampaignFileResult } from "./campaign-file.js";
export {
  getCampaignContentHash,
  listConfiguredCampaignRecipients,
  planCampaign,
  registerCampaign,
  sendCampaign,
  type CampaignErrorCode,
  type CampaignHalt,
  type CampaignPlan,
  type CampaignSummary,
  type SendCampaignOptions,
} from "./campaigns.js";
export {
  DEFAULT_MAX_ATTEMPTS,
  DEFAULT_STALE_CLAIM_MS,
  DEFAULT_UNCERTAIN_CLAIM_MS,
  deliverOnce,
  isDeliveryScope,
  type DeliverOptions,
  type Delivery,
  type DeliveryContext,
  type DeliveryOutcome,
  type HaltingErrorCode,
  type RunHalt,
  type RunHaltReason,
} from "./deliveries.js";
export {
  checkSenderDns,
  CLOUDFLARE_INBOUND,
  DEFAULT_DKIM_SELECTORS,
  getSenderDomain,
  GOOGLE_WORKSPACE_DKIM_SELECTOR,
  GOOGLE_WORKSPACE_DNS,
  GOOGLE_WORKSPACE_SPF_INCLUDE,
  RESEND_RETURN_PATH_DOMAIN,
  resendReturnPath,
  type CheckSenderDnsOptions,
  type DmarcAlignment,
  type DmarcExpectation,
  type DmarcPolicy,
  type DnsCheck,
  type DnsCheckStatus,
  type DnsFinding,
  type InboundService,
  type MxRecord,
  type ResolveCname,
  type ResolveMx,
  type ResolveTxt,
  type ReturnPathHost,
  type SenderDnsReport,
} from "./dns.js";
export { checkMailingTables } from "./health.js";
export {
  checkImportedDeliveries,
  importDeliveries,
  type ImportCheck,
  type ImportedDelivery,
  type ImportedRejectionReason,
  type ImportProblem,
  type ImportResult,
  type ImportSummary,
} from "./import-deliveries.js";
export { addHtmlFooter, addTextFooter, getListUnsubscribeHeaders, SIGNATURE_SEPARATOR } from "./list-mail.js";
export { formatMailPreview, maskAddress, redactUnsubscribeSignatures } from "./operator-output.js";
export { getMailingModule, getMailingOptions, getMailingRoutes, resolveMailKind, type MailingRoutes } from "./options.js";
export {
  cancelOutreach,
  findOutreachMailbox,
  getOutreachMessageId,
  listOutreachMailboxIds,
  MAX_OUTREACH_SCOPE_LENGTH,
  OUTREACH_SCOPE_PREFIX,
  queueOutreach,
  type OutreachContext,
  type QueuedOutreach,
  type QueueOutreachInput,
  type QueueOutreachResult,
} from "./outreach.js";
export { eraseOutreachRecipient, exportOutreachRecipient, type OutreachRecipientData } from "./outreach-privacy.js";
export {
  getOutreachOverview,
  isOutreachStatus,
  listOutreachQueue,
  listOutreachReplies,
  OUTREACH_STATUSES,
  REPLY_EXCERPT_LENGTH,
  type ListOutreachQueueOptions,
  type OutreachMailboxOverview,
  type OutreachQueueItem,
  type OutreachReplyItem,
  type OutreachSyncState,
} from "./outreach-admin.js";
export { dispatchOutreach, getOutreachBudget, type DispatchOutreachOptions, type OutreachBudget, type OutreachDispatch, type OutreachHalt } from "./outreach-dispatch.js";
export { runDeliveries, type DeliveryRunInput, type DeliveryRunSummary, type RunDeliveriesOptions } from "./run-deliveries.js";
export { previewMail, sendMail, type MailContext, type MailPreviewFailure, type MailPreviewResult, type MissingListSecret, type PreviewMailOptions } from "./send-mail.js";
export { findSuppressedAddresses, isSuppressed, liftSuppression, suppressRecipient, unsubscribe, type SuppressionContext } from "./suppressions.js";
export {
  buildUnsubscribeLinks,
  EMAIL_KEY_ITERATIONS,
  EMAIL_KEY_SECRET_ENV,
  getRecipientKey,
  getUnsubscribeLinkParams,
  MAX_LEGACY_VALUE_LENGTH,
  readUnsubscribeLink,
  MIN_EMAIL_KEY_SECRET_LENGTH,
  MIN_UNSUBSCRIBE_SECRET_LENGTH,
  readEmailKeySecret,
  readUnsubscribeSecrets,
  readUnsubscribeToken,
  RECIPIENT_PARAM,
  signRecipientKey,
  SIGNATURE_PARAM,
  UNSUBSCRIBE_PREVIOUS_SECRET_ENV,
  UNSUBSCRIBE_SECRET_ENV,
  verifyUnsubscribeToken,
  type Env,
  type LinkParams,
  type UnsubscribeLink,
  type UnsubscribeLinks,
  type UnsubscribeSecrets,
  type UnsubscribeToken,
} from "./unsubscribe-link.js";
export { validateMail, type MailValidation, type ValidMail } from "./validate-mail.js";
