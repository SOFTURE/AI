// The reply sync: the first run stores the history point, later runs store each reply in a one-to-one conversation
// once with its kind, suppress after a bounce or an opt-out, call onReply, and survive failures and expired points.
import { createTestClock, defineSoftureConfig, type TestClock } from "@softure-ai/core";
import { createTestDatabase, type TestDatabase } from "@softure-ai/db/testing";
import { jobs, type JobHandlers } from "@softure-ai/jobs";
import { enqueueJob, getSyncCursor, type JobsContext } from "@softure-ai/jobs/server";
import { runDueJobs } from "@softure-ai/jobs/testing";
import { mailing, type MailingOptionsInput, type OnReplyHook, type ReplyEvent } from "@softure-ai/mailing";
import { defineOutreachDispatchHandler, defineOutreachSyncHandler, getReplySyncSource, syncOutreachReplies } from "@softure-ai/mailing/jobs";
import { dispatchOutreach, isSuppressed, queueOutreach } from "@softure-ai/mailing/server";
import { fakeMailboxReader, fakeMailProvider, type FakeMailboxReader, type FakeMailboxReaderOptions, type FakeMailProvider } from "@softure-ai/mailing/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

const NOW = new Date("2026-12-16T11:59:00Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

interface TestSync {
  readonly ctx: JobsContext;
  readonly clock: TestClock;
  readonly database: TestDatabase;
  readonly provider: FakeMailProvider;
  readonly reader: FakeMailboxReader;
  readonly events: ReplyEvent[];
}

async function createTestSync(outreach: Partial<NonNullable<MailingOptionsInput["outreach"]>> = {}, readerOptions: FakeMailboxReaderOptions = {}): Promise<TestSync> {
  const provider = fakeMailProvider({ threads: true, idempotencyKeys: false });
  const reader = fakeMailboxReader(readerOptions);
  const events: ReplyEvent[] = [];
  const onReply: OnReplyHook = (event) => {
    events.push(event);
    return Promise.resolve();
  };
  const config = defineSoftureConfig({
    database: { url: "pglite://" },
    locale: "en",
    timezone: "UTC",
    appOrigin: "https://app.example.com",
    modules: [
      jobs({ queues: { "mailing.outreach-dispatch": {}, "mailing.outreach-sync": {} } }),
      mailing({
        from: "App <hello@mail.example.com>",
        provider: fakeMailProvider(),
        mailboxes: {
          sales: {
            from: "Ann <ann@sales.example.com>",
            provider,
            reader,
            pacing: { timeZone: "Europe/Warsaw", window: { start: "08:00", end: "13:00" }, dailyCap: 50, warmup: [], minGapMinutes: 0 },
          },
        },
        outreach: { onReply, ...outreach },
      }),
    ],
  });
  const database = await createTestDatabase(config.modules);
  const clock = createTestClock(NOW);
  return { ctx: { db: database.db, clock, config }, clock, database, provider, reader, events };
}

/** Queues and sends a first message to Bob; returns its id. The fake provider puts it in `thread-1`. */
async function sendFirst(test: TestSync, to = "bob@example.org"): Promise<string> {
  const queued = await queueOutreach(test.ctx, { mailbox: "sales", scope: "campaign-7:first", to, subject: "Quick question", text: "Hello", ownerId: "lead-1" });
  if (!queued.ok) throw new Error(queued.error);
  await dispatchOutreach(test.ctx);
  return queued.value.id;
}

async function listReplies(test: TestSync): Promise<{ provider_message_id: string; kind: string; text_body: string; message_id: string }[]> {
  const result = await test.database.client.query<{ provider_message_id: string; kind: string; text_body: string; message_id: string }>(
    "SELECT provider_message_id, kind, text_body, message_id FROM mailing.outreach_replies ORDER BY created_at, provider_message_id",
  );
  return result.rows;
}

describe("syncOutreachReplies", () => {
  let test: TestSync;
  afterEach(async () => {
    vi.restoreAllMocks();
    await test.database.close();
  });

  it("stores the history point on the first run and reads nothing before it", async () => {
    test = await createTestSync();
    test.reader.deliver({ threadId: "thread-1" });
    expect(await syncOutreachReplies(test.ctx)).toEqual([{ mailbox: "sales", read: 0, stored: 0, started: true, gap: false, hasMore: false, failed: null }]);
    expect(await getSyncCursor(test.ctx, getReplySyncSource("sales"))).toBe("1");
  });

  it("stores a reply in the conversation once, without the quoted part, and calls onReply", async () => {
    test = await createTestSync();
    await syncOutreachReplies(test.ctx);
    const first = await sendFirst(test);
    test.reader.deliver({ threadId: "thread-1", text: "Sounds good, call me.\n\nOn Wed, Ann wrote:\n> Hello" });
    test.reader.deliver({ threadId: "thread-9", fromAddress: "carol@example.org", text: "Unrelated" });
    expect((await syncOutreachReplies(test.ctx))[0]).toMatchObject({ read: 2, stored: 1, failed: null });
    expect(await listReplies(test)).toEqual([{ provider_message_id: "in-1", kind: "reply", text_body: "Sounds good, call me.", message_id: first }]);
    expect(test.events).toEqual([
      { replyId: expect.any(String) as string, mailbox: "sales", kind: "reply", messageId: first, scope: "campaign-7:first", ownerId: "lead-1", receivedAt: expect.any(Date) as Date, text: "Sounds good, call me." },
    ]);
    // The cursor moved: a second run reads nothing new and stores nothing twice.
    expect((await syncOutreachReplies(test.ctx))[0]).toMatchObject({ read: 0, stored: 0 });
    expect(await isSuppressed(test.ctx, "bob@example.org")).toBe(false);
  });

  it("keeps the reply's sender and Message-ID, and stores a malformed one as null", async () => {
    test = await createTestSync();
    await syncOutreachReplies(test.ctx);
    await sendFirst(test, "office@example.org");
    test.reader.deliver({ threadId: "thread-1", fromAddress: "carol@example.org", headers: { "message-id": [" <CA+reply-1@mail.example.org> "] }, text: "Carol here." });
    test.reader.deliver({ threadId: "thread-1", fromAddress: "dave@example.org", headers: { "message-id": ["no brackets or at sign"] }, text: "Dave here." });
    await syncOutreachReplies(test.ctx);
    const rows = await test.database.client.query<{ from_address: string | null; rfc_message_id: string | null }>(
      "SELECT from_address, rfc_message_id FROM mailing.outreach_replies ORDER BY provider_message_id",
    );
    expect(rows.rows).toEqual([
      { from_address: "carol@example.org", rfc_message_id: "CA+reply-1@mail.example.org" },
      { from_address: "dave@example.org", rfc_message_id: null },
    ]);
  });

  it("suppresses the recipient after an opt-out, with the app's own patterns too", async () => {
    test = await createTestSync({ optOutPatterns: [/^\W*nein\b/i] });
    await syncOutreachReplies(test.ctx);
    await sendFirst(test);
    test.reader.deliver({ threadId: "thread-1", text: "Nein, danke." });
    await syncOutreachReplies(test.ctx);
    expect((await listReplies(test))[0]?.kind).toBe("opt-out");
    expect(await isSuppressed(test.ctx, "bob@example.org")).toBe(true);
    const rows = await test.database.client.query<{ source: string }>("SELECT source FROM mailing.suppressions");
    expect(rows.rows).toEqual([{ source: "reply" }]);
  });

  it("matches a bounce by the Message-ID it quotes and suppresses as a bounce", async () => {
    test = await createTestSync();
    await syncOutreachReplies(test.ctx);
    const first = await sendFirst(test);
    test.reader.deliver({
      threadId: "bounce-thread",
      fromAddress: "mailer-daemon@googlemail.com",
      subject: "Delivery Status Notification (Failure)",
      text: "Address not found.\nMessage-ID: <fake-1@mail.example.net>",
    });
    await syncOutreachReplies(test.ctx);
    expect(await listReplies(test)).toMatchObject([{ kind: "bounce", message_id: first }]);
    const rows = await test.database.client.query<{ source: string }>("SELECT source FROM mailing.suppressions");
    expect(rows.rows).toEqual([{ source: "bounce" }]);
  });

  it("stores a delay notice as an automatic reply and suppresses nobody (issue #2011)", async () => {
    test = await createTestSync();
    await syncOutreachReplies(test.ctx);
    const first = await sendFirst(test);
    test.reader.deliver({
      threadId: "delay-thread",
      fromAddress: "mailer-daemon@googlemail.com",
      subject: "Delivery Status Notification (Delay)",
      text: "Delivery incomplete, still trying.\nMessage-ID: <fake-1@mail.example.net>",
    });
    await syncOutreachReplies(test.ctx);
    expect(await listReplies(test)).toMatchObject([{ kind: "auto-reply", message_id: first }]);
    expect(await isSuppressed(test.ctx, "bob@example.org")).toBe(false);
  });

  it("skips the mailbox's own messages and a message deleted since it was listed", async () => {
    test = await createTestSync();
    await syncOutreachReplies(test.ctx);
    await sendFirst(test);
    test.reader.deliver({ threadId: "thread-1", fromAddress: "ann@sales.example.com", text: "My own note" });
    const gone = test.reader.deliver({ threadId: "thread-1", text: "Deleted" });
    test.reader.remove(gone.id);
    expect((await syncOutreachReplies(test.ctx))[0]).toMatchObject({ read: 1, stored: 0, failed: null });
    expect(await listReplies(test)).toEqual([]);
  });

  it("matches a new mail from the recipient by the sender's address and skips the conversation's follow-up", async () => {
    test = await createTestSync();
    await syncOutreachReplies(test.ctx);
    const first = await sendFirst(test);
    const followUp = await queueOutreach(test.ctx, { mailbox: "sales", scope: "campaign-7:second", to: "bob@example.org", subject: "Re: Quick question", text: "Any news?", follows: first });
    if (!followUp.ok) throw new Error(followUp.error);
    test.reader.deliver({ threadId: "new-thread", fromAddress: "bob@example.org", subject: "Your mail", text: "Let's talk next week." });
    test.reader.deliver({ threadId: "other-thread", fromAddress: "carol@example.org", subject: "Hello", text: "Who are you?" });
    expect((await syncOutreachReplies(test.ctx))[0]).toMatchObject({ read: 2, stored: 1 });
    expect(await listReplies(test)).toEqual([{ provider_message_id: "in-1", kind: "reply", text_body: "Let's talk next week.", message_id: first }]);
    await dispatchOutreach(test.ctx);
    const rows = await test.database.client.query<{ status: string; reason: string | null }>("SELECT status, reason FROM mailing.outreach_messages WHERE id = $1", [followUp.value.id]);
    expect(rows.rows).toEqual([{ status: "skipped", reason: "mailing.thread_replied" }]);
    expect(test.provider.sent).toHaveLength(1);
  });

  it("suppresses the recipient after an opt-out sent as a new mail", async () => {
    test = await createTestSync();
    await syncOutreachReplies(test.ctx);
    const first = await sendFirst(test);
    test.reader.deliver({ threadId: "new-thread", fromAddress: "bob@example.org", subject: "Stop", text: "Please do not contact us again." });
    await syncOutreachReplies(test.ctx);
    expect(await listReplies(test)).toMatchObject([{ kind: "opt-out", message_id: first }]);
    expect(await isSuppressed(test.ctx, "bob@example.org")).toBe(true);
  });

  it("does not match by address a mail that arrived before anything was sent to the sender", async () => {
    test = await createTestSync();
    await syncOutreachReplies(test.ctx);
    await sendFirst(test);
    test.reader.deliver({ threadId: "old-thread", fromAddress: "bob@example.org", receivedAt: new Date(NOW.getTime() - 60_000), text: "An older note" });
    expect((await syncOutreachReplies(test.ctx))[0]).toMatchObject({ read: 1, stored: 0 });
  });

  it("uses the app's classifier and keeps the guess it is given", async () => {
    const classify = vi.fn(() => Promise.resolve("auto-reply" as const));
    test = await createTestSync({ classifyReply: classify });
    await syncOutreachReplies(test.ctx);
    await sendFirst(test);
    test.reader.deliver({ threadId: "thread-1", text: "I am on holiday until Monday." });
    await syncOutreachReplies(test.ctx);
    expect(classify).toHaveBeenCalledWith(expect.objectContaining({ text: "I am on holiday until Monday.", guess: "reply" }), expect.anything());
    expect((await listReplies(test))[0]?.kind).toBe("auto-reply");
  });

  it("keeps the cursor when a read fails and reads the batch again next time", async () => {
    test = await createTestSync();
    await syncOutreachReplies(test.ctx);
    await sendFirst(test);
    test.reader.deliver({ threadId: "thread-1", text: "Yes" });
    test.reader.failNextRead({ status: "unavailable", httpStatus: 503 });
    expect((await syncOutreachReplies(test.ctx))[0]).toMatchObject({ failed: "unavailable", stored: 0 });
    expect(await getSyncCursor(test.ctx, getReplySyncSource("sales"))).toBe("0");
    expect((await syncOutreachReplies(test.ctx))[0]).toMatchObject({ failed: null, stored: 1 });
  });

  it("rolls the reply back when onReply throws, and stores it on the next run", async () => {
    let calls = 0;
    test = await createTestSync({
      onReply: () => {
        calls += 1;
        return calls === 1 ? Promise.reject(new Error("app failed")) : Promise.resolve();
      },
    });
    await syncOutreachReplies(test.ctx);
    await sendFirst(test);
    test.reader.deliver({ threadId: "thread-1", text: "Yes" });
    await expect(syncOutreachReplies(test.ctx)).rejects.toThrow("app failed");
    expect(await listReplies(test)).toEqual([]);
    expect((await syncOutreachReplies(test.ctx))[0]).toMatchObject({ stored: 1 });
  });

  it("records how each mailbox's last sync ended, keeping the time of the last gap", async () => {
    test = await createTestSync({}, { listsReceived: false });
    const read = async () =>
      (await test.database.client.query<{ mailbox: string; outcome: string; synced_at: Date; gap_at: Date | null }>("SELECT mailbox, outcome, synced_at, gap_at FROM mailing.outreach_syncs")).rows;
    await syncOutreachReplies(test.ctx);
    expect(await read()).toEqual([{ mailbox: "sales", outcome: "started", synced_at: NOW, gap_at: null }]);
    test.clock.advance(60_000);
    test.reader.deliver({ threadId: "thread-1" });
    test.reader.expireCursors();
    await syncOutreachReplies(test.ctx);
    const gapAt = new Date(NOW.getTime() + 60_000);
    expect(await read()).toEqual([{ mailbox: "sales", outcome: "gap", synced_at: gapAt, gap_at: gapAt }]);
    test.clock.advance(60_000);
    test.reader.failNextRead({ status: "refused", httpStatus: 401 });
    await syncOutreachReplies(test.ctx);
    expect(await read()).toMatchObject([{ outcome: "refused", gap_at: gapAt }]);
    test.clock.advance(60_000);
    await syncOutreachReplies(test.ctx);
    expect(await read()).toEqual([{ mailbox: "sales", outcome: "ok", synced_at: new Date(NOW.getTime() + 180_000), gap_at: gapAt }]);
  });

  it("starts again from now when the stored point expired and the reader cannot list by time", async () => {
    test = await createTestSync({}, { listsReceived: false });
    await syncOutreachReplies(test.ctx);
    test.reader.deliver({ threadId: "thread-1" });
    test.reader.expireCursors();
    expect((await syncOutreachReplies(test.ctx))[0]).toMatchObject({ gap: true, read: 0 });
    expect(await getSyncCursor(test.ctx, getReplySyncSource("sales"))).toBe("1");
  });

  it("reads what arrived since the last sync when the stored point expired", async () => {
    test = await createTestSync();
    await syncOutreachReplies(test.ctx);
    const first = await sendFirst(test);
    test.clock.advance(8 * DAY);
    test.reader.deliver({ threadId: "thread-1", receivedAt: new Date(NOW.getTime() - 2 * HOUR), text: "Before the last sync" });
    test.reader.deliver({ threadId: "thread-1", receivedAt: new Date(NOW.getTime() + DAY), text: "Stop, please." });
    test.reader.expireCursors();
    expect((await syncOutreachReplies(test.ctx))[0]).toMatchObject({ read: 1, stored: 1, gap: false, failed: null });
    expect(await listReplies(test)).toEqual([{ provider_message_id: "in-2", kind: "opt-out", text_body: "Stop, please.", message_id: first }]);
    expect(await isSuppressed(test.ctx, "bob@example.org")).toBe(true);
    expect(await getSyncCursor(test.ctx, getReplySyncSource("sales"))).toBe("2");
    const rows = await test.database.client.query<{ outcome: string }>("SELECT outcome FROM mailing.outreach_syncs");
    expect(rows.rows).toEqual([{ outcome: "ok" }]);
  });

  it("does not fetch again a reply already stored when it reads by time", async () => {
    test = await createTestSync();
    await syncOutreachReplies(test.ctx);
    await sendFirst(test);
    test.reader.deliver({ threadId: "thread-1", receivedAt: NOW, text: "Yes" });
    expect((await syncOutreachReplies(test.ctx))[0]).toMatchObject({ stored: 1 });
    test.reader.expireCursors();
    const getMessage = vi.spyOn(test.reader, "getMessage");
    expect((await syncOutreachReplies(test.ctx))[0]).toMatchObject({ read: 0, stored: 0, gap: false });
    expect(getMessage).not.toHaveBeenCalled();
  });

  it("keeps the expired point when the list by time fails, and reads it next time", async () => {
    test = await createTestSync();
    await syncOutreachReplies(test.ctx);
    await sendFirst(test);
    test.reader.deliver({ threadId: "thread-1", receivedAt: NOW, text: "Yes" });
    test.reader.expireCursors();
    vi.spyOn(test.reader, "listReceivedSince").mockResolvedValueOnce({ status: "unavailable", httpStatus: 503 });
    expect((await syncOutreachReplies(test.ctx))[0]).toMatchObject({ failed: "unavailable", stored: 0, gap: false });
    expect(await getSyncCursor(test.ctx, getReplySyncSource("sales"))).toBe("0");
    expect((await syncOutreachReplies(test.ctx))[0]).toMatchObject({ failed: null, stored: 1, gap: false });
  });

  it("reports a gap when the list by time was cut short, after storing what it read", async () => {
    test = await createTestSync({}, { pageSize: 1 });
    await syncOutreachReplies(test.ctx);
    await sendFirst(test);
    test.reader.deliver({ threadId: "thread-1", receivedAt: NOW, text: "Older" });
    test.reader.deliver({ threadId: "thread-1", receivedAt: new Date(NOW.getTime() + HOUR), text: "Newer" });
    test.reader.expireCursors();
    expect((await syncOutreachReplies(test.ctx))[0]).toMatchObject({ read: 1, stored: 1, gap: true });
    expect((await listReplies(test)).map((reply) => reply.text_body)).toEqual(["Newer"]);
    expect(await getSyncCursor(test.ctx, getReplySyncSource("sales"))).toBe("2");
  });

  it("runs as job handlers: dispatch sends, sync reads", async () => {
    test = await createTestSync();
    const handlers: JobHandlers = { "mailing.outreach-dispatch": defineOutreachDispatchHandler(), "mailing.outreach-sync": defineOutreachSyncHandler() };
    const queued = await queueOutreach(test.ctx, { mailbox: "sales", scope: "campaign-7:first", to: "bob@example.org", subject: "Hi", text: "Hello" });
    expect(queued.ok).toBe(true);
    await enqueueJob(test.ctx, { queue: "mailing.outreach-sync", payload: {} });
    await enqueueJob(test.ctx, { queue: "mailing.outreach-dispatch", payload: { mailbox: "sales" } });
    await runDueJobs(test.ctx, { handlers, random: () => 0 });
    expect(test.provider.sent).toHaveLength(1);
    expect(await getSyncCursor(test.ctx, getReplySyncSource("sales"))).toBe("0");
  });
});
