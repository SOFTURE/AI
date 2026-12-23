// Drafts and their versions: create (generated or written by the app), revise through the model, edit, approve or
// reject. Every write locks the draft's row, checks it is still pending (and, when the caller says which version it
// saw, still that version), and appends a version in the same transaction. A new draft for a subject and kind
// supersedes the pending one under an advisory lock on the pair, and a partial unique index keeps one pending draft
// per pair in the database too.
import { err, ok, type Result } from "@softure-ai/core";
import { enqueueJob } from "@softure-ai/jobs/server";
import { and, count, desc, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import {
  DRAFT_KIND_PATTERN,
  DRAFT_STATUSES,
  MAX_ACTOR_ID_LENGTH,
  MAX_BODY_LENGTH,
  MAX_FEEDBACK_LENGTH,
  MAX_SUBJECT_ID_LENGTH,
  MAX_TITLE_LENGTH,
  type Draft,
  type DraftContext,
  type DraftCounts,
  type DraftRecord,
  type DraftsErrorCode,
  type DraftStatus,
  type DraftVersionSource,
} from "../contract.js";
import type { DraftKind } from "../options.js";
import { DRAFTS_SEND_QUEUE } from "../queues.js";
import { drafts, versions, type DraftRow } from "../schema.js";
import { buildDefaultRevisionPrompt, generateDraftText } from "./generate.js";
import { getDraftsOptions, type DraftsContext } from "./options.js";
import { findDraftRow, readDraftRecord, toDraft } from "./records.js";

/** The longest context a draft keeps, as JSON characters. */
export const MAX_CONTEXT_LENGTH = 200_000;

const actorIdSchema = z.string().min(1).max(MAX_ACTOR_ID_LENGTH);
const titleSchema = z.string().trim().max(MAX_TITLE_LENGTH).transform((title) => (title.length === 0 ? null : title));
const bodySchema = z.string().trim().min(1).max(MAX_BODY_LENGTH);
const contextSchema = z.record(z.string(), z.unknown()).refine(fitsContextLimit, `must be JSON of at most ${MAX_CONTEXT_LENGTH} characters`);
/** A patch may name any key; the size check runs on the merged context. */
const contextPatchSchema = z.record(z.string(), z.unknown());
const expectedVersionSchema = z.number().int().min(1);

const subjectSchema = z.strictObject({
  kind: z.string().regex(DRAFT_KIND_PATTERN),
  subjectId: z.string().min(1).max(MAX_SUBJECT_ID_LENGTH),
  context: contextSchema,
  actorId: actorIdSchema.optional(),
});

export interface CreateDraftInput {
  /** One of the kinds in `drafts({ kinds })`. */
  readonly kind: string;
  /** The app's entity the draft is about, e.g. a mail thread id; a pending draft for the same kind is superseded. */
  readonly subjectId: string;
  /** What the AI sees: JSON passed to the kind's prompt builder and kept with the draft for the reviewer. */
  readonly context: DraftContext;
  /** Who asked for the draft; leave out when the app drafts on its own. */
  readonly actorId?: string;
}

export interface AddDraftInput extends CreateDraftInput {
  readonly title?: string | null;
  readonly body: string;
}

/**
 * Generates a draft with the kind's prompt and stores it as pending, superseding the pending draft of the same kind
 * and subject. The model is called before anything is written: a failure (`llm.*`, `drafts.invalid_output`) leaves
 * the inbox as it was. `drafts.unknown_kind` for a kind the options lack, `drafts.invalid_input` for input out of
 * bounds. Database failures propagate.
 */
export async function createDraft(ctx: DraftsContext, input: CreateDraftInput): Promise<Result<DraftRecord, DraftsErrorCode>> {
  const parsed = subjectSchema.safeParse(input);
  if (!parsed.success) return err("drafts.invalid_input");
  const kind = findKind(ctx, parsed.data.kind);
  if (kind === undefined) return err("drafts.unknown_kind");
  const { llm } = getDraftsOptions(ctx.config);
  const promptInput = { kind: parsed.data.kind, subjectId: parsed.data.subjectId, context: parsed.data.context };
  const prompt = await kind.buildPrompt(promptInput);
  const text = await generateDraftText(llm, { kind, prompt, input: promptInput, attributes: { draftKind: parsed.data.kind } });
  if (!text.ok) return text;
  const record = await insertDraft(ctx, { ...parsed.data, source: "generated", title: text.value.title, body: text.value.body, model: text.value.model });
  return ok(record);
}

/**
 * Stores a draft the app wrote itself (a template, its own model call) as pending, superseding the pending draft of
 * the same kind and subject. Returns the stored draft with its first version, whose source is `added`.
 */
export async function addDraft(ctx: DraftsContext, input: AddDraftInput): Promise<Result<DraftRecord, "drafts.invalid_input" | "drafts.unknown_kind">> {
  const parsed = subjectSchema.extend({ title: titleSchema.nullable().optional(), body: bodySchema }).safeParse(input);
  if (!parsed.success) return err("drafts.invalid_input");
  if (findKind(ctx, parsed.data.kind) === undefined) return err("drafts.unknown_kind");
  const record = await insertDraft(ctx, { ...parsed.data, source: "added", title: parsed.data.title ?? null, model: null });
  return ok(record);
}

/**
 * Changes to a draft's context: each key replaces the context's key, and a key set to `null` is removed (a JSON merge
 * patch at the top level). Keys the patch does not name stay.
 */
export type DraftContextPatch = Readonly<Record<string, unknown>>;

export interface RequestRevisionInput {
  /** What to change, in the reviewer's words. */
  readonly feedback: string;
  readonly actorId: string;
  /** The version the reviewer saw; a newer one answers `drafts.conflict`. */
  readonly expectedVersion?: number;
  /**
   * Merged into the draft's context in the same write as the new version, so the context describes that version.
   * The prompt builders get the merged context. A failed or conflicting revision changes nothing.
   */
  readonly contextPatch?: DraftContextPatch;
}

/**
 * Asks the model for the next version from the current text and the feedback (the kind's `buildRevisionPrompt`, else
 * the first prompt followed by the draft and the request). The model is called outside the transaction; if the
 * draft changed meanwhile, the answer is dropped with `drafts.conflict`. `drafts.not_pending` for a decided or
 * superseded draft.
 */
export async function requestRevision(ctx: DraftsContext, draftId: string, input: RequestRevisionInput): Promise<Result<DraftRecord, DraftsErrorCode>> {
  const parsed = z
    .strictObject({
      feedback: z.string().trim().min(1).max(MAX_FEEDBACK_LENGTH),
      actorId: actorIdSchema,
      expectedVersion: expectedVersionSchema.optional(),
      contextPatch: contextPatchSchema.optional(),
    })
    .safeParse(input);
  if (!parsed.success) return err("drafts.invalid_input");
  const row = await findDraftRow(ctx.db, draftId);
  if (row === undefined) return err("drafts.not_found");
  const checked = checkWritable(row, parsed.data.expectedVersion);
  if (!checked.ok) return checked;
  const kind = findKind(ctx, row.kind);
  if (kind === undefined) return err("drafts.unknown_kind");
  const context = parsed.data.contextPatch === undefined ? row.context : mergeContext(row.context, parsed.data.contextPatch);
  if (!fitsContextLimit(context)) return err("drafts.invalid_input");

  const promptInput = { kind: row.kind, subjectId: row.subjectId, context };
  const original = await kind.buildPrompt(promptInput);
  const revisionInput = { ...promptInput, original, title: row.title, body: row.body, feedback: parsed.data.feedback };
  const prompt = await (kind.buildRevisionPrompt ?? buildDefaultRevisionPrompt)(revisionInput);
  const text = await generateDraftText(getDraftsOptions(ctx.config).llm, { kind, prompt, input: promptInput, attributes: { draftKind: row.kind } });
  if (!text.ok) return text;

  return appendVersion(
    ctx,
    row.id,
    row.version,
    { source: "revised", title: text.value.title, body: text.value.body, feedback: parsed.data.feedback, actorId: parsed.data.actorId, model: text.value.model },
    parsed.data.contextPatch,
  );
}

export interface EditDraftInput {
  /** The new subject line; null or empty removes it, leaving it out keeps the current one. */
  readonly title?: string | null;
  readonly body: string;
  readonly actorId: string;
  readonly expectedVersion?: number;
  /** Merged into the draft's context in the same write as the edit (see `RequestRevisionInput.contextPatch`). */
  readonly contextPatch?: DraftContextPatch;
}

/**
 * Stores a person's own change as the next version. An unchanged title and body stores no version: it answers the
 * draft, after merging `contextPatch` when one is given.
 */
export async function editDraft(ctx: DraftsContext, draftId: string, input: EditDraftInput): Promise<Result<DraftRecord, DraftsErrorCode>> {
  const parsed = z
    .strictObject({
      title: titleSchema.nullable().optional(),
      body: bodySchema,
      actorId: actorIdSchema,
      expectedVersion: expectedVersionSchema.optional(),
      contextPatch: contextPatchSchema.optional(),
    })
    .safeParse(input);
  if (!parsed.success) return err("drafts.invalid_input");
  const row = await findDraftRow(ctx.db, draftId);
  if (row === undefined) return err("drafts.not_found");
  const title = parsed.data.title === undefined ? row.title : parsed.data.title;
  const { expectedVersion, contextPatch } = parsed.data;
  if (title === row.title && parsed.data.body === row.body) {
    if (contextPatch !== undefined) return patchContext(ctx, row.id, { patch: contextPatch, expectedVersion });
    const checked = checkWritable(row, expectedVersion);
    return checked.ok ? ok(await readDraftRecord(ctx.db, row)) : checked;
  }
  return appendVersion(
    ctx,
    row.id,
    expectedVersion ?? null,
    { source: "edited", title, body: parsed.data.body, feedback: null, actorId: parsed.data.actorId, model: null },
    contextPatch,
  );
}

export interface UpdateDraftContextInput {
  /** See `DraftContextPatch`: keys replace, `null` removes. */
  readonly patch: DraftContextPatch;
  /** The version the note is about; a newer one answers `drafts.conflict`. */
  readonly expectedVersion?: number;
}

/**
 * Patches the context of a pending draft under its row lock, e.g. a change the owner asked for that a job will run
 * later through `requestRevision`. It adds no version, so a reviewer's `expectedVersion` stays valid.
 * `drafts.invalid_input` when the merged context is over `MAX_CONTEXT_LENGTH`.
 */
export async function updateDraftContext(ctx: DraftsContext, draftId: string, input: UpdateDraftContextInput): Promise<Result<DraftRecord, DraftsErrorCode>> {
  const parsed = z.strictObject({ patch: contextPatchSchema, expectedVersion: expectedVersionSchema.optional() }).safeParse(input);
  if (!parsed.success) return err("drafts.invalid_input");
  return patchContext(ctx, draftId, parsed.data);
}

export interface ApproveDraftInput {
  readonly actorId: string;
  /** When the draft goes out; default at once. A time in the past also sends at once. */
  readonly sendAt?: Date;
  readonly expectedVersion?: number;
}

/**
 * Approves a pending draft and enqueues its send (`drafts.send`, due at `sendAt`) in the same transaction, so a
 * rolled-back caller sends nothing. The app's `onApproved` then sends it and the draft ends `sent` or `failed`.
 */
export async function approveDraft(ctx: DraftsContext, draftId: string, input: ApproveDraftInput): Promise<Result<Draft, DraftsErrorCode>> {
  const parsed = z
    .strictObject({ actorId: actorIdSchema, sendAt: z.date().refine((date) => !Number.isNaN(date.getTime())).optional(), expectedVersion: z.number().int().min(1).optional() })
    .safeParse(input);
  if (!parsed.success) return err("drafts.invalid_input");
  const now = ctx.clock.now();
  return ctx.db.transaction(async (tx): Promise<Result<Draft, DraftsErrorCode>> => {
    const row = await findDraftRow(tx, draftId, true);
    if (row === undefined) return err("drafts.not_found");
    const checked = checkWritable(row, parsed.data.expectedVersion);
    if (!checked.ok) return checked;
    const sendAt = parsed.data.sendAt !== undefined && parsed.data.sendAt.getTime() > now.getTime() ? parsed.data.sendAt : null;
    const [updated] = await tx
      .update(drafts)
      .set({ status: "approved", decidedBy: parsed.data.actorId, decidedAt: now, sendAt, updatedAt: now })
      .where(eq(drafts.id, row.id))
      .returning();
    await enqueueJob({ ...ctx, db: tx }, { queue: DRAFTS_SEND_QUEUE, payload: { draftId: row.id }, runAt: sendAt ?? now, dedupKey: row.id, origin: "drafts" });
    return ok(toDraft(requireRow(updated, row.id)));
  });
}

/** Rejects a pending draft: it stays in the history and never goes out. */
export async function rejectDraft(ctx: DraftsContext, draftId: string, input: { readonly actorId: string; readonly expectedVersion?: number }): Promise<Result<Draft, DraftsErrorCode>> {
  const parsed = z.strictObject({ actorId: actorIdSchema, expectedVersion: z.number().int().min(1).optional() }).safeParse(input);
  if (!parsed.success) return err("drafts.invalid_input");
  const now = ctx.clock.now();
  return ctx.db.transaction(async (tx): Promise<Result<Draft, DraftsErrorCode>> => {
    const row = await findDraftRow(tx, draftId, true);
    if (row === undefined) return err("drafts.not_found");
    const checked = checkWritable(row, parsed.data.expectedVersion);
    if (!checked.ok) return checked;
    const [updated] = await tx
      .update(drafts)
      .set({ status: "rejected", decidedBy: parsed.data.actorId, decidedAt: now, remindAt: null, updatedAt: now })
      .where(eq(drafts.id, row.id))
      .returning();
    return ok(toDraft(requireRow(updated, row.id)));
  });
}

/** The draft with every version, oldest first; null for an unknown id. */
export async function getDraft(ctx: Pick<DraftsContext, "db">, draftId: string): Promise<DraftRecord | null> {
  const row = await findDraftRow(ctx.db, draftId);
  return row === undefined ? null : readDraftRecord(ctx.db, row);
}

export interface ListDraftsOptions {
  /** Default `pending`; `"all"` for every status. */
  readonly status?: DraftStatus | "all";
  readonly kind?: string;
  readonly subjectId?: string;
  /** Default 50, at most 500. */
  readonly limit?: number;
}

/** Drafts newest first, without their versions. */
export async function listDrafts(ctx: Pick<DraftsContext, "db">, options: ListDraftsOptions = {}): Promise<Draft[]> {
  const limit = Math.min(Math.max(Math.trunc(options.limit ?? 50), 1), 500);
  const status = options.status ?? "pending";
  const conditions: SQL[] = [];
  if (status !== "all" && (DRAFT_STATUSES as readonly string[]).includes(status)) conditions.push(eq(drafts.status, status));
  if (options.kind !== undefined) conditions.push(eq(drafts.kind, options.kind));
  if (options.subjectId !== undefined) conditions.push(eq(drafts.subjectId, options.subjectId));
  const rows = await ctx.db
    .select()
    .from(drafts)
    .where(and(...conditions))
    .orderBy(desc(drafts.createdAt), desc(drafts.id))
    .limit(limit);
  return rows.map(toDraft);
}

export interface DeleteDraftsInput {
  /** The app's entity whose drafts go, e.g. a mail thread id of a person who asked to be forgotten. */
  readonly subjectId: string;
  /** Only drafts of this kind; leave out for every kind. */
  readonly kind?: string;
}

/**
 * Deletes every draft of a subject (of one kind, when given), in every status, with all its versions, in one
 * statement. A queued send of a deleted draft is skipped. Answers how many drafts were deleted;
 * `drafts.invalid_input` for a subject or kind out of bounds.
 */
export async function deleteDrafts(ctx: Pick<DraftsContext, "db">, input: DeleteDraftsInput): Promise<Result<{ readonly deletedDrafts: number }, "drafts.invalid_input">> {
  const parsed = z.strictObject({ subjectId: z.string().min(1).max(MAX_SUBJECT_ID_LENGTH), kind: z.string().regex(DRAFT_KIND_PATTERN).optional() }).safeParse(input);
  if (!parsed.success) return err("drafts.invalid_input");
  const conditions: SQL[] = [eq(drafts.subjectId, parsed.data.subjectId)];
  if (parsed.data.kind !== undefined) conditions.push(eq(drafts.kind, parsed.data.kind));
  // Versions go with their draft (ON DELETE CASCADE); a draft another one superseded keeps a null link.
  const deleted = await ctx.db.delete(drafts).where(and(...conditions)).returning({ id: drafts.id });
  return ok({ deletedDrafts: deleted.length });
}

/** Pending drafts, all together and per kind (kinds with none are left out). */
export async function countPendingDrafts(ctx: Pick<DraftsContext, "db">): Promise<DraftCounts> {
  const rows = await ctx.db.select({ kind: drafts.kind, count: count() }).from(drafts).where(eq(drafts.status, "pending")).groupBy(drafts.kind).orderBy(drafts.kind);
  const byKind = Object.fromEntries(rows.map((row) => [row.kind, Number(row.count)]));
  return { total: rows.reduce((sum, row) => sum + Number(row.count), 0), byKind };
}

interface NewVersion {
  readonly source: DraftVersionSource;
  readonly title: string | null;
  readonly body: string;
  readonly feedback: string | null;
  readonly actorId: string | null;
  readonly model: string | null;
}

interface NewDraft {
  /** `generated` for the model's first answer, `added` for the app's own text. */
  readonly source: Extract<DraftVersionSource, "generated" | "added">;
  readonly kind: string;
  readonly subjectId: string;
  readonly context: DraftContext;
  readonly actorId?: string | undefined;
  readonly title: string | null;
  readonly body: string;
  readonly model: string | null;
}

async function insertDraft(ctx: DraftsContext, input: NewDraft): Promise<DraftRecord> {
  const now = ctx.clock.now();
  return ctx.db.transaction(async (tx) => {
    // Serializes writers of one subject and kind, so the supersede below never races another insert.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`drafts:${input.kind}:${input.subjectId}`}, 0))`);
    const [previous] = await tx
      .select({ id: drafts.id })
      .from(drafts)
      .where(and(eq(drafts.kind, input.kind), eq(drafts.subjectId, input.subjectId), eq(drafts.status, "pending")))
      .for("update");
    if (previous !== undefined) {
      await tx.update(drafts).set({ status: "superseded", decidedAt: now, remindAt: null, updatedAt: now }).where(eq(drafts.id, previous.id));
    }
    const [row] = await tx
      .insert(drafts)
      .values({
        kind: input.kind,
        subjectId: input.subjectId,
        context: { ...input.context },
        title: input.title,
        body: input.body,
        status: "pending",
        version: 1,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    const inserted = requireRow(row, "new");
    if (previous !== undefined) await tx.update(drafts).set({ supersededBy: inserted.id }).where(eq(drafts.id, previous.id));
    await tx.insert(versions).values({
      draftId: inserted.id,
      version: 1,
      source: input.source,
      title: input.title,
      body: input.body,
      feedback: null,
      actorId: input.actorId ?? null,
      model: input.model,
      createdAt: now,
    });
    return readDraftRecord(tx, inserted);
  });
}

/**
 * Locks the draft, checks it is pending and at `expectedVersion` (when given), then appends `next` and merges
 * `contextPatch` into the locked row's context.
 */
async function appendVersion(
  ctx: DraftsContext,
  draftId: string,
  expectedVersion: number | null,
  next: NewVersion,
  contextPatch: DraftContextPatch | undefined,
): Promise<Result<DraftRecord, DraftsErrorCode>> {
  const now = ctx.clock.now();
  return ctx.db.transaction(async (tx): Promise<Result<DraftRecord, DraftsErrorCode>> => {
    const row = await findDraftRow(tx, draftId, true);
    if (row === undefined) return err("drafts.not_found");
    const checked = checkWritable(row, expectedVersion ?? undefined);
    if (!checked.ok) return checked;
    const context = contextPatch === undefined ? row.context : mergeContext(row.context, contextPatch);
    if (!fitsContextLimit(context)) return err("drafts.invalid_input");
    const version = row.version + 1;
    await tx.insert(versions).values({ draftId: row.id, version, ...next, createdAt: now });
    const [updated] = await tx
      .update(drafts)
      .set({ title: next.title, body: next.body, version, context, updatedAt: now })
      .where(eq(drafts.id, row.id))
      .returning();
    return ok(await readDraftRecord(tx, requireRow(updated, row.id)));
  });
}

/** Locks the draft, checks it is pending and at `expectedVersion` (when given), then merges `patch` into its context. */
async function patchContext(
  ctx: DraftsContext,
  draftId: string,
  input: { readonly patch: DraftContextPatch; readonly expectedVersion?: number | undefined },
): Promise<Result<DraftRecord, DraftsErrorCode>> {
  const now = ctx.clock.now();
  return ctx.db.transaction(async (tx): Promise<Result<DraftRecord, DraftsErrorCode>> => {
    const row = await findDraftRow(tx, draftId, true);
    if (row === undefined) return err("drafts.not_found");
    const checked = checkWritable(row, input.expectedVersion);
    if (!checked.ok) return checked;
    const context = mergeContext(row.context, input.patch);
    if (!fitsContextLimit(context)) return err("drafts.invalid_input");
    const [updated] = await tx.update(drafts).set({ context, updatedAt: now }).where(eq(drafts.id, row.id)).returning();
    return ok(await readDraftRecord(tx, requireRow(updated, row.id)));
  });
}

/** The context with `patch` applied: its keys replace, a `null` value removes the key. */
function mergeContext(context: DraftContext, patch: DraftContextPatch): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...context };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete merged[key];
    else merged[key] = value;
  }
  return merged;
}

function fitsContextLimit(context: DraftContext): boolean {
  const json = JSON.stringify(context) as string | undefined;
  return json !== undefined && json.length <= MAX_CONTEXT_LENGTH;
}

function checkWritable(row: DraftRow, expectedVersion: number | undefined): Result<undefined, "drafts.not_pending" | "drafts.conflict"> {
  if (row.status !== "pending") return err("drafts.not_pending");
  if (expectedVersion !== undefined && expectedVersion !== row.version) return err("drafts.conflict");
  return ok();
}

function findKind(ctx: DraftsContext, name: string): DraftKind<unknown> | undefined {
  const { kinds } = getDraftsOptions(ctx.config);
  return Object.hasOwn(kinds, name) ? kinds[name] : undefined;
}

function requireRow(row: DraftRow | undefined, id: string): DraftRow {
  // The row was locked (or inserted) in this transaction, so the write always returns it.
  if (row === undefined) throw new Error(`@softure-ai/drafts: the draft "${id}" vanished inside its own transaction`);
  return row;
}
