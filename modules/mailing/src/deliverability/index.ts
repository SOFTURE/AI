// The deliverability extension of @softure-ai/mailing: DMARC aggregate reports, DNS blocklists, address
// verification (with an optional SMTP probe), send / bounce / reply / complaint rates per provider group with graded
// thresholds, and the refresh that stores every check and raises alerts. Node only: the SMTP probe opens sockets.
export {
  DEFAULT_PLACEHOLDER_DOMAINS,
  DEFAULT_PLACEHOLDER_LOCAL_PARTS,
  DEFAULT_ROLE_LOCAL_PARTS,
  isPlaceholderAddress,
  isRoleAddress,
  type PlaceholderAddressOptions,
  type RoleAddressOptions,
} from "./address-kind.js";
export { createBlocklistCache, checkBlocklists, DEFAULT_BLOCKLISTS, getQueryName, type Blocklist, type BlocklistCache, type BlocklistFinding, type BlocklistResult, type BlocklistStatus, type BlocklistTargetKind, type CheckBlocklistsOptions, type ResolveA } from "./blocklists.js";
export { listDeliverabilityChecks, readCheckId, type CheckStatus, type DeliverabilityCheck, type DeliverabilityCheckArea } from "./checks.js";
export { parseDmarcReport, type DmarcAuthResult, type DmarcDisposition, type DmarcRecord, type DmarcReport, type DmarcReportErrorCode, type DmarcResult, type ParseDmarcReportOptions } from "./dmarc-report.js";
export { getDmarcSummary, ingestDmarcReport, storeDmarcReport, type DeliverabilityContext, type DmarcDay, type DmarcFailingSource, type DmarcSummaryOptions, type StoredDmarcReport } from "./dmarc-store.js";
export { recordBounce, recordComplaint, recordReply, type BounceInput, type ComplaintInput, type DeliverabilityEventInput } from "./events.js";
export {
  DEFAULT_DELIVERABILITY_THRESHOLDS,
  gradeCeiling,
  gradeFloor,
  resolveThresholds,
  type CeilingThreshold,
  type DeliverabilityThresholds,
  type DeliverabilityThresholdsInput,
  type FloorThreshold,
} from "./grading.js";
export { getDeliverabilityCounts, getRates, sumCounts, UNGROUPED, type DeliverabilityCounts, type DeliverabilityCountsOptions, type DeliverabilityDay, type DeliverabilityRates } from "./metrics.js";
export {
  DEFAULT_BLOCKLIST_TTL_MS,
  DEFAULT_WINDOW_DAYS,
  refreshDeliverability,
  type DeliverabilityAlert,
  type OnDeliverabilityAlert,
  type RefreshDeliverabilityOptions,
  type RefreshSummary,
} from "./refresh.js";
export { DEFAULT_PROBE_TIMEOUT_MS, probeMailbox, type SmtpProbeOptions, type SmtpProbeResult } from "./smtp-probe.js";
export { DEFAULT_MAX_REPORT_BYTES } from "./unpack.js";
export { DEFAULT_DISPOSABLE_DOMAINS, verifyAddress, type AddressFinding, type AddressVerdict, type AddressVerification, type VerifyAddressOptions } from "./verify-address.js";
export {
  DEFAULT_RECIPIENT_GROUPS,
  getRecipientGroup,
  OTHER_RECIPIENT_GROUP,
  OWN_RECIPIENT_GROUP,
  type RecipientGroupOptions,
  type RecipientGroups,
} from "../recipient-groups.js";
