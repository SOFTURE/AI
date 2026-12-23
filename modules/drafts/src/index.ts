// Public API of @softure-ai/drafts: the module factory for softure.config.ts, kinds, types and messages. The draft
// functions are in `@softure-ai/drafts/server`, the send and reminder jobs in `/jobs`, the pages, actions and counts
// route in `/next`, the inbox, draft view and counts hook in `/ui`.
import { defineModule, resolveMigrationsDir } from "@softure-ai/core";
import { draftsMessages } from "./messages/index.js";
import { draftsOptionsSchema } from "./options.js";
import { checkDraftsTable } from "./server/health.js";
import { draftsPrivacyContributor } from "./server/privacy.js";

export const MODULE_ID = "drafts";

/**
 * Enables drafts in `softure.config.ts`:
 * `drafts({ llm, kinds: { reply: { buildPrompt } }, onApproved: (draft) => sendReply(draft) })`.
 * Needs `jobs` (sends run on the `drafts.send` queue, reminders on `drafts.remind`).
 */
export const drafts = defineModule({
  manifest: {
    id: MODULE_ID,
    version: "0.4.0",
    runtimes: ["node", "workers"],
    dependsOn: { jobs: "^0.1.21" },
    dbSchema: "drafts",
    tables: ["drafts", "versions"],
    env: [],
    switches: [],
    routes: { inbox: "/drafts", counts: "/api/softure/drafts/counts" },
    mount: [
      { kind: "page", path: "app/drafts/page.tsx", export: "DraftsPage" },
      { kind: "page", path: "app/drafts/[id]/page.tsx", export: "DraftPage" },
      { kind: "route-handler", path: "app/api/softure/drafts/counts/route.ts", export: "draftCountsRoute" },
    ],
    privacy: { exports: false, deletes: true },
  },
  messages: draftsMessages,
  options: draftsOptionsSchema,
  migrations: { dir: resolveMigrationsDir(import.meta.url, "../migrations/") },
  health: checkDraftsTable,
  privacy: draftsPrivacyContributor,
});

export {
  DRAFT_KIND_PATTERN,
  DRAFT_STATUSES,
  DRAFT_VERSION_SOURCES,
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
  type DraftVersion,
  type DraftVersionSource,
} from "./contract.js";
export { draftsMessages, getDraftsErrorMessage, getKindLabel, type DraftsMessages } from "./messages/index.js";
export {
  defineDraftKind,
  draftsOptionsSchema,
  retrySend,
  type DraftKind,
  type DraftOutput,
  type DraftPrompt,
  type DraftPromptInput,
  type DraftReminderHook,
  type DraftRevisionInput,
  type DraftSendFailure,
  type DraftSendHook,
  type DraftSendResult,
  type DraftTools,
  type DraftsHookContext,
  type DraftsLlm,
  type DraftsOptions,
  type DraftsOptionsInput,
  type DraftsPanelGuard,
  type DraftText,
} from "./options.js";
export { addWorkingDays, isWorkingDay, MAX_WORKING_DAYS, workingDayCalendarSchema, type WorkingDayCalendar, type WorkingDayCalendarInput } from "./working-days.js";
export { drafts as draftsTable, versions as draftVersionsTable } from "./schema.js";
