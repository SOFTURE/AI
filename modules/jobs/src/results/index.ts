// Derived results (`@softure-ai/jobs/results`, Node only): a database-backed second level for core's keyed result
// cache, reader marks, and the jobs that refresh and warm it. Every function but the store receives the module context.
export {
  MAX_BUILD_LENGTH,
  MAX_OWNER_ID_LENGTH,
  MAX_PART_LENGTH,
  MAX_STATE_KEY_LENGTH,
  type DerivedResultAddress,
} from "./address.js";
export { decodeDerivedResult, encodeDerivedResult } from "./codec.js";
export { deleteDerivedResults, pruneDerivedResults, type PrunedDerivedResults, type PruneDerivedResultsInput } from "./prune.js";
export {
  listRecentResultOwners,
  markResultReader,
  resetResultReaderMarks,
  RESULT_READER,
  type ListRecentResultOwnersInput,
  type MarkResultReaderInput,
  type MarkResultReaderOptions,
} from "./readers.js";
export {
  enqueueResultRefresh,
  RESULT_REFRESH_DEDUP_PREFIX,
  warmRecentResultOwners,
  type EnqueueResultRefreshInput,
  type WarmRecentResultOwnersInput,
} from "./refresh.js";
export {
  createDerivedResultStore,
  type DerivedResultMiss,
  type DerivedResultStore,
  type DerivedResultStoreOptions,
} from "./store.js";

/**
 * The tables that hold derived data only. The module's manifest declares them (`derivedTables`), so `softure migrate`
 * marks them and every backup leaves their rows out with their definitions kept (issue #2053); no deploy.json line.
 */
export const DERIVED_RESULT_TABLES = ["jobs.derived_results", "jobs.result_readers"] as const;
