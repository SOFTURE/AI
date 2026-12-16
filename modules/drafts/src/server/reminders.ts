// Reminders on drafts: "remind me in 3 working days" sets `remind_at`; the `drafts.remind` job hands every due one
// to the app's `onReminderDue` once and clears it.
import { err, errorLogLabel, ok, type Result } from "@softure-ai/core";
import { and, asc, eq, isNotNull, isNull, lte } from "drizzle-orm";
import { z } from "zod";
import { MAX_WORKING_DAYS, addWorkingDays } from "../working-days.js";
import { drafts } from "../schema.js";
import { getDraftsOptions, getWorkingDayCalendar, type DraftsContext } from "./options.js";
import { findDraftRow, isDraftId, toDraft } from "./records.js";

const REMIND_BATCH = 50;

/** When a reminder is due: at an instant, or after a number of working days of the module's calendar. */
export type DraftReminderInput = { readonly at: Date } | { readonly workingDays: number };

const reminderSchema = z.union([
  z.strictObject({ at: z.date().refine((date) => !Number.isNaN(date.getTime()), "must be a valid date") }),
  z.strictObject({ workingDays: z.number().int().min(1).max(MAX_WORKING_DAYS) }),
]);

/**
 * Sets (or moves) the draft's reminder; a draft has at most one. Returns when it is due. Works on a draft in any
 * status, so a sent draft can wait for an answer: `setDraftReminder(ctx, id, { workingDays: 3 })`.
 */
export async function setDraftReminder(ctx: DraftsContext, draftId: string, input: DraftReminderInput): Promise<Result<Date, "drafts.invalid_input" | "drafts.not_found">> {
  const parsed = reminderSchema.safeParse(input);
  if (!parsed.success) return err("drafts.invalid_input");
  const now = ctx.clock.now();
  const remindAt = "at" in parsed.data ? parsed.data.at : addWorkingDays(now, parsed.data.workingDays, getWorkingDayCalendar(ctx.config));
  if (!isDraftId(draftId)) return err("drafts.not_found");
  const updated = await ctx.db.update(drafts).set({ remindAt, updatedAt: now }).where(eq(drafts.id, draftId)).returning({ id: drafts.id });
  return updated.length > 0 ? ok(remindAt) : err("drafts.not_found");
}

/** Removes the draft's reminder; false when the draft had none or does not exist. */
export async function clearDraftReminder(ctx: DraftsContext, draftId: string): Promise<boolean> {
  const row = await findDraftRow(ctx.db, draftId);
  if (row === undefined || row.remindAt === null) return false;
  await ctx.db.update(drafts).set({ remindAt: null, updatedAt: ctx.clock.now() }).where(eq(drafts.id, row.id));
  return true;
}

export interface RemindSummary {
  /** Reminders the hook took. */
  readonly reminded: number;
  /** Reminders whose hook threw; they stay due and come back on the next run. */
  readonly failed: number;
}

/**
 * The `drafts.remind` job: for each draft whose reminder is due, clears it and calls `onReminderDue`. A throwing hook
 * puts the reminder back, so it is tried on the next run. Without a hook, due reminders are only cleared.
 */
export async function remindDueDrafts(ctx: DraftsContext): Promise<RemindSummary> {
  const { onReminderDue } = getDraftsOptions(ctx.config);
  const now = ctx.clock.now();
  const due = await ctx.db
    .select()
    .from(drafts)
    .where(and(isNotNull(drafts.remindAt), lte(drafts.remindAt, now)))
    .orderBy(asc(drafts.remindAt))
    .limit(REMIND_BATCH);
  let reminded = 0;
  let failed = 0;
  for (const row of due) {
    const dueAt = row.remindAt;
    // The query selected rows with a reminder; the guard only narrows the type.
    if (dueAt === null) continue;
    // Claims the reminder: a run that finds it already cleared or moved skips it.
    const claimed = await ctx.db
      .update(drafts)
      .set({ remindAt: null, updatedAt: now })
      .where(and(eq(drafts.id, row.id), eq(drafts.remindAt, dueAt)))
      .returning();
    const [current] = claimed;
    if (current === undefined) continue;
    if (onReminderDue === undefined) continue;
    try {
      await onReminderDue(toDraft(current), ctx);
      reminded += 1;
    } catch (error) {
      console.error(`@softure-ai/drafts: the reminder hook threw for a ${row.kind} draft: ${errorLogLabel(error)}`);
      await ctx.db.update(drafts).set({ remindAt: dueAt }).where(and(eq(drafts.id, row.id), isNull(drafts.remindAt)));
      failed += 1;
    }
  }
  return { reminded, failed };
}
