// An answer to a stored reply (queueOutreach({ answers })): it goes to the address the reply came from, in the reply's
// conversation, with In-Reply-To on the reply's own Message-ID; both addresses are checked for suppression, and
// skipIfReplied counts only replies stored after the answered one.
import { randomUUID } from "node:crypto";
import { createTestClock, defineSoftureConfig, type TestClock } from "@softure-ai/core";
import { createTestDatabase, type TestDatabase } from "@softure-ai/db/testing";
import { jobs } from "@softure-ai/jobs";
import type { JobsContext } from "@softure-ai/jobs/server";
import { mailing } from "@softure-ai/mailing";
import { syncOutreachReplies } from "@softure-ai/mailing/jobs";
import { dispatchOutreach, eraseOutreachRecipient, exportOutreachRecipient, queueOutreach, suppressRecipient } from "@softure-ai/mailing/server";
import { fakeMailboxReader, fakeMailProvider, type FakeMailboxReader, type FakeMailProvider } from "@softure-ai/mailing/testing";
import { afterEach, describe, expect, it } from "vitest";

const NOW = new Date("2026-12-16T11:59:00Z");
const PACING = { timeZone: "Europe/Warsaw", window: { start: "08:00", end: "13:00" }, dailyCap: 50, warmup: [], minGapMinutes: 0 };
const REPLY_MESSAGE_ID = "CA+reply-1@mail.example.org";

interface TestAnswers {
  readonly ctx: JobsContext;
  readonly clock: TestClock;
  readonly database: TestDatabase;
  readonly provider: FakeMailProvider;
  readonly reader: FakeMailboxReader;
}

async function createTestAnswers(): Promise<TestAnswers> {
  const provider = fakeMailProvider({ threads: true, idempotencyKeys: false });
  const reader = fakeMailboxReader();
  const config = defineSoftureConfig({
    database: { url: "pglite://" },
    locale: "en",
    timezone: "UTC",
    appOrigin: "https://app.example.com",
    modules: [
      jobs({ queues: { "mailing.outreach-sync": {} } }),
      mailing({
        from: "App <hello@mail.example.com>",
        provider: fakeMailProvider(),
        mailboxes: {
          sales: { from: "Ann <ann@sales.example.com>", provider, reader, pacing: PACING },
          support: { from: "Support <help@sales.example.com>", provider: fakeMailProvider(), pacing: PACING },
        },
      }),
    ],
  });
  const database = await createTestDatabase(config.modules);
  const clock = createTestClock(NOW);
  return { ctx: { db: database.db, clock, config }, clock, database, provider, reader };
}

/** Sends a first message to the office, syncs Carol's answer from her own address; returns both ids. */
async function receiveReply(test: TestAnswers): Promise<{ readonly first: string; readonly reply: string }> {
  await syncOutreachReplies(test.ctx);
  const queued = await queueOutreach(test.ctx, { mailbox: "sales", scope: "campaign-7:first", to: "office@example.org", subject: "Quick question", text: "Hello" });
  if (!queued.ok) throw new Error(queued.error);
  await dispatchOutreach(test.ctx);
  test.reader.deliver({ threadId: "thread-1", fromAddress: "carol@example.org", headers: { "message-id": [`<${REPLY_MESSAGE_ID}>`] }, text: "Carol here, write to me." });
  await syncOutreachReplies(test.ctx);
  const rows = await test.database.client.query<{ id: string }>("SELECT id FROM mailing.outreach_replies");
  const reply = rows.rows[0]?.id;
  if (reply === undefined) throw new Error("no reply stored");
  return { first: queued.value.id, reply };
}

async function readStatus(test: TestAnswers, id: string): Promise<{ status: string; reason: string | null } | undefined> {
  const rows = await test.database.client.query<{ status: string; reason: string | null }>("SELECT status, reason FROM mailing.outreach_messages WHERE id = $1", [id]);
  return rows.rows[0];
}

