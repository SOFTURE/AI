// Reply sync: the first run stores the history point, replies in the module's threads are stored once with their
// kind, bounces and opt-outs suppress the recipient, the hook runs in the reply's transaction.
import { err } from "@softure-ai/core";
import { isSuppressed } from "@softure-ai/mailing/server";
import type { ReplyEvent } from "@softure-ai/outbound";
import { dispatchDue, queueMessage, syncReplies } from "@softure-ai/outbound/server";
import { afterEach, describe, expect, it } from "vitest";
import { createTestOutbound, type TestOutbound, type TestOutboundOptions } from "./support.js";

const FIRST = { mailbox: "sales", scope: "campaign-7:first", to: "bob@example.org", subject: "Quick question", text: "Hello Bob", ownerId: "lead-42" };

interface Started {
  readonly test: TestOutbound;
  readonly messageId: string;
  readonly threadId: string;
  readonly rfcMessageId: string;
}

async function startConversation(options: TestOutboundOptions = {}): Promise<Started> {
  const test = await createTestOutbound(options);
  const queued = await queueMessage(test.ctx, FIRST);
  if (!queued.ok) throw new Error("queue failed");
  await dispatchDue(test.ctx);
  await syncReplies(test.ctx);
  return { test, messageId: queued.value.id, threadId: test.mailbox.sent[0]?.threadId ?? "", rfcMessageId: queued.value.rfcMessageId };
}

async function listReplies(test: TestOutbound): Promise<{ kind: string; text_body: string; provider_message_id: string }[]> {
  const result = await test.database.client.query<{ kind: string; text_body: string; provider_message_id: string }>(
    "SELECT kind, text_body, provider_message_id FROM outbound.replies ORDER BY created_at, provider_message_id",
  );
  return result.rows;
}

describe("syncReplies", () => {
  let test: TestOutbound;
  afterEach(() => test.database.close());

  it("stores only the history point on its first run", async () => {
    test = await createTestOutbound();
    test.mailbox.deliver({ threadId: "t-old", text: "before the module" });
    expect(await syncReplies(test.ctx)).toEqual([{ mailboxId: "sales", read: 0, stored: 0, started: true, gap: false, failed: null }]);
    expect(await syncReplies(test.ctx)).toMatchObject([{ read: 0, stored: 0, started: false }]);
  });

  it("stores a reply in the thread once, without its quote, and calls the hook", async () => {
    const events: ReplyEvent[] = [];
    const started = await startConversation({ outbound: { onReply: (event) => Promise.resolve(void events.push(event)) } });
    test = started.test;
    test.mailbox.deliver({ id: "in-1", threadId: started.threadId, fromAddress: "bob@example.org", text: "Yes, call me.\n\n> Hello Bob", receivedAt: new Date("2026-12-16T12:30:00Z") });
    expect((await syncReplies(test.ctx))[0]).toMatchObject({ read: 1, stored: 1 });
    expect(await syncReplies(test.ctx)).toMatchObject([{ read: 0, stored: 0 }]);
    expect(await listReplies(test)).toEqual([{ kind: "reply", text_body: "Yes, call me.", provider_message_id: "in-1" }]);
    expect(events).toEqual([
      expect.objectContaining({ kind: "reply", messageId: started.messageId, scope: "campaign-7:first", ownerId: "lead-42", text: "Yes, call me.", receivedAt: new Date("2026-12-16T12:30:00Z") }),
    ]);
  });

  it("ignores the mailbox's own messages and other threads", async () => {
    const started = await startConversation();
    test = started.test;
    test.mailbox.deliver({ threadId: started.threadId, fromAddress: "ann@example.com", text: "My own note" });
    test.mailbox.deliver({ threadId: "t-other", fromAddress: "eve@example.org", text: "Unrelated" });
    expect((await syncReplies(test.ctx))[0]).toMatchObject({ read: 2, stored: 0 });
  });

  it("suppresses the recipient after a bounce matched by a quoted Message-ID", async () => {
    const started = await startConversation();
    test = started.test;
    test.mailbox.deliver({
      threadId: "t-bounce",
      fromAddress: "mailer-daemon@googlemail.com",
      subject: "Delivery Status Notification (Failure)",
      text: `Address not found.\nMessage-ID: ${started.rfcMessageId}`,
    });
    expect((await syncReplies(test.ctx))[0]).toMatchObject({ stored: 1 });
    expect((await listReplies(test))[0]?.kind).toBe("bounce");
    expect(await isSuppressed(test.ctx, "bob@example.org")).toBe(true);
  });

  it("suppresses the recipient after an opt-out, also by the app's own pattern", async () => {
    const started = await startConversation({ outbound: { optOutPatterns: [/^\W*nein\b/i] } });
    test = started.test;
    test.mailbox.deliver({ threadId: started.threadId, fromAddress: "bob@example.org", text: "Nein, danke." });
    await syncReplies(test.ctx);
    expect((await listReplies(test))[0]?.kind).toBe("opt-out");
    expect(await isSuppressed(test.ctx, "bob@example.org")).toBe(true);
  });

  it("does not suppress after an automatic reply", async () => {
    const started = await startConversation();
    test = started.test;
    test.mailbox.deliver({ threadId: started.threadId, fromAddress: "bob@example.org", headers: { "auto-submitted": ["auto-replied"] }, text: "Away until Monday" });
    await syncReplies(test.ctx);
    expect((await listReplies(test))[0]?.kind).toBe("auto-reply");
    expect(await isSuppressed(test.ctx, "bob@example.org")).toBe(false);
  });

  it("lets the app's classifier decide, with the rules' guess", async () => {
    const guesses: string[] = [];
    const started = await startConversation({
      outbound: {
        classifyReply: (reply) => {
          guesses.push(reply.guess);
          return Promise.resolve("opt-out");
        },
      },
    });
    test = started.test;
    test.mailbox.deliver({ threadId: started.threadId, fromAddress: "bob@example.org", text: "Please never write again" });
    await syncReplies(test.ctx);
    expect(guesses).toEqual(["reply"]);
    expect((await listReplies(test))[0]?.kind).toBe("opt-out");
  });

  it("rolls the reply back when the hook throws, and stores it on the next run", async () => {
    let calls = 0;
    const started = await startConversation({
      outbound: {
        onReply: () => {
          calls += 1;
          return calls === 1 ? Promise.reject(new Error("app down")) : Promise.resolve();
        },
      },
    });
    test = started.test;
    test.mailbox.deliver({ threadId: started.threadId, fromAddress: "bob@example.org", text: "Yes" });
    await expect(syncReplies(test.ctx)).rejects.toThrow("app down");
    expect(await listReplies(test)).toEqual([]);
    expect((await syncReplies(test.ctx))[0]).toMatchObject({ stored: 1 });
  });

  it("keeps the history point when a message cannot be read", async () => {
    const started = await startConversation();
    test = started.test;
    test.mailbox.deliver({ threadId: started.threadId, fromAddress: "bob@example.org", text: "Yes" });
    test.mailbox.failNext("getMessage", { ok: false, error: "outbound.unavailable", httpStatus: 503 });
    expect((await syncReplies(test.ctx))[0]).toMatchObject({ stored: 0, failed: "outbound.unavailable" });
    expect((await syncReplies(test.ctx))[0]).toMatchObject({ stored: 1, failed: null });
  });

  it("starts again from now when the history point expired", async () => {
    const started = await startConversation();
    test = started.test;
    test.mailbox.failNext("listChanges", err("outbound.cursor_expired"));
    expect((await syncReplies(test.ctx))[0]).toMatchObject({ gap: true, stored: 0 });
  });
});
