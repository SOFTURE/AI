// Server functions of @softure-ai/drafts. Every function receives `{ db, clock, config }` and never reads request
// scope; `next/*` imports are not allowed here (ESLint `no-restricted-imports`).
export {
  addDraft,
  approveDraft,
  countPendingDrafts,
  createDraft,
  deleteDrafts,
  editDraft,
  getDraft,
  listDrafts,
  MAX_CONTEXT_LENGTH,
  rejectDraft,
  requestRevision,
  updateDraftContext,
  type AddDraftInput,
  type ApproveDraftInput,
  type CreateDraftInput,
  type DeleteDraftsInput,
  type DraftContextPatch,
  type EditDraftInput,
  type ListDraftsOptions,
  type RequestRevisionInput,
  type UpdateDraftContextInput,
} from "./drafts.js";
export { buildDefaultRevisionPrompt } from "./generate.js";
export { checkDraftsTable } from "./health.js";
export { getDraftsMessages, getDraftsModule, getDraftsOptions, getDraftsRoutes, getWorkingDayCalendar, type DraftsContext } from "./options.js";
export { clearUserFromDrafts, draftsPrivacyContributor } from "./privacy.js";
export { clearDraftReminder, remindDueDrafts, setDraftReminder, type DraftReminderInput, type RemindSummary } from "./reminders.js";
export { SEND_THREW_CODE, sendApprovedDraft, type SendOutcome } from "./send.js";
export { DRAFTS_REMIND_QUEUE, DRAFTS_SEND_QUEUE } from "../queues.js";
