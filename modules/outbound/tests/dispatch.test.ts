// The dispatcher: one message per mailbox and run inside the window and the day's cap, follow-ups in their thread,
// retries, halts and claims left by a crash.
import { err } from "@softure-ai/core";
import { suppressRecipient } from "@softure-ai/mailing/server";
import { dispatchDue, getSendBudget, queueMessage, type QueueMessageInput } from "@softure-ai/outbound/server";
import { afterEach, describe, expect, it } from "vitest";
import { BEFORE_WINDOW, createTestOutbound, listMessages, type TestOutbound } from "./support.js";

const FIRST = { mailbox: "sales", scope: "campaign-7:first", to: "bob@example.org", subject: "Quick question", text: "Hello Bob" };

async function queueFirst(test: TestOutbound, overrides: Partial<QueueMessageInput> = {}): Promise<string> {
  const result = await queueMessage(test.ctx, { ...FIRST, ...overrides });
  if (!result.ok) throw new Error(`queue failed: ${result.error}`);
  return result.value.id;
}

describe("dispatchDue", () => {
  let test: TestOutbound;
  afterEach(() => test.database.close());

  it("sends nothing before the window opens", async () => {
    test = await createTestOutbound({ now: BEFORE_WINDOW });
    await queueFirst(test);
    expect(await dispatchDue(test.ctx)).toEqual([{ mailboxId: "sales", sent: null, rejected: 0, skipped: 0, recovered: 0, halted: null }]);
    expect(test.mailbox.sent).toEqual([]);
  });

  it("sends one message per run, records its thread and the local day", async () => {
    test = await createTestOutbound();
    const first = await queueFirst(test);
    await queueFirst(test, { scope: "campaign-7:first", to: "carol@example.org" });
    const [result] = await dispatchDue(test.ctx);
    expect(result).toMatchObject({ sent: first, halted: null });
    expect(test.mailbox.sent).toHaveLength(1);
    expect(test.mailbox.sent[0]?.raw).toContain("To: bob@example.org\r\n");
    expect(await listMessages(test)).toMatchObject([
      { id: first, status: "sent", attempts: 1, sent_on: "2026-12-16", provider_thread_id: "thread-sent-1" },
      { status: "queued", attempts: 0 },
    ]);
    await dispatchDue(test.ctx);
    expect(test.mailbox.sent).toHaveLength(2);
  });

  it("stops at the day's cap of a warming mailbox", async () => {
    test = await createTestOutbound({ mailbox: { warmup: [{ untilDay: 3, cap: 2 }] } });
    for (const to of ["a@example.org", "b@example.org", "c@example.org"]) await queueFirst(test, { to });
    for (let run = 0; run < 3; run += 1) await dispatchDue(test.ctx);
    expect(test.mailbox.sent).toHaveLength(2);
    expect(await getSendBudget(test.ctx, "sales")).toEqual({ mailboxId: "sales", date: "2026-12-16", dayCap: 2, sentToday: 2, dueNow: 0, queued: 1 });
  });

  it("sends a follow-up into its first message's thread with the threading headers", async () => {
    test = await createTestOutbound();
    const first = await queueFirst(test);
    await queueMessage(test.ctx, { mailbox: "sales", scope: "campaign-7:follow-up-1", text: "Any thoughts?", follows: first });
    await dispatchDue(test.ctx);
    await dispatchDue(test.ctx);
    const [sentFirst, sentFollowUp] = test.mailbox.sent;
    expect(sentFollowUp?.requestedThreadId).toBe(sentFirst?.threadId);
    expect(sentFollowUp?.raw).toContain(`In-Reply-To: ${sentFirst?.messageId ?? ""}\r\n`);
    expect(sentFollowUp?.raw).toContain(`References: ${sentFirst?.messageId ?? ""}\r\n`);
    expect(sentFollowUp?.raw).toContain("Subject: Re: Quick question\r\n");
  });

  it("stores the Message-ID the mailbox gave the message and threads the follow-up on it", async () => {
    test = await createTestOutbound({ replaceMessageId: true });
    const first = await queueFirst(test);
    await queueMessage(test.ctx, { mailbox: "sales", scope: "campaign-7:follow-up-1", text: "Any thoughts?", follows: first });
    await dispatchDue(test.ctx);
    await dispatchDue(test.ctx);
    const [sentFirst, sentFollowUp] = test.mailbox.sent;
    expect(sentFirst?.messageId).toBe("<sent-1@mail.example.net>");
    expect((await listMessages(test)).find((row) => row.id === first)?.rfc_message_id).toBe("<sent-1@mail.example.net>");
    expect(sentFollowUp?.raw).toContain("In-Reply-To: <sent-1@mail.example.net>\r\n");
    expect(sentFollowUp?.raw).toContain("References: <sent-1@mail.example.net>\r\n");
  });

  it("waits with a follow-up until its first message went out", async () => {
    test = await createTestOutbound();
    const first = await queueFirst(test, { notBefore: new Date("2026-12-17T08:00:00Z") });
    await queueMessage(test.ctx, { mailbox: "sales", scope: "campaign-7:follow-up-1", text: "Any thoughts?", follows: first });
    expect((await dispatchDue(test.ctx))[0]?.sent).toBeNull();
    expect(test.mailbox.sent).toEqual([]);
  });

  it("skips a follow-up whose thread got a reply", async () => {
    test = await createTestOutbound();
    const first = await queueFirst(test);
    await dispatchDue(test.ctx);
    await queueMessage(test.ctx, { mailbox: "sales", scope: "campaign-7:follow-up-1", text: "Any thoughts?", follows: first });
    await test.database.client.query(
      "INSERT INTO outbound.replies (id, mailbox, provider_message_id, message_id, kind, received_at, text_body, created_at) VALUES (gen_random_uuid(), 'sales', 'in-1', $1, 'reply', now(), 'Yes', now())",
      [first],
    );
    expect((await dispatchDue(test.ctx))[0]).toMatchObject({ sent: null, skipped: 1 });
    expect((await listMessages(test))[1]).toMatchObject({ status: "skipped", reason: "outbound.thread_replied" });
  });

  it("cancels a follow-up whose first message was rejected", async () => {
    test = await createTestOutbound();
    const first = await queueFirst(test);
    await queueMessage(test.ctx, { mailbox: "sales", scope: "campaign-7:follow-up-1", text: "Any thoughts?", follows: first });
    test.mailbox.failNext("send", { ok: false, error: "outbound.rejected", httpStatus: 400 });
    expect((await dispatchDue(test.ctx))[0]).toMatchObject({ sent: null, rejected: 1 });
    expect((await dispatchDue(test.ctx))[0]).toMatchObject({ skipped: 1 });
    expect((await listMessages(test)).map((row) => row.status)).toEqual(["rejected", "cancelled"]);
  });

  it("rejects a message whose recipient was suppressed after it was queued, and sends the next", async () => {
    test = await createTestOutbound();
    await queueFirst(test);
    const next = await queueFirst(test, { to: "carol@example.org" });
    await suppressRecipient(test.ctx, "bob@example.org");
    expect((await dispatchDue(test.ctx))[0]).toMatchObject({ sent: next, rejected: 1 });
    expect((await listMessages(test))[0]).toMatchObject({ status: "rejected", reason: "outbound.suppressed" });
  });

  it("queues the message again with a backoff while the mailbox is unavailable, then rejects it", async () => {
    test = await createTestOutbound({ outbound: { maxAttempts: 2 }, now: new Date("2026-12-16T11:50:00Z") });
    await queueFirst(test);
    test.mailbox.failNext("send", { ok: false, error: "outbound.unavailable", httpStatus: 503 });
    expect((await dispatchDue(test.ctx))[0]?.halted).toBe("outbound.unavailable");
    const [row] = await listMessages(test);
    expect(row).toMatchObject({ status: "queued", attempts: 1 });
    expect(row?.not_before.toISOString()).toBe("2026-12-16T11:51:00.000Z");
    test.clock.advance(60_000);
    test.mailbox.failNext("send", { ok: false, error: "outbound.unavailable", httpStatus: 429, retryAfterSeconds: 30 });
    await dispatchDue(test.ctx);
    expect((await listMessages(test))[0]).toMatchObject({ status: "rejected", reason: "outbound.unavailable", attempts: 2 });
  });

  it("honours the mailbox's Retry-After", async () => {
    test = await createTestOutbound();
    await queueFirst(test);
    test.mailbox.failNext("send", { ok: false, error: "outbound.unavailable", httpStatus: 429, retryAfterSeconds: 300 });
    await dispatchDue(test.ctx);
    expect((await listMessages(test))[0]?.not_before.toISOString()).toBe("2026-12-16T12:04:00.000Z");
  });

  it("gives the attempt back and halts when the mailbox refuses the sender", async () => {
    test = await createTestOutbound();
    await queueFirst(test);
    test.mailbox.failNext("send", { ok: false, error: "outbound.mailbox_refused", httpStatus: 403 });
    expect((await dispatchDue(test.ctx))[0]?.halted).toBe("outbound.mailbox_refused");
    expect((await listMessages(test))[0]).toMatchObject({ status: "queued", attempts: 0 });
  });

  it("closes a stale claim as sent when the mailbox has its Message-ID, without sending again", async () => {
    test = await createTestOutbound();
    const id = await queueFirst(test);
    const rows = await test.database.client.query<{ rfc_message_id: string }>("SELECT rfc_message_id FROM outbound.messages");
    const rfcMessageId = rows.rows[0]?.rfc_message_id ?? "";
    await test.database.client.query("UPDATE outbound.messages SET status = 'claimed', attempts = 1, claimed_at = $1", [new Date("2026-12-16T11:00:00Z")]);
    test.mailbox.recordSent(`Message-ID: ${rfcMessageId}\r\n\r\nbody`);
    const [result] = await dispatchDue(test.ctx);
    expect(result).toMatchObject({ recovered: 1, sent: null });
    expect(test.mailbox.sent).toHaveLength(1);
    expect((await listMessages(test))[0]).toMatchObject({ id, status: "sent", sent_on: "2026-12-16" });
  });

  it("finds a stale claim by its reference header when the mailbox replaced its Message-ID", async () => {
    test = await createTestOutbound({ replaceMessageId: true });
    const id = await queueFirst(test);
    const rows = await test.database.client.query<{ rfc_message_id: string }>("SELECT rfc_message_id FROM outbound.messages");
    const rfcMessageId = rows.rows[0]?.rfc_message_id ?? "";
    await test.database.client.query("UPDATE outbound.messages SET status = 'claimed', attempts = 1, claimed_at = $1", [new Date("2026-12-16T11:00:00Z")]);
    test.mailbox.recordSent(`Message-ID: ${rfcMessageId}\r\nX-Entity-Ref-ID: ${rfcMessageId}\r\n\r\nbody`);
    expect((await dispatchDue(test.ctx))[0]).toMatchObject({ recovered: 1, sent: null });
    expect(test.mailbox.sent).toHaveLength(1);
    expect((await listMessages(test))[0]).toMatchObject({ id, status: "sent", rfc_message_id: "<sent-1@mail.example.net>" });
  });

  it("sends a stale claim again when the mailbox never sent it", async () => {
    test = await createTestOutbound();
    const id = await queueFirst(test);
    await test.database.client.query("UPDATE outbound.messages SET status = 'claimed', attempts = 1, claimed_at = $1", [new Date("2026-12-16T11:00:00Z")]);
    const [result] = await dispatchDue(test.ctx);
    expect(result).toMatchObject({ recovered: 1, sent: id });
    expect((await listMessages(test))[0]).toMatchObject({ status: "sent", attempts: 2 });
  });

  it("leaves a fresh claim alone", async () => {
    test = await createTestOutbound();
    await queueFirst(test);
    await test.database.client.query("UPDATE outbound.messages SET status = 'claimed', attempts = 1, claimed_at = $1", [new Date("2026-12-16T11:55:00Z")]);
    expect((await dispatchDue(test.ctx))[0]).toMatchObject({ recovered: 0, sent: null });
    expect(test.mailbox.sent).toEqual([]);
  });

  it("halts when the mailbox cannot be asked about a stale claim", async () => {
    test = await createTestOutbound();
    await queueFirst(test);
    await test.database.client.query("UPDATE outbound.messages SET status = 'claimed', attempts = 1, claimed_at = $1", [new Date("2026-12-16T11:00:00Z")]);
    test.mailbox.failNext("findSentMessage", err("outbound.unavailable"));
    expect((await dispatchDue(test.ctx))[0]).toMatchObject({ halted: "outbound.unavailable", recovered: 0 });
    expect((await listMessages(test))[0]?.status).toBe("claimed");
  });

  it("answers null for the budget of an unknown mailbox", async () => {
    test = await createTestOutbound();
    expect(await getSendBudget(test.ctx, "support")).toBeNull();
  });
});
