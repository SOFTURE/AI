// Approve -> the drafts.send job -> the app's hook -> sent or failed, retries, scheduled sends, and reminders on the
// working-day calendar through the drafts.remind schedule.
import { err, ok } from "@softure-ai/core";
import { retrySend } from "@softure-ai/drafts";
import { draftsJobHandlers } from "@softure-ai/drafts/jobs";
import { addDraft, approveDraft, clearDraftReminder, getDraft, rejectDraft, remindDueDrafts, setDraftReminder } from "@softure-ai/drafts/server";
import type { JobsLogger } from "@softure-ai/jobs/server";
import { listJobs, runDueJobs } from "@softure-ai/jobs/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestDrafts, HOUR_MS, MINUTE_MS, NOW, type TestDrafts } from "./support.js";

const silentLogger: JobsLogger = { info: () => undefined, warn: () => undefined, error: () => undefined };
const REPLY = { kind: "reply", subjectId: "thread-1", context: { message: "Do you ship to Berlin?" }, body: "Yes, we do." } as const;

let current: TestDrafts | undefined;

afterEach(async () => {
  vi.restoreAllMocks();
  await current?.database.close();
  current = undefined;
});

function run(test: TestDrafts) {
  return runDueJobs(test.ctx, { handlers: draftsJobHandlers, logger: silentLogger, random: () => 0 });
}

async function sendJobs(test: TestDrafts) {
  return (await listJobs(test.database.db)).filter((job) => job.queue === "drafts.send");
}

async function approved(test: TestDrafts, sendAt?: Date): Promise<string> {
  const created = await addDraft(test.ctx, REPLY);
  if (!created.ok) throw new Error("refused");
  const result = await approveDraft(test.ctx, created.value.id, { actorId: "user-1", ...(sendAt === undefined ? {} : { sendAt }) });
  if (!result.ok) throw new Error(result.error);
  return created.value.id;
}

describe("approve -> send", () => {
  it("hands the approved draft to the app's hook and marks it sent with the hook's id", async () => {
    const test = (current = await createTestDrafts());
    const id = await approved(test);
    expect(await getDraft(test.ctx, id)).toMatchObject({ status: "approved", decidedBy: "user-1", decidedAt: NOW, sendAt: null });
    await run(test);
    expect(test.sends.sent.map((draft) => [draft.id, draft.status, draft.body])).toEqual([[id, "approved", "Yes, we do."]]);
    expect(await getDraft(test.ctx, id)).toMatchObject({ status: "sent", sentAt: NOW, externalId: "msg-1", errorCode: null });
    expect((await sendJobs(test))[0]).toMatchObject({ status: "succeeded", dedupKey: id, origin: "drafts" });
  });

  it("marks the draft failed with the hook's code when the send is refused", async () => {
    const test = (current = await createTestDrafts());
    test.sends.respond = () => err("mail.recipient_refused");
    const id = await approved(test);
    await run(test);
    expect(await getDraft(test.ctx, id)).toMatchObject({ status: "failed", errorCode: "mail.recipient_refused", sentAt: null });
    expect((await sendJobs(test))[0]).toMatchObject({ status: "failed", lastError: "mail.recipient_refused" });
  });

  it("retries a retryable failure and a throw with the queue's backoff, then sends", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const test = (current = await createTestDrafts());
    let calls = 0;
    test.sends.respond = () => {
      calls += 1;
      if (calls === 1) return retrySend("mail.unavailable");
      if (calls === 2) throw new Error("socket closed");
      return ok();
    };
    const id = await approved(test);
    await run(test);
    expect(await getDraft(test.ctx, id)).toMatchObject({ status: "approved" });
    expect((await sendJobs(test))[0]).toMatchObject({ status: "pending", lastError: "mail.unavailable", runAt: new Date(NOW.getTime() + 30_000) });
    test.clock.advance(MINUTE_MS);
    await run(test);
    expect((await sendJobs(test))[0]).toMatchObject({ status: "pending", lastError: "drafts.send_failed" });
    test.clock.advance(HOUR_MS);
    await run(test);
    expect(await getDraft(test.ctx, id)).toMatchObject({ status: "sent", externalId: null });
    expect(calls).toBe(3);
    // Only the kind and the error's class are logged, never the draft's text.
    expect(logged.mock.calls).toEqual([["@softure-ai/drafts: the send hook threw for a reply draft: Error"]]);
  });

  it("marks the draft failed when the last attempt still fails", async () => {
    const test = (current = await createTestDrafts());
    test.sends.respond = () => retrySend("mail.unavailable");
    const id = await approved(test);
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await run(test);
      test.clock.advance(4 * HOUR_MS);
    }
    expect(test.sends.sent).toHaveLength(10);
    expect(await getDraft(test.ctx, id)).toMatchObject({ status: "failed", errorCode: "mail.unavailable" });
    expect((await sendJobs(test))[0]).toMatchObject({ status: "failed", attempts: 10 });
  });

  it("waits for a scheduled send time", async () => {
    const test = (current = await createTestDrafts());
    const sendAt = new Date(NOW.getTime() + 2 * HOUR_MS);
    const id = await approved(test, sendAt);
    expect(await getDraft(test.ctx, id)).toMatchObject({ status: "approved", sendAt });
    await run(test);
    expect(test.sends.sent).toHaveLength(0);
    test.clock.advance(2 * HOUR_MS);
    await run(test);
    expect(await getDraft(test.ctx, id)).toMatchObject({ status: "sent", sentAt: sendAt });
  });

  it("sends nothing when the approving transaction rolls back", async () => {
    const test = (current = await createTestDrafts());
    const created = await addDraft(test.ctx, REPLY);
    if (!created.ok) throw new Error("refused");
    await expect(
      test.database.db.transaction(async (tx) => {
        await approveDraft({ ...test.ctx, db: tx }, created.value.id, { actorId: "user-1" });
        throw new Error("the caller's own write failed");
      }),
    ).rejects.toThrow("the caller's own write failed");
    expect(await sendJobs(test)).toEqual([]);
    expect((await getDraft(test.ctx, created.value.id))?.status).toBe("pending");
  });
});

