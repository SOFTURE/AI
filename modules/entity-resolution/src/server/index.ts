// Server-only API of @softure-ai/entity-resolution. Every function receives the module context (`{ db, clock, config }`)
// and never reads request scope.
export {
  acceptReview,
  markPlatformKey,
  recheckPair,
  rejectReview,
  undoMerge,
  unmarkPlatformKey,
  type DecisionInput,
  type UndoResult,
} from "./decisions.js";
export { checkEntityResolutionTables } from "./health.js";
export { createLlmJudge, DEFAULT_JUDGE_INSTRUCTIONS, describeCard, type LlmJudgeOptions } from "./judge.js";
export { findSuspiciousEntities, getEntity, listMatchLog, listRecentMerges, listReviewQueue, type RecentMerge } from "./queries.js";
export {
  ingestObservations,
  resplitEntity,
  runDedupe,
  type ExtractedKeys,
  type IngestOptions,
  type KeyExtractor,
  type ObservationInput,
  type RunOptions,
} from "./resolve.js";
export { getEntityResolutionOptions, type EntityResolutionContext } from "./store.js";
