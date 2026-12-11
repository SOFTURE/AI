// Server-only API of @softure-ai/security. Every function receives the module context
// (`{ db, clock, config }`) and never reads request scope; headers come in as a value.
export { identifyClient, subjectKey } from "./identify.js";
export {
  consumeRateLimit,
  pruneRateLimits,
  resetRateLimit,
  type RateLimitResult,
  type RateLimitTarget,
  type SecurityContext,
} from "./rate-limit.js";
export { listRateLimitBuckets, type RateLimitBucketEntry } from "./options.js";
export {
  forgetDelivery,
  pruneWebhookDeliveries,
  recordDeliveryOnce,
  type RecordDeliveryResult,
  type WebhookDelivery,
} from "./webhook-deliveries.js";
export { handleWebhook, type HandleWebhookOptions } from "./webhook.js";
export { isPublicAddress } from "./public-address.js";
export {
  GUARDED_REQUEST_DEFAULT_PORTS,
  sendGuardedRequest,
  type GuardedRequestErrorCode,
  type GuardedRequestOptions,
  type GuardedRequestResult,
  type GuardedRequestSeam,
  type ResolveHost,
} from "./guarded-request.js";
export {
  createGuardedFetch,
  findHostReach,
  type GuardedFetchOptions,
  type GuardedFetchSeam,
  type HostReach,
} from "./guarded-fetch.js";
export { GuardedFetchError } from "./guarded-get.js";
export {
  fetchGuardedPage,
  GUARDED_PAGE_DEFAULT_PORTS,
  GUARDED_PAGE_USER_AGENT,
  type GuardedPage,
  type GuardedPageErrorCode,
  type GuardedPageOptions,
  type GuardedPageResult,
} from "./guarded-page.js";
export {
  downloadGuardedFile,
  type GuardedDownload,
  type GuardedDownloadBody,
  type GuardedDownloadErrorCode,
  type GuardedDownloadHead,
  type GuardedDownloadOptions,
  type GuardedDownloadResult,
} from "./guarded-download.js";
export {
  createCspReportHandler,
  MAX_FIELD_LENGTH as CSP_REPORT_MAX_FIELD_LENGTH,
  parseCspReports,
  type CspReportHandlerOptions,
  type CspViolation,
} from "./csp-report.js";
