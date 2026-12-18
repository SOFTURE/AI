// Server-only API of @softure-ai/billing. Every function receives the module context
// (`{ db, clock, config }`) and never reads request scope; `next/*` imports are not allowed here.
export {
  changeEntitlement,
  checkWriteAccess,
  findEntitlementRecord,
  getDefaultRecord,
  getEntitlement,
  importEntitlement,
  pinDerivedTrials,
  type BillingContext,
  type EntitlementEventResolver,
  type ImportEntitlementError,
  type ImportEntitlementInput,
} from "./entitlements.js";
export { getEntitlementStatesSql } from "./entitlement-sql.js";
export {
  ACCOUNT_HISTORY_LIMIT,
  getAccountHistory,
  grantLifetimeManually,
  grantPaymentRequest,
  grantPlanManually,
  revokeManualGrant,
  type AccountHistoryEntry,
  type GrantLifetimeManuallyError,
  type GrantLifetimeManuallyInput,
  type GrantPaymentRequestInput,
  type GrantPlanManuallyError,
  type GrantPlanManuallyInput,
  type ManualGrantResult,
  type RevokeManualGrantInput,
} from "./grants.js";
export { checkBillingTables } from "./health.js";
export { findCurrentPlanId, getLimits } from "./limits.js";
export { consumeUsage, getUsage, type ConsumeUsageInput, type GetUsageInput, type QuotaExhausted } from "./usage.js";
export { extendTrialManually, type ExtendTrialManuallyInput, type TrialExtensionResult } from "./trials.js";
export { findAccessReminders, type AccessReminderDue, type FindAccessRemindersOptions } from "./reminders.js";
export {
  failRefund,
  receiveStripeWebhook,
  recordPayment,
  refundPayment,
  STRIPE_PROVIDER,
  type FailRefundInput,
  type PaymentOutcome,
  type ReceiveStripeWebhookInput,
  type RecordPaymentError,
  type RecordPaymentInput,
  type RefundPaymentInput,
  type StripeWebhookReceipt,
} from "./payments.js";
export {
  getBillingMessages,
  getBillingModule,
  getBillingOptions,
  getBillingRoutes,
  getEntitlementPolicy,
  type BillingRoutes,
} from "./options.js";
export {
  findAccountByEmail,
  findAccountById,
  getBillingPlans,
  getPaymentProvider,
  grantPlan,
  startPayment,
  type StartPaymentInput,
  type StartPaymentResult,
} from "./plans.js";
export { parseInvoiceDetails, type InvoiceDetailsError, type InvoiceInput } from "../invoice.js";
export {
  billingPrivacyContributor,
  deleteBillingUserData,
  exportBillingUserData,
  type BillingFeedEventData,
  type BillingManualGrantData,
  type BillingPaymentData,
  type BillingPaymentRequestData,
  type BillingRefundFailureData,
  type BillingTrialExtensionData,
  type BillingUsageData,
  type BillingUserData,
} from "./privacy.js";
export {
  dismissPaymentRequest,
  expireStaleRequests,
  listOpenRequests,
  OPEN_REQUESTS_LIMIT,
  recordPaymentRequest,
  type ExpiredRequestsSummary,
  type OpenPaymentRequest,
  type RecordPaymentRequestInput,
} from "./requests.js";
export { assertAdminRoleDeclared, assertPaymentSetup, PAYMENT_BUCKET } from "./setup.js";
export {
  BILLING_FEED_DEFAULT_LIMIT,
  BILLING_FEED_MAX_LIMIT,
  BILLING_FEED_SCOPE,
  decodeFeedCursor,
  encodeFeedCursor,
  getFeedPlans,
  isBillingAdmin,
  MANUAL_PROVIDER,
  readBillingFeed,
  type BillingFeedEvent,
  type BillingFeedPage,
  type FeedEventType,
  type FeedInvoice,
  type FeedPlan,
  type ReadBillingFeedError,
  type ReadBillingFeedInput,
} from "./feed.js";
