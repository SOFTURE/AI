// A recipient's access and erasure request on the one-to-one queue: by address, with replies and follow-ups, leaving
// other recipients and the suppression list alone.
import { createTestClock, defineSoftureConfig } from "@softure-ai/core";
import { createTestDatabase, type TestDatabase } from "@softure-ai/db/testing";
import { mailing } from "@softure-ai/mailing";
import {
  eraseOutreachRecipient,
  exportOutreachRecipient,
  isSuppressed,
  queueOutreach,
  suppressRecipient,
  type OutreachContext,
  type QueueOutreachInput,
} from "@softure-ai/mailing/server";
import { fakeMailProvider } from "@softure-ai/mailing/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const NOW = new Date("2026-12-16T11:59:00Z");
const FIRST: QueueOutreachInput = { mailbox: "sales", scope: "campaign-7:first", to: "Bob@Example.org", subject: "Quick question", text: "Hello Bob", ownerId: "lead-1" };

let database: TestDatabase;
let ctx: OutreachContext;

beforeEach(async () => {
  const config = defineSoftureConfig({
    database: { url: "pglite://" },
    locale: "en",
    timezone: "UTC",
    appOrigin: "https://app.example.com",
    modules: [
      mailing({
        from: "App <hello@mail.example.com>",
        provider: fakeMailProvider(),
        mailboxes: { sales: { from: "Ann <ann@sales.example.com>", provider: fakeMailProvider(), pacing: { timeZone: "Europe/Warsaw", dailyCap: 20 } } },
      }),
    ],
  });
  database = await createTestDatabase(config.modules);
  ctx = { db: database.db, clock: createTestClock(NOW), config };
});

afterEach(() => database.close());

async function queue(input: Partial<QueueOutreachInput> = {}): Promise<string> {
  const result = await queueOutreach(ctx, { ...FIRST, ...input });
  if (!result.ok) throw new Error(`queue failed: ${result.error}`);
  return result.value.id;
}

async function addReply(messageId: string, text: string): Promise<void> {
  await database.client.query(
    "INSERT INTO mailing.outreach_replies (id, mailbox, provider_message_id, message_id, kind, received_at, text_body, created_at) VALUES (gen_random_uuid(), 'sales', $1, $2, 'reply', $3, $4, $3)",
    [`in-${text}`, messageId, NOW, text],
  );
}

async function countRows(table: string): Promise<number> {
  const result = await database.client.query<{ count: number }>(`SELECT count(*)::int AS count FROM mailing.${table}`);
  return result.rows[0]?.count ?? 0;
}

describe("exportOutreachRecipient", () => {
  it("answers an empty list for an address the queue never held", async () => {
    expect(await exportOutreachRecipient(ctx, "nobody@example.org")).toEqual({ ok: true, value: { messages: [], replies: [] } });
  });

  it("returns every message to the address, whatever its case, with its own replies", async () => {
    const first = await queue();
    await database.client.query("UPDATE mailing.outreach_messages SET status = 'sent', sent_at = $2, sent_on = '2026-12-16', provider_message_id = 'p-1' WHERE id = $1", [first, NOW]);
    await addReply(first, "Sounds good");
    await queue({ to: "carol@example.org", scope: "campaign-7:other" });

    const result = await exportOutreachRecipient(ctx, "bob@example.org");

    expect(result).toEqual({
      ok: true,
      value: {
        messages: [
          {
            id: first,
            mailbox: "sales",
            scope: "campaign-7:first",
            to: "Bob@Example.org",
            subject: "Quick question",
            text: "Hello Bob",
            html: null,
            status: "sent",
            ownerId: "lead-1",
            createdAt: NOW,
            sentAt: NOW,
            replies: [{ kind: "reply", receivedAt: NOW, text: "Sounds good" }],
          },
        ],
        replies: [],
      },
    });
  });
});

describe("eraseOutreachRecipient", () => {
  it("deletes the address's messages, follow-ups and replies and keeps other recipients and suppressions", async () => {
    const first = await queue();
    await database.client.query("UPDATE mailing.outreach_messages SET status = 'sent', sent_at = $2, sent_on = '2026-12-16', provider_message_id = 'p-1' WHERE id = $1", [first, NOW]);
    await queue({ scope: "campaign-7:second", follows: first, to: undefined, subject: undefined, text: "Following up" });
    await addReply(first, "Stop");
    await queue({ to: "carol@example.org", scope: "campaign-7:other" });
    await suppressRecipient(ctx, "bob@example.org");

    expect(await eraseOutreachRecipient(ctx, "BOB@example.org")).toEqual({ ok: true, value: { messages: 2, replies: 0 } });

    expect(await countRows("outreach_messages")).toBe(1);
    expect(await countRows("outreach_replies")).toBe(0);
    expect(await isSuppressed(ctx, "bob@example.org")).toBe(true);
    expect(await exportOutreachRecipient(ctx, "bob@example.org")).toEqual({ ok: true, value: { messages: [], replies: [] } });
  });

  it("answers zero for an address the queue never held", async () => {
    expect(await eraseOutreachRecipient(ctx, "nobody@example.org")).toEqual({ ok: true, value: { messages: 0, replies: 0 } });
  });
});
