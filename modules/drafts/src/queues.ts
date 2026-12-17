// The jobs queues the module uses. An app defines them in `jobs({ queues, schedules })` with `draftsJobQueues` and
// `draftsJobSchedules` from `@softure-ai/drafts/jobs`.

/** One send per approved draft, due at its `sendAt`; the app's hook does the sending. */
export const DRAFTS_SEND_QUEUE = "drafts.send";
/** Calls the app's reminder hook for every draft whose reminder is due. */
export const DRAFTS_REMIND_QUEUE = "drafts.remind";
