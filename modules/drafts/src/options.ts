// The drafts options as `drafts({ ... })` takes them, validated with zod at config load.
import type { Err, ErrorCode, ModuleContext, Ok } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import type { Llm, TextRequest } from "@softure-ai/llm";
import { z } from "zod";
import { DRAFT_KIND_PATTERN, type Draft, type DraftContext } from "./contract.js";
import { workingDayCalendarSchema } from "./working-days.js";

/** What the module asks of the app's `createLlm` instance (`@softure-ai/llm`); a fake fits in tests. */
export type DraftsLlm = Pick<Llm, "generateText" | "generateStructured">;

/** `{ db, clock, config }` the hooks receive; `db` is the worker's database, not a transaction. */
export type DraftsHookContext = ModuleContext<Queryable>;

/** What the model is asked: the `system` and `prompt` of `@softure-ai/llm`. */
export interface DraftPrompt {
  readonly system?: string;
  readonly prompt: string;
}

/** What a kind's prompt builder gets: the subject and the context the app passed to `createDraft`. */
export interface DraftPromptInput {
  readonly kind: string;
  readonly subjectId: string;
  readonly context: DraftContext;
}

/** What a revision prompt builder gets: the first prompt's input, the current text and the person's feedback. */
export interface DraftRevisionInput extends DraftPromptInput {
  /** The prompt `buildPrompt` gives for this draft, so a revision can repeat the instructions. */
  readonly original: DraftPrompt;
  readonly title: string | null;
  readonly body: string;
  readonly feedback: string;
}

/**
 * Tools the model may call while it writes a draft: an AI SDK `ToolSet` (`tool({ ... })` with `execute`, or a
 * provider-defined tool such as a provider's web search), the `tools` of `@softure-ai/llm`.
 */
export type DraftTools = NonNullable<TextRequest["tools"]>;

/** The text a draft stores. */
export interface DraftText {
  readonly title?: string | null;
  readonly body: string;
}

/** A structured answer: the schema the model fills, and how its output becomes the draft's title and body. */
export interface DraftOutput<T> {
  readonly schema: z.ZodType<T>;
  readonly toDraft: (output: T) => DraftText;
}

/** One kind of draft the app's AI writes, e.g. `reply` or `follow-up`. */
export interface DraftKind<T = unknown> {
  /** The prompt of the first version. */
  readonly buildPrompt: (input: DraftPromptInput) => DraftPrompt | Promise<DraftPrompt>;
  /** The prompt of a revision; default the first prompt followed by the current draft and the feedback. */
  readonly buildRevisionPrompt?: (input: DraftRevisionInput) => DraftPrompt | Promise<DraftPrompt>;
  /** Asks for structured output (`generateStructured`); without it the answer is plain text, the draft's body. */
  readonly output?: DraftOutput<T>;
  /** Upper limit of output tokens per call; default the provider's. */
  readonly maxOutputTokens?: number;
  /**
   * Tools the model may call before it writes (fetch the recipient's website, search the web), for the first version
   * and for revisions: a tool set, or a builder that gets the subject and context. Without them no tools are sent.
   */
  readonly tools?: DraftTools | ((input: DraftPromptInput) => DraftTools | Promise<DraftTools>);
  /**
   * Upper limit of model calls (steps) per draft, a whole number of 1 or more; default 1. Set it above 1 with `tools`,
   * so the model reads the tools' results for `maxSteps - 1` steps before it answers.
   */
  readonly maxSteps?: number;
}

/** Keeps a kind's output type while the options take kinds of any output. */
export function defineDraftKind<T>(kind: DraftKind<T>): DraftKind<unknown> {
  // A kind only ever passes the output its own schema parsed to its own `toDraft`.
  return kind as DraftKind<unknown>;
}

/** What the send hook answers: sent (optionally with the app's id of what went out), or a failure code. */
export type DraftSendResult = Ok<{ readonly externalId?: string } | undefined> | DraftSendFailure;
/** A failed send. `retryable` sends again with the queue's backoff until the last attempt, which marks it failed. */
export type DraftSendFailure = Err<ErrorCode> & { readonly retryable?: boolean };

/** A send failure worth another attempt (a provider outage, a rate limit). */
export function retrySend<E extends ErrorCode>(error: E): DraftSendFailure {
  return { ok: false, error, retryable: true };
}

