// Result types and error codes of the entity resolution module. No user-facing copy here: an app translates codes
// through `messages` (docs/02-module-standard.md §6).
import type { EntityKey } from "./keys.js";
import type { GeoPoint } from "./score.js";

export type EntityResolutionErrorCode =
  | "entity-resolution.not_found"
  | "entity-resolution.already_undone"
  | "entity-resolution.not_undoable"
  | "entity-resolution.review_closed"
  | "entity-resolution.invalid_observation"
  | "entity-resolution.invalid_key";

/** What the ledger records. */
export const MATCH_ACTIONS = ["attach", "merge", "split", "undo", "reject", "review", "recheck"] as const;
export type MatchAction = (typeof MATCH_ACTIONS)[number];

/** Who or what decided: a shared hard key, the rule score, the AI judge, a person, or a resplit. */
export const MATCH_METHODS = ["hard_key", "rule", "ai", "human", "split"] as const;
export type MatchMethod = (typeof MATCH_METHODS)[number];

/** One ledger row. */
export interface MatchLogEntry {
  readonly id: string;
  readonly action: MatchAction;
  readonly method: MatchMethod;
  /** The entity acted on: the one attached to, the survivor of a merge, the one split. */
  readonly entityId: string;
  /** The other side: the absorbed entity of a merge, the other one of a pair. */
  readonly otherEntityId: string | null;
  readonly observationId: string | null;
  readonly score: number | null;
  readonly reason: string | null;
  readonly actor: string | null;
  readonly createdAt: Date;
  /** When an undo reverted this row; `null` while it stands. */
  readonly undoneAt: Date | null;
}

/** An observation as stored. */
export interface Observation {
  readonly id: string;
  readonly source: string;
  readonly externalId: string;
  readonly entityId: string;
  readonly name: string | null;
  readonly address: string | null;
  readonly point: GeoPoint | null;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly keys: readonly EntityKey[];
  readonly observedAt: Date;
}

/** An entity and everything known about it. */
export interface Entity {
  readonly id: string;
  readonly name: string | null;
  readonly status: "active" | "merged";
  /** The entity this one was merged into; `null` while active. */
  readonly mergedInto: string | null;
  readonly observations: readonly Observation[];
  readonly createdAt: Date;
}

/** The side of a pair the judge and the review queue see. */
export interface EntityCard {
  readonly entityId: string;
  readonly names: readonly string[];
  readonly addresses: readonly string[];
  readonly keys: readonly EntityKey[];
  readonly sources: readonly string[];
  readonly points: readonly GeoPoint[];
}

/** What the judge answers for a pair in the review band. */
export interface JudgeVerdict {
  readonly verdict: "yes" | "no" | "unsure";
  /** One or two sentences, stored in the ledger or the review item. */
  readonly reason: string;
}

export interface JudgeRequest {
  readonly left: EntityCard;
  readonly right: EntityCard;
  /** The rule score that put the pair in the review band. */
  readonly score: number;
}

/**
 * Decides whether two entities are the same real thing. A throw or a rejected promise counts as `unsure`.
 * `createLlmJudge` builds one on `@softure-ai/llm`.
 */
export type EntityJudge = (request: JudgeRequest) => Promise<JudgeVerdict>;

/** An open question in the review queue. */
export interface ReviewItem {
  readonly id: string;
  readonly left: EntityCard;
  readonly right: EntityCard;
  readonly score: number;
  /** Why it waits for a person: the judge's reason, `judge_limit`, `judge_failed` or `no_judge`. */
  readonly reason: string;
  readonly createdAt: Date;
}

/** An entity whose hard keys disagree too much to be one real thing. */
export interface SuspiciousEntity {
  readonly entityId: string;
  readonly name: string | null;
  readonly keyType: string;
  readonly distinctValues: number;
  readonly observations: number;
}

/** What happened to one observation in `ingestObservations`. */
export type IngestOutcome =
  | { readonly kind: "attached"; readonly entityId: string; readonly method: "hard_key" | "rule"; readonly score: number | null; readonly logId: string }
  | { readonly kind: "created"; readonly entityId: string }
  | { readonly kind: "updated"; readonly entityId: string };

export interface IngestResult {
  readonly observationId: string;
  readonly outcome: IngestOutcome;
  /** Keys the extractor returned that did not normalise, as given. */
  readonly droppedKeys: readonly { readonly type: string; readonly value: string }[];
}

/** Counts of one run (`ingestObservations`, `runDedupe`, `resplitEntity`). */
export interface RunReport {
  readonly merged: number;
  readonly queuedForReview: number;
  readonly rejected: number;
  readonly judgeCalls: number;
}

/** Error codes an admin action answers: the module's, a missing role, or an unexpected failure. */
export type AdminActionErrorCode = EntityResolutionErrorCode | "auth.forbidden" | "core.unexpected" | "core.database_failed";

/** What an admin action (accept, reject, undo) returns to its form. */
export type AdminActionState = { readonly status: "idle" } | { readonly status: "done" } | { readonly status: "error"; readonly error: AdminActionErrorCode };

export const INITIAL_ADMIN_ACTION_STATE: AdminActionState = { status: "idle" };
