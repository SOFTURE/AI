// Public API of @softure-ai/entity-resolution: the module factory for softure.config.ts, its types, messages,
// tables, the key normalisers and the rule score. The matching functions are in `/server`, the admin page in `/next`.
import { defineModule, resolveMigrationsDir } from "@softure-ai/core";
import { entityResolutionMessages } from "./messages/index.js";
import { entityResolutionOptionsSchema } from "./options.js";
import { checkEntityResolutionTables } from "./server/health.js";

export const MODULE_ID = "entity-resolution";

/**
 * Enables entity resolution in `softure.config.ts`:
 * `entityResolution({ platformKeys: [{ type: "domain", value: "booksy.com" }], thresholds: { merge: 0.85, review: 0.6 } })`.
 */
export const entityResolution = defineModule({
  manifest: {
    id: MODULE_ID,
    version: "0.1.0",
    dependsOn: { auth: "^0.2.25?" },
    dbSchema: "entity_resolution",
    tables: ["entities", "observations", "observation_keys", "observation_tokens", "match_log", "rejected_pairs", "review_items", "platform_keys"],
    env: [],
    switches: [],
    routes: { admin: "/admin/entities" },
    mount: [{ kind: "page", path: "app/admin/entities/page.tsx", export: "EntityResolutionAdminPage" }],
    privacy: { exports: false, deletes: false },
  },
  messages: entityResolutionMessages,
  options: entityResolutionOptionsSchema,
  migrations: { dir: resolveMigrationsDir(import.meta.url, "../migrations/") },
  health: checkEntityResolutionTables,
});

export {
  INITIAL_ADMIN_ACTION_STATE,
  MATCH_ACTIONS,
  MATCH_METHODS,
  type AdminActionErrorCode,
  type AdminActionState,
  type Entity,
  type EntityCard,
  type EntityJudge,
  type EntityResolutionErrorCode,
  type IngestOutcome,
  type IngestResult,
  type JudgeRequest,
  type JudgeVerdict,
  type MatchAction,
  type MatchLogEntry,
  type MatchMethod,
  type Observation,
  type ReviewItem,
  type RunReport,
  type SuspiciousEntity,
} from "./contract.js";
export {
  BUILT_IN_KEY_TYPES,
  CALLING_CODES,
  getNameTokens,
  getNameWords,
  KEY_TYPE_PATTERN,
  normaliseAddress,
  normaliseCustomKey,
  normaliseDomain,
  normaliseEmail,
  normaliseKey,
  normaliseName,
  normalisePhone,
  normaliseSocialHandle,
  normaliseTaxId,
  type BuiltInKeyType,
  type EntityKey,
  type NormaliseOptions,
  type RawKey,
} from "./keys.js";
export { entityResolutionMessages, getEntityResolutionErrorMessage, type EntityResolutionMessages } from "./messages/index.js";
export { entityResolutionOptionsSchema, type EntityResolutionOptions, type EntityResolutionOptionsInput } from "./options.js";
export { entities, entityResolutionSchema, matchLog, observationKeys, observations, observationTokens, platformKeys, rejectedPairs, reviewItems } from "./schema.js";
export {
  DEFAULT_GEO_SCALE,
  DEFAULT_WEIGHTS,
  getBigramSimilarity,
  getDistanceMeters,
  getNameSimilarity,
  scoreProfiles,
  type GeoPoint,
  type GeoScale,
  type MatchProfile,
  type MatchScore,
  type ScoreWeights,
} from "./score.js";