describe("queueOutreach({ answers })", () => {
  let test: TestAnswers;
  afterEach(async () => {
    await test.database.close();
  });

  it("sends the answer to the reply's sender in its conversation, In-Reply-To the reply's Message-ID", async () => {
    test = await createTestAnswers();
    const { first, reply } = await receiveReply(test);
    const answer = await queueOutreach(test.ctx, { mailbox: "sales", scope: "campaign-7:answer", answers: reply, text: "Thanks, Carol." });
    expect(answer.ok).toBe(true);
    const dispatched = await dispatchOutreach(test.ctx);
    expect(dispatched[0]).toMatchObject({ sent: answer.ok ? answer.value.id : null, skipped: 0 });
    const firstMessageId = test.provider.sent[0]?.sentMessageId;
    expect(test.provider.sent[1]).toMatchObject({
      to: "carol@example.org",
      subject: "Re: Quick question",
      threadId: "thread-1",
      headers: { "In-Reply-To": `<${REPLY_MESSAGE_ID}>`, References: `<${String(firstMessageId)}> <${REPLY_MESSAGE_ID}>` },
    });
    const rows = await test.database.client.query<{ follows_id: string; answers_id: string }>("SELECT follows_id, answers_id FROM mailing.outreach_messages WHERE scope = 'campaign-7:answer'");
    expect(rows.rows).toEqual([{ follows_id: first, answers_id: reply }]);
  });

  it("takes the reply's sender as `to`, and refuses another one", async () => {
    test = await createTestAnswers();
    const { reply } = await receiveReply(test);
    expect(await queueOutreach(test.ctx, { mailbox: "sales", scope: "a:1", answers: reply, to: "office@example.org", text: "Hi" })).toEqual({ ok: false, error: "mailing.invalid_input" });
    expect((await queueOutreach(test.ctx, { mailbox: "sales", scope: "a:2", answers: reply, to: " Carol@Example.org ", text: "Hi" })).ok).toBe(true);
  });

  it("refuses an unknown or malformed reply, another mailbox's reply, and answers with follows", async () => {
    test = await createTestAnswers();
    const { first, reply } = await receiveReply(test);
    const refused = { ok: false, error: "mailing.invalid_input" };
    expect(await queueOutreach(test.ctx, { mailbox: "sales", scope: "a:1", answers: randomUUID(), text: "Hi" })).toEqual(refused);
    expect(await queueOutreach(test.ctx, { mailbox: "sales", scope: "a:2", answers: "not-a-uuid", text: "Hi" })).toEqual(refused);
    expect(await queueOutreach(test.ctx, { mailbox: "support", scope: "a:3", answers: reply, text: "Hi" })).toEqual(refused);
    expect(await queueOutreach(test.ctx, { mailbox: "sales", scope: "a:4", answers: reply, follows: first, text: "Hi" })).toEqual(refused);
  });

  it("refuses a reply without a sender (stored before the sender was kept)", async () => {
    test = await createTestAnswers();
    const { reply } = await receiveReply(test);
    await test.database.client.query("UPDATE mailing.outreach_replies SET from_address = NULL");
    expect(await queueOutreach(test.ctx, { mailbox: "sales", scope: "a:1", answers: reply, text: "Hi" })).toEqual({ ok: false, error: "mailing.invalid_input" });
  });

  it("answers without In-Reply-To on the reply when the reply had no Message-ID", async () => {
    test = await createTestAnswers();
    const { reply } = await receiveReply(test);
    await test.database.client.query("UPDATE mailing.outreach_replies SET rfc_message_id = NULL");
    expect((await queueOutreach(test.ctx, { mailbox: "sales", scope: "a:1", answers: reply, text: "Hi" })).ok).toBe(true);
    await dispatchOutreach(test.ctx);
    const firstMessageId = String(test.provider.sent[0]?.sentMessageId);
    expect(test.provider.sent[1]).toMatchObject({ to: "carol@example.org", threadId: "thread-1", headers: { "In-Reply-To": `<${firstMessageId}>`, References: `<${firstMessageId}>` } });
  });

  it("checks both the reply's sender and the conversation's first recipient for suppression", async () => {
    test = await createTestAnswers();
    const { reply } = await receiveReply(test);
    await suppressRecipient(test.ctx, "carol@example.org");
    expect(await queueOutreach(test.ctx, { mailbox: "sales", scope: "a:1", answers: reply, text: "Hi" })).toEqual({ ok: false, error: "mailing.suppressed" });

    test = (await test.database.close(), await createTestAnswers());
    const second = await receiveReply(test);
    await suppressRecipient(test.ctx, "office@example.org");
    expect(await queueOutreach(test.ctx, { mailbox: "sales", scope: "a:1", answers: second.reply, text: "Hi" })).toEqual({ ok: false, error: "mailing.suppressed" });
  });

  it("rejects a queued answer at send time when the first recipient was suppressed since", async () => {
    test = await createTestAnswers();
    const { reply } = await receiveReply(test);
    const answer = await queueOutreach(test.ctx, { mailbox: "sales", scope: "a:1", answers: reply, text: "Hi" });
    if (!answer.ok) throw new Error(answer.error);
    await suppressRecipient(test.ctx, "office@example.org");
    await dispatchOutreach(test.ctx);
    expect(await readStatus(test, answer.value.id)).toEqual({ status: "rejected", reason: "mailing.suppressed" });
    expect(test.provider.sent).toHaveLength(1);
  });

  it("skips the answer only on a reply stored after the one it answers", async () => {
    test = await createTestAnswers();
    const { reply } = await receiveReply(test);
    const later = new Date(NOW.getTime() + 60 * 60_000);
    const answer = await queueOutreach(test.ctx, { mailbox: "sales", scope: "a:1", answers: reply, text: "Hi", notBefore: later });
    if (!answer.ok) throw new Error(answer.error);
    await dispatchOutreach(test.ctx);
    expect(await readStatus(test, answer.value.id)).toEqual({ status: "queued", reason: null });
    test.clock.advance(60_000);
    test.reader.deliver({ threadId: "thread-1", fromAddress: "carol@example.org", text: "Never mind, all sorted." });
    await syncOutreachReplies(test.ctx);
    await dispatchOutreach(test.ctx);
    expect(await readStatus(test, answer.value.id)).toEqual({ status: "skipped", reason: "mailing.thread_replied" });
  });

  it("covers replies from the address in access and erasure requests", async () => {
    test = await createTestAnswers();
    const { first, reply } = await receiveReply(test);
    const answer = await queueOutreach(test.ctx, { mailbox: "sales", scope: "a:1", answers: reply, text: "Hi" });
    if (!answer.ok) throw new Error(answer.error);
    const exported = await exportOutreachRecipient(test.ctx, "Carol@example.org");
    expect(exported.value.messages.map((message) => message.id)).toEqual([answer.value.id]);
    expect(exported.value.replies).toEqual([{ messageId: first, kind: "reply", receivedAt: expect.any(Date) as Date, text: "Carol here, write to me." }]);
    expect((await exportOutreachRecipient(test.ctx, "office@example.org")).value.replies).toEqual([]);

    expect(await eraseOutreachRecipient(test.ctx, "carol@example.org")).toEqual({ ok: true, value: { messages: 1, replies: 1 } });
    const left = await test.database.client.query<{ n: number }>("SELECT count(*)::int AS n FROM mailing.outreach_replies");
    expect(left.rows).toEqual([{ n: 0 }]);
    expect(await readStatus(test, first)).toEqual({ status: "sent", reason: null });
  });
});