/** Sends an approved draft through the app's channel (mail, a post, a message). Runs in the `drafts.send` job. */
export type DraftSendHook = (draft: Draft, ctx: DraftsHookContext) => Promise<DraftSendResult>;
/** Tells the app a reminder is due (a follow-up to write, a person to notify). Runs in the `drafts.remind` job. */
export type DraftReminderHook = (draft: Draft, ctx: DraftsHookContext) => Promise<void>;

/** The role check of the inbox pages, actions and counts route, from `@softure-ai/auth/next`. */
export interface DraftsPanelGuard {
  readonly requireRole: (role: string) => Promise<unknown>;
  readonly authorizeRole: (role: string) => Promise<Ok<{ readonly id: string }> | Err<ErrorCode>>;
}

function isPanelGuard(value: unknown): value is DraftsPanelGuard {
  if (typeof value !== "object" || value === null) return false;
  const guard = value as Partial<Record<keyof DraftsPanelGuard, unknown>>;
  return typeof guard.requireRole === "function" && typeof guard.authorizeRole === "function";
}

function isLlm(value: unknown): value is DraftsLlm {
  if (typeof value !== "object" || value === null) return false;
  const llm = value as Partial<Record<keyof DraftsLlm, unknown>>;
  return typeof llm.generateText === "function" && typeof llm.generateStructured === "function";
}

const isFunction = (value: unknown) => typeof value === "function";

const kindSchema = z.strictObject({
  buildPrompt: z.custom<DraftKind["buildPrompt"]>(isFunction, "must be a function (input) => { system?, prompt }"),
  buildRevisionPrompt: z.custom<NonNullable<DraftKind["buildRevisionPrompt"]>>(isFunction, "must be a function").optional(),
  output: z
    .strictObject({
      schema: z.custom<z.ZodType>((value) => value instanceof z.ZodType, "must be a zod schema"),
      toDraft: z.custom<DraftOutput<unknown>["toDraft"]>(isFunction, "must be a function (output) => { title?, body }"),
    })
    .optional(),
  maxOutputTokens: z.number().int().min(1).optional(),
  tools: z
    .custom<NonNullable<DraftKind["tools"]>>(
      (value) => typeof value === "function" || (typeof value === "object" && value !== null && !Array.isArray(value)),
      "must be a tool set ({ name: tool({ ... }) }) or a function (input) => tool set",
    )
    .optional(),
  maxSteps: z.number().int().min(1).optional(),
});

export const draftsOptionsSchema = z.strictObject({
  /** The app's `createLlm(...)` instance from `@softure-ai/llm`. */
  llm: z.custom<DraftsLlm>(isLlm, "must be an @softure-ai/llm client (createLlm(...))"),
  /** The kinds the app's AI writes, by name: `{ reply: { buildPrompt }, "follow-up": { ... } }`. */
  kinds: z.record(z.string(), kindSchema).superRefine((kinds, context) => {
    const names = Object.keys(kinds);
    if (names.length === 0) context.addIssue({ code: "custom", message: "must name at least one kind" });
    for (const name of names.filter((candidate) => !DRAFT_KIND_PATTERN.test(candidate))) {
      context.addIssue({ code: "custom", path: [name], message: "a kind name must be lowercase letters, digits, _ and -, starting with a letter" });
    }
  }),
  /** Sends an approved draft; its answer marks the draft `sent` or `failed`. */
  onApproved: z.custom<DraftSendHook>(isFunction, "must be a function (draft, ctx) => Promise<ok() | err(code)>"),
  /** Called once per due reminder (`setDraftReminder`). */
  onReminderDue: z.custom<DraftReminderHook>(isFunction, "must be a function (draft, ctx) => Promise<void>").optional(),
  /** The calendar of "in N working days"; default Saturday and Sunday off, in the app's time zone. */
  workingDays: workingDayCalendarSchema.prefault({}),
  /** The auth role that may open the inbox, act on drafts and read the counts. */
  panelRole: z.string().min(1).default("admin"),
  panelGuard: z.custom<DraftsPanelGuard>(isPanelGuard, "must be { requireRole, authorizeRole } from @softure-ai/auth/next").optional(),
});

export type DraftsOptionsInput = z.input<typeof draftsOptionsSchema> & { readonly kinds: Readonly<Record<string, DraftKind<unknown>>> };
export type DraftsOptions = z.output<typeof draftsOptionsSchema>;
