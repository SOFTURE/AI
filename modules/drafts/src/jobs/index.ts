// The jobs side of @softure-ai/drafts: the send and reminder handlers for the worker, and the queues and the schedule
// for `jobs({ ... })`.
import { err, ok } from "@softure-ai/core";
import { defineJobHandler, failJob, type JobHandlers, type JobSchedulesInput, type JobsOptionsInput } from "@softure-ai/jobs";
import { z } from "zod";
import { DRAFTS_REMIND_QUEUE, DRAFTS_SEND_QUEUE } from "../queues.js";
import { remindDueDrafts } from "../server/reminders.js";
import { sendApprovedDraft } from "../server/send.js";

/** Handlers for the worker: `handlers: { ...appHandlers, ...draftsJobHandlers }`. */
export const draftsJobHandlers = {
  /**
   * Sends one approved draft through the app's `onApproved`. A retryable failure (or a throw) retries with the queue's
   * backoff; the last attempt, or a final failure, marks the draft `failed` and fails the job with its code.
   */
  [DRAFTS_SEND_QUEUE]: defineJobHandler({
    payload: z.object({ draftId: z.string() }),
    run: async ({ draftId }, ctx) => {
      const outcome = await sendApprovedDraft(ctx, draftId, { isLastAttempt: ctx.job.attempts >= ctx.job.maxAttempts });
      switch (outcome.kind) {
        case "sent":
        case "skipped":
          return ok();
        case "retry":
          return err(outcome.code);
        case "failed":
          return failJob(outcome.code, { expected: true });
      }
    },
  }),
  /** Hands due reminders to the app's `onReminderDue`. */
  [DRAFTS_REMIND_QUEUE]: defineJobHandler({
    payload: z.object({}),
    run: async (_payload, ctx) => {
      await remindDueDrafts(ctx);
      return ok();
    },
  }),
} satisfies JobHandlers;

/** The queues for `jobs({ queues: { ...draftsJobQueues } })`: a send retries for about a day before the draft fails. */
export const draftsJobQueues = {
  [DRAFTS_SEND_QUEUE]: { maxAttempts: 10, backoff: { baseSeconds: 30, maxSeconds: 3 * 60 * 60 }, concurrency: 2 },
  [DRAFTS_REMIND_QUEUE]: { maxAttempts: 3 },
} satisfies NonNullable<JobsOptionsInput["queues"]>;

/** The schedule for `jobs({ schedules: { ...draftsJobSchedules } })`: due reminders every five minutes. */
export const draftsJobSchedules = {
  [DRAFTS_REMIND_QUEUE]: { every: "5m" },
} satisfies JobSchedulesInput;

export { DRAFTS_REMIND_QUEUE, DRAFTS_SEND_QUEUE } from "../queues.js";
