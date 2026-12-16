// The queue: validation, duplicates, suppression, cooldown and follow-ups.
import { suppressRecipient } from "@softure-ai/mailing/server";
import { cancelMessage, queueMessage } from "@softure-ai/outbound/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestOutbound, listMessages, type TestOutbound } from "./support.js";

const FIRST = { mailbox: "sales", scope: "campaign-7:first", to: "bob@example.org", subject: "Quick question", text: "Hello Bob" };

describe("queueMessage", () => {
  let test: TestOutbound;
  beforeEach(async () => {
    test = await createTestOutbound();
  });
  afterEach(() => test.database.close());

  it("queues a first message with a Message-ID on the sender's domain", async () => {
    const result = await queueMessage(test.ctx, FIRST);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.rfcMessageId).toMatch(/^<[0-9a-f-]{36}@example\.com>$/);
    expect(await listMessages(test)).toMatchObject([{ id: result.value.id, scope: "campaign-7:first", status: "queued", attempts: 0 }]);
  });

  it("refuses an unknown mailbox and malformed input", async () => {
    expect(await queueMessage(test.ctx, { ...FIRST, mailbox: "support" })).toEqual({ ok: false, error: "outbound.unknown_mailbox" });
    expect(await queueMessage(test.ctx, { ...FIRST, scope: "Bad Scope" })).toEqual({ ok: false, error: "outbound.invalid_input" });
    expect(await queueMessage(test.ctx, { ...FIRST, to: "not an address" })).toEqual({ ok: false, error: "outbound.invalid_input" });
    expect(await queueMessage(test.ctx, { ...FIRST, text: "  " })).toEqual({ ok: false, error: "outbound.invalid_input" });
    expect(await queueMessage(test.ctx, { mailbox: FIRST.mailbox, scope: FIRST.scope, to: FIRST.to, text: FIRST.text })).toEqual({ ok: false, error: "outbound.invalid_input" });
    expect(await listMessages(test)).toEqual([]);
  });

  it("refuses the same scope twice for a recipient", async () => {
    await queueMessage(test.ctx, FIRST);
    expect(await queueMessage(test.ctx, { ...FIRST, to: "BOB@example.org" })).toEqual({ ok: false, error: "outbound.duplicate" });
  });

  it("refuses a suppressed recipient", async () => {
    await suppressRecipient(test.ctx, "bob@example.org");
    expect(await queueMessage(test.ctx, FIRST)).toEqual({ ok: false, error: "outbound.suppressed" });
  });

  it("refuses a first message within the cooldown and allows it after", async () => {
    await queueMessage(test.ctx, FIRST);
    expect(await queueMessage(test.ctx, { ...FIRST, scope: "campaign-8:first" })).toEqual({ ok: false, error: "outbound.recently_contacted" });
    test.clock.advance(91 * 86_400_000);
    expect((await queueMessage(test.ctx, { ...FIRST, scope: "campaign-8:first" })).ok).toBe(true);
  });

  it("queues a follow-up to the first message's recipient with a Re: subject", async () => {
    const first = await queueMessage(test.ctx, FIRST);
    if (!first.ok) throw new Error("queue failed");
    const followUp = await queueMessage(test.ctx, { mailbox: "sales", scope: "campaign-7:follow-up-1", text: "Any thoughts?", follows: first.value.id });
    expect(followUp.ok).toBe(true);
    const rows = await test.database.client.query<{ subject: string; to_address: string; follows_id: string | null }>(
      "SELECT subject, to_address, follows_id FROM outbound.messages WHERE scope = 'campaign-7:follow-up-1'",
    );
    expect(rows.rows).toEqual([{ subject: "Re: Quick question", to_address: "bob@example.org", follows_id: first.value.id }]);
  });

  it("refuses a follow-up of an unknown message or to another recipient", async () => {
    const first = await queueMessage(test.ctx, FIRST);
    if (!first.ok) throw new Error("queue failed");
    const followUp = { mailbox: "sales", scope: "campaign-7:follow-up-1", text: "Any thoughts?" };
    expect(await queueMessage(test.ctx, { ...followUp, follows: "00000000-0000-4000-8000-000000000000" })).toEqual({ ok: false, error: "outbound.invalid_input" });
    expect(await queueMessage(test.ctx, { ...followUp, follows: first.value.id, to: "eve@example.org" })).toEqual({ ok: false, error: "outbound.invalid_input" });
  });
});

describe("cancelMessage", () => {
  let test: TestOutbound;
  beforeEach(async () => {
    test = await createTestOutbound();
  });
  afterEach(() => test.database.close());

  it("cancels a queued message once", async () => {
    const first = await queueMessage(test.ctx, FIRST);
    if (!first.ok) throw new Error("queue failed");
    expect(await cancelMessage(test.ctx, first.value.id)).toBe(true);
    expect(await cancelMessage(test.ctx, first.value.id)).toBe(false);
    expect(await cancelMessage(test.ctx, "not-a-uuid")).toBe(false);
    expect((await listMessages(test))[0]?.status).toBe("cancelled");
  });
});