describe("reminders", () => {
  it("sets a reminder in working days of the module's calendar and calls the hook once when due", async () => {
    const test = (current = await createTestDrafts({ options: { workingDays: { holidays: ["2026-10-26"] } } }));
    const created = await addDraft(test.ctx, REPLY);
    if (!created.ok) throw new Error("refused");
    // Wednesday 10:00 in Warsaw + 3 working days, Monday a holiday, the clocks back on Sunday: Tuesday 10:00 CET.
    const set = await setDraftReminder(test.ctx, created.value.id, { workingDays: 3 });
    expect(set).toEqual({ ok: true, value: new Date("2026-10-27T09:00:00Z") });
    await run(test);
    expect(test.reminders).toEqual([]);
    test.clock.set(new Date("2026-10-27T09:00:00Z"));
    expect(await remindDueDrafts(test.ctx)).toEqual({ reminded: 1, failed: 0 });
    expect(test.reminders.map((draft) => [draft.id, draft.remindAt])).toEqual([[created.value.id, null]]);
    expect(await remindDueDrafts(test.ctx)).toEqual({ reminded: 0, failed: 0 });
  });

  it("runs from the schedule, keeps a reminder whose hook threw, and clears one on request", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let shouldThrow = true;
    const reminded: string[] = [];
    const test = (current = await createTestDrafts({
      options: {
        onReminderDue: (draft) => {
          if (shouldThrow) return Promise.reject(new Error("notifier down"));
          reminded.push(draft.id);
          return Promise.resolve();
        },
      },
    }));
    const created = await addDraft(test.ctx, REPLY);
    const other = await addDraft(test.ctx, { ...REPLY, subjectId: "thread-2" });
    if (!created.ok || !other.ok) throw new Error("refused");
    await setDraftReminder(test.ctx, created.value.id, { at: new Date(NOW.getTime() + HOUR_MS) });
    await setDraftReminder(test.ctx, other.value.id, { at: new Date(NOW.getTime() + HOUR_MS) });
    expect(await clearDraftReminder(test.ctx, other.value.id)).toBe(true);
    expect(await clearDraftReminder(test.ctx, other.value.id)).toBe(false);
    test.clock.advance(HOUR_MS);
    expect(await remindDueDrafts(test.ctx)).toEqual({ reminded: 0, failed: 1 });
    expect((await getDraft(test.ctx, created.value.id))?.remindAt).toEqual(new Date(NOW.getTime() + HOUR_MS));
    shouldThrow = false;
    await run(test);
    expect(reminded).toEqual([created.value.id]);
    expect(logged.mock.calls).toEqual([["@softure-ai/drafts: the reminder hook threw for a reply draft: Error"]]);
  });

  it("works on a decided draft, refuses bad input and unknown drafts, and a rejection clears it", async () => {
    const test = (current = await createTestDrafts());
    const created = await addDraft(test.ctx, REPLY);
    if (!created.ok) throw new Error("refused");
    expect(await setDraftReminder(test.ctx, created.value.id, { workingDays: 0 })).toEqual({ ok: false, error: "drafts.invalid_input" });
    expect(await setDraftReminder(test.ctx, "00000000-0000-4000-8000-000000000000", { workingDays: 1 })).toEqual({ ok: false, error: "drafts.not_found" });
    await setDraftReminder(test.ctx, created.value.id, { workingDays: 1 });
    await rejectDraft(test.ctx, created.value.id, { actorId: "user-1" });
    expect((await getDraft(test.ctx, created.value.id))?.remindAt).toBeNull();
    expect((await setDraftReminder(test.ctx, created.value.id, { workingDays: 1 })).ok).toBe(true);
  });
});
