// A recipient's data: the export lists messages and replies, the erasure deletes them and keeps the opt-out.
import { isSuppressed } from "@softure-ai/mailing/server";
import { dispatchDue, eraseRecipient, exportRecipientData, getMailboxOverview, queueMessage, syncReplies } from "@softure-ai/outbound/server";
import { afterEach, describe, expect, it } from "vitest";
import { createTestOutbound, listMessages, type TestOutbound } from "./support.js";

async function startConversation(test: TestOutbound): Promise<string> {
  const queued = await queueMessage(test.ctx, { mailbox: "sales", scope: "campaign-7:first", to: "bob@example.org", subject: "Quick question", text: "Hello Bob" });
  if (!queued.ok) throw new Error("queue failed");
  await dispatchDue(test.ctx);
  await syncReplies(test.ctx);
  test.mailbox.deliver({ id: "in-1", threadId: test.mailbox.sent[0]?.threadId ?? "", fromAddress: "bob@example.org", text: "STOP", receivedAt: new Date("2026-12-16T11:59:30Z") });
  await syncReplies(test.ctx);
  return queued.value.id;
}

describe("recipient data", () => {
  let test: TestOutbound;
  afterEach(() => test.database.close());

  it("exports the recipient's messages and replies, by any spelling of the address", async () => {
    test = await createTestOutbound();
    const id = await startConversation(test);
    const data = await exportRecipientData(test.ctx, "Bob@Example.org");
    expect(data.messages).toEqual([expect.objectContaining({ id, mailbox: "sales", scope: "campaign-7:first", subject: "Quick question", text: "Hello Bob", status: "sent" })]);
    expect(data.replies).toEqual([{ messageId: id, kind: "opt-out", receivedAt: new Date("2026-12-16T11:59:30Z"), text: "STOP" }]);
    expect(await exportRecipientData(test.ctx, "eve@example.org")).toEqual({ messages: [], replies: [] });
  });

  it("erases the recipient's messages and replies and keeps the opt-out", async () => {
    test = await createTestOutbound();
    await startConversation(test);
    expect(await eraseRecipient(test.ctx, "bob@example.org")).toBe(1);
    expect(await listMessages(test)).toEqual([]);
    expect((await test.database.client.query("SELECT 1 FROM outbound.replies")).rows).toEqual([]);
    expect(await isSuppressed(test.ctx, "bob@example.org")).toBe(true);
  });
});

describe("getMailboxOverview", () => {
  let test: TestOutbound;
  afterEach(() => test.database.close());

  it("shows each mailbox's day, recent replies by kind and last sync", async () => {
    test = await createTestOutbound();
    await startConversation(test);
    expect(await getMailboxOverview(test.ctx)).toEqual([
      {
        mailboxId: "sales",
        kind: "fake",
        budget: { mailboxId: "sales", date: "2026-12-16", dayCap: 30, sentToday: 1, dueNow: 29, queued: 0 },
        replies: { reply: 0, "auto-reply": 0, bounce: 0, "opt-out": 1 },
        syncedAt: new Date("2026-12-16T11:59:00Z"),
      },
    ]);
  });
});
