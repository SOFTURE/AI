// Result types and error codes of the drafts module. No user-facing copy here: the UI translates codes through
// `messages` (docs/02-module-standard.md §6).

/** Where a draft is: waiting for a person, decided, replaced by a newer draft, or out (or not) through the app. */
export const DRAFT_STATUSES = ["pending", "approved", "rejected", "superseded", "sent", "failed"] as const;
export type DraftStatus = (typeof DRAFT_STATUSES)[number];

/**
 * How a version came about: the first AI answer, the app's own text (`addDraft`), an AI answer to a person's
 * feedback, or a person's own edit.
 */
export const DRAFT_VERSION_SOURCES = ["generated", "added", "revised", "edited"] as const;
export type DraftVersionSource = (typeof DRAFT_VERSION_SOURCES)[number];

/** A kind name: lowercase letters, digits, `_` and `-`, starting with a letter, up to 40 characters. */
export const DRAFT_KIND_PATTERN = /^[a-z][a-z0-9_-]{0,39}$/;
export const MAX_SUBJECT_ID_LENGTH = 200;
export const MAX_TITLE_LENGTH = 500;
export const MAX_BODY_LENGTH = 100_000;
export const MAX_FEEDBACK_LENGTH = 4000;
export const MAX_ACTOR_ID_LENGTH = 200;
export const MAX_ERROR_CODE_LENGTH = 200;
export const MAX_EXTERNAL_ID_LENGTH = 500;

export type DraftsErrorCode =
  | "drafts.invalid_input"
  | "drafts.unknown_kind"
  | "drafts.not_found"
  /** The draft is no longer pending (approved, rejected, superseded, sent or failed). */
  | "drafts.not_pending"
  /** The draft changed since the caller read it (`expectedVersion`). */
  | "drafts.conflict"
  /** The model's answer did not fit the kind (`toDraft` gave an empty or too long body). */
  | "drafts.invalid_output"
  /** The caller may not act on drafts (no panel guard, or not the panel role). */
  | "drafts.forbidden"
  | "llm.unavailable"
  | "llm.invalid_output"
  | "llm.output_truncated"
  | "llm.timeout";

/**
 * JSON the AI saw: what the app passed as `context` when the draft was made, patched by later revisions, edits and
 * `updateDraftContext`, so it describes the current version.
 */
export type DraftContext = Readonly<Record<string, unknown>>;

/** One version of a draft, oldest first in `DraftRecord.versions`. */
export interface DraftVersion {
  readonly version: number;
  readonly source: DraftVersionSource;
  readonly title: string | null;
  readonly body: string;
  /** The change a person asked for; set on `revised` versions only. */
  readonly feedback: string | null;
  /** Who asked for it; null for a draft the app generated on its own. */
  readonly actorId: string | null;
  /** The model that wrote it; null for a person's edit or a draft the app wrote itself. */
  readonly model: string | null;
  readonly createdAt: Date;
}

/** One draft with its newest title and body. */
export interface Draft {
  readonly id: string;
  readonly kind: string;
  readonly subjectId: string;
  readonly context: DraftContext;
  readonly title: string | null;
  readonly body: string;
  readonly status: DraftStatus;
  /** The newest version's number. */
  readonly version: number;
  /** When an approved draft goes out; null for at once. */
  readonly sendAt: Date | null;
  readonly remindAt: Date | null;
  /** Why the send failed (status `failed`). */
  readonly errorCode: string | null;
  /** What the app's send returned (status `sent`), e.g. the sent message's id. */
  readonly externalId: string | null;
  /** Who approved or rejected it. */
  readonly decidedBy: string | null;
  readonly decidedAt: Date | null;
  readonly sentAt: Date | null;
  /** The draft that replaced it (status `superseded`). */
  readonly supersededBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** A draft with every version, oldest first. */
export interface DraftRecord extends Draft {
  readonly versions: readonly DraftVersion[];
}

/** Pending drafts, all together and per kind, for an inbox header or a nav badge. */
export interface DraftCounts {
  readonly total: number;
  readonly byKind: Readonly<Record<string, number>>;
}
