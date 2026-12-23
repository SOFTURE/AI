// One-to-one mail: the queue (cooldown, duplicates, follow-ups) and the dispatcher (window, warm-up cap, threads,
// skipped follow-ups, retries, halts, and claims a crash left behind).
import { createTestClock, defineSoftureConfig, type TestClock } from "@softure-ai/core";
import { createTestDatabase, type TestDatabase } from "@softure-ai/db/testing";
import { mailing, type MailboxPacingInput, type MailingOptionsInput, type ProviderOutcome } from "@softure-ai/mailing";
import {
  cancelOutreach,
  dispatchOutreach,
  getOutreachBudget,
  getRecipientKey,
  queueOutreach,
  suppressRecipient,
  type OutreachContext,
  type QueueOutreachInput,
} from "@softure-ai/mailing/server";
import { fakeMailProvider, type FakeMailProvider } from "@softure-ai/mailing/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

/** Wednesday 2026-12-16, 12:59 in Warsaw: the last minute of an 08:00 to 13:00 window, so every slot of the day passed. */
const NOW = new Date("2026-12-16T11:59:00Z");
const BEFORE_WINDOW = new Date("2026-12-16T06:30:00Z");
const BOB_KEY = getRecipientKey("bob@example.org");

interface TestOutreach {
  readonly ctx: OutreachContext;
  readonly clock: TestClock;
  readonly database: TestDatabase;
  readonly provider: FakeMailProvider;
}

interface TestOptions {
  readonly now?: Date;
  readonly pacing?: Record<string, unknown>;
  readonly respond?: (message: Parameters<NonNullable<Parameters<typeof fakeMailProvider>[0]>["respond"] & object>[0]) => Exclude<ProviderOutcome, { status: "sent" }> | undefined;
  readonly mailing?: Partial<MailingOptionsInput>;
}

async function createTestOutreach(options: TestOptions = {}): Promise<TestOutreach> {
  const provider = fakeMailProvider({ threads: true, idempotencyKeys: false, findSent: true, ...(options.respond === undefined ? {} : { respond: options.respond }) });
  const config = defineSoftureConfig({
    database: { url: "pglite://" },
    locale: "en",
    timezone: "UTC",
    appOrigin: "https://app.example.com",
    modules: [
      mailing({
        from: "App <hello@mail.example.com>",
        provider: fakeMailProvider(),
        mailboxes: {
          sales: {
            from: "Ann <ann@sales.example.com>",
            provider,
            pacing: { timeZone: "Europe/Warsaw", window: { start: "08:00", end: "13:00" }, dailyCap: 50, warmup: [], minGapMinutes: 0, ...options.pacing },
          },
          support: { from: "help@example.com", provider },
        },
        ...options.mailing,
      }),
    ],
  });
  const database = await createTestDatabase(config.modules);
  const clock = createTestClock(options.now ?? NOW);
  return { ctx: { db: database.db, clock, config }, clock, database, provider };
}

interface MessageRow {
  id: string;
  scope: string;
  status: string;
  attempts: number;
  reason: string | null;
  sent_on: string | null;
  not_before: Date;
  provider_thread_id: string | null;
  provider_message_id: string | null;
  rfc_message_id: string;
  subject: string;
  to_address: string;
}

async function listMessages(test: TestOutreach): Promise<MessageRow[]> {
  const result = await test.database.client.query<MessageRow>(
    "SELECT id, scope, status, attempts, reason, to_char(sent_on, 'YYYY-MM-DD') AS sent_on, not_before, provider_thread_id, provider_message_id, rfc_message_id, subject, to_address FROM mailing.outreach_messages ORDER BY created_at, scope, to_address",
  );
  return result.rows;
}

const FIRST: QueueOutreachInput = { mailbox: "sales", scope: "campaign-7:first", to: "bob@example.org", subject: "Quick question", text: "Hello Bob" };

async function queue(test: TestOutreach, overrides: Partial<QueueOutreachInput> = {}): Promise<string> {
  const result = await queueOutreach(test.ctx, { ...FIRST, ...overrides });
  if (!result.ok) throw new Error(`queue failed: ${result.error}`);
  return result.value.id;
}

describe("queueOutreach", () => {
  let test: TestOutreach;
  afterEach(() => test.database.close());

  it("queues a first message with a Message-ID on the mailbox's domain", async () => {
    test = await createTestOutreach();
    const id = await queue(test, { ownerId: "lead-1" });
    const [row] = await listMessages(test);
    expect(row).toMatchObject({ id, scope: "campaign-7:first", status: "queued", attempts: 0, to_address: "bob@example.org", subject: "Quick question" });
    expect(row?.rfc_message_id).toMatch(/^[0-9a-f]{32}@sales\.example\.com$/);
  });

  it("refuses a mailbox without pacing, an unknown one and malformed input", async () => {
    test = await createTestOutreach();
    const refused = [
      { mailbox: "support" },
      { mailbox: "nope" },
      { scope: "Bad Scope" },
      { scope: "x".repeat(120) },
      { to: "not an address" },
      { text: "   " },
      { subject: "Two\r\nlines" },
      { follows: "not-a-uuid" },
    ];
    for (const overrides of refused) expect(await queueOutreach(test.ctx, { ...FIRST, ...overrides })).toEqual({ ok: false, error: "mailing.invalid_input" });
    expect(await queueOutreach(test.ctx, { mailbox: "sales", scope: "s", to: "bob@example.org", text: "No subject" })).toEqual({ ok: false, error: "mailing.invalid_input" });
    expect(await listMessages(test)).toEqual([]);
  });

  it("refuses the same scope twice for a recipient and a suppressed recipient", async () => {
    test = await createTestOutreach();
    await queue(test);
    expect(await queueOutreach(test.ctx, FIRST)).toEqual({ ok: false, error: "mailing.duplicate" });
    await suppressRecipient(test.ctx, "carol@example.org");
    expect(await queueOutreach(test.ctx, { ...FIRST, to: "carol@example.org" })).toEqual({ ok: false, error: "mailing.suppressed" });
  });

  it("refuses a first message within the cooldown and allows it after", async () => {
    test = await createTestOutreach({ mailing: { outreach: { cooldownDays: 30 } } });
    await queue(test);
    expect(await queueOutreach(test.ctx, { ...FIRST, scope: "campaign-8:first" })).toEqual({ ok: false, error: "mailing.recently_contacted" });
    test.clock.advance(31 * 86_400_000);
    expect((await queueOutreach(test.ctx, { ...FIRST, scope: "campaign-8:first" })).ok).toBe(true);
  });

  it("queues a follow-up to the first message's recipient with a Re: subject", async () => {
    test = await createTestOutreach();
    const first = await queue(test);
    await queue(test, { scope: "campaign-7:follow-up-1", to: undefined, subject: undefined, text: "Any thoughts?", follows: first });
    const second = await queue(test, { scope: "campaign-7:follow-up-2", to: undefined, subject: "Re: Quick question", text: "Last try", follows: first });
    expect((await listMessages(test)).map((row) => [row.subject, row.to_address])).toEqual([
      ["Quick question", "bob@example.org"],
      ["Re: Quick question", "bob@example.org"],
      ["Re: Quick question", "bob@example.org"],
    ]);
    expect(second).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("refuses a follow-up of an unknown message, from another mailbox or to another recipient", async () => {
    test = await createTestOutreach();
    const first = await queue(test);
    const followUp = { scope: "campaign-7:follow-up-1", to: undefined, subject: undefined, text: "Any thoughts?" };
    expect(await queueOutreach(test.ctx, { ...FIRST, ...followUp, follows: crypto.randomUUID() })).toEqual({ ok: false, error: "mailing.invalid_input" });
    expect(await queueOutreach(test.ctx, { ...FIRST, ...followUp, follows: first, to: "carol@example.org" })).toEqual({ ok: false, error: "mailing.invalid_input" });
    expect(await queueOutreach(test.ctx, { ...FIRST, ...followUp, follows: first, mailbox: "support" })).toEqual({ ok: false, error: "mailing.invalid_input" });
    expect(await listMessages(test)).toHaveLength(1);
  });

  it("keeps a sender on the mailbox's domain with the message and refuses one elsewhere (issue #2008)", async () => {
    test = await createTestOutreach();
    const id = await queue(test, { from: "Ann at Campaign 7 <ann.c7@sales.example.com>" });
    const followUp = await queue(test, { scope: "campaign-7:follow-up-1", follows: id, text: "Any thoughts?" });
    const rows = await test.database.client.query<{ id: string; from_address: string | null }>("SELECT id, from_address FROM mailing.outreach_messages ORDER BY created_at");
    expect(rows.rows).toEqual([
      { id, from_address: "Ann at Campaign 7 <ann.c7@sales.example.com>" },
      { id: followUp, from_address: "Ann at Campaign 7 <ann.c7@sales.example.com>" },
    ]);
    for (const from of ["ann@other.example.com", "Ann <ann@example.com>", "not an address", "Ann <ann@sales.example.com>\r\nBcc: x@example.org", ""]) {
      expect(await queueOutreach(test.ctx, { ...FIRST, scope: "campaign-8:first", from })).toEqual({ ok: false, error: "mailing.invalid_input" });
    }
  });

  it("cancels a queued message once", async () => {
    test = await createTestOutreach();
    const id = await queue(test);
    expect(await cancelOutreach(test.ctx, id)).toBe(true);
    expect(await cancelOutreach(test.ctx, id)).toBe(false);
    expect(await cancelOutreach(test.ctx, "nope")).toBe(false);
    expect((await listMessages(test))[0]?.status).toBe("cancelled");
  });
});

describe("dispatchOutreach", () => {
  let test: TestOutreach;
  afterEach(async () => {
    vi.restoreAllMocks();
    await test.database.close();
  });

  it("sends nothing before the window opens", async () => {
    test = await createTestOutreach({ now: BEFORE_WINDOW });
    await queue(test);
    expect(await dispatchOutreach(test.ctx)).toEqual([{ mailbox: "sales", sent: null, rejected: 0, skipped: 0, halted: null }]);
    expect(test.provider.sent).toEqual([]);
  });

  it("sends one message per run from the mailbox through the ledger, and records its conversation and local day", async () => {
    test = await createTestOutreach();
    const first = await queue(test);
    await queue(test, { to: "carol@example.org" });
    expect(await dispatchOutreach(test.ctx)).toEqual([{ mailbox: "sales", sent: first, rejected: 0, skipped: 0, halted: null }]);
    expect(test.provider.sent).toHaveLength(1);
    expect(test.provider.sent[0]).toMatchObject({ from: "Ann <ann@sales.example.com>", to: "bob@example.org", subject: "Quick question", text: "Hello Bob", idempotencyKey: `outreach:campaign-7:first:${BOB_KEY}` });
    expect(test.provider.sent[0]?.headers).toEqual({});
    expect(await listMessages(test)).toMatchObject([
      { id: first, status: "sent", attempts: 1, sent_on: "2026-12-16", provider_thread_id: "thread-1", rfc_message_id: "fake-1@mail.example.net" },
      { status: "queued", attempts: 0 },
    ]);
    const ledger = await test.database.client.query<{ scope: string; status: string }>("SELECT scope, status FROM mailing.deliveries");
    expect(ledger.rows).toEqual([{ scope: "outreach:campaign-7:first", status: "sent" }]);
    await dispatchOutreach(test.ctx);
    expect(test.provider.sent).toHaveLength(2);
  });

  it("sends a message from its own sender and the next one from the mailbox's (issue #2008)", async () => {
    test = await createTestOutreach();
    await queue(test, { from: "Campaign 7 <c7@sales.example.com>" });
    await queue(test, { to: "carol@example.org" });
    await dispatchOutreach(test.ctx);
    await dispatchOutreach(test.ctx);
    expect(test.provider.sent.map((mail) => [mail.to, mail.from])).toEqual([
      ["bob@example.org", "Campaign 7 <c7@sales.example.com>"],
      ["carol@example.org", "Ann <ann@sales.example.com>"],
    ]);
  });

  it("stops at the day's cap of a warming mailbox and reports the budget", async () => {
    test = await createTestOutreach({ pacing: { warmup: [{ untilDay: 3, cap: 2 }] } });
    for (const to of ["a@example.org", "b@example.org", "c@example.org"]) await queue(test, { to });
    for (let run = 0; run < 3; run += 1) await dispatchOutreach(test.ctx);
    expect(test.provider.sent).toHaveLength(2);
    expect(await getOutreachBudget(test.ctx, "sales")).toEqual({ mailbox: "sales", date: "2026-12-16", dayOff: null, dayCap: 2, sentToday: 2, dueNow: 0, queued: 1 });
    expect(await getOutreachBudget(test.ctx, "support")).toBeNull();
  });

  it("sends nothing on a holiday inside the window, answers cap 0 with the reason, and sends the next working day", async () => {
    test = await createTestOutreach({ pacing: { holidays: ["2026-12-16"] } });
    await queue(test);
    expect(await dispatchOutreach(test.ctx)).toEqual([{ mailbox: "sales", sent: null, rejected: 0, skipped: 0, halted: null }]);
    expect(test.provider.sent).toEqual([]);
    expect(await getOutreachBudget(test.ctx, "sales")).toEqual({ mailbox: "sales", date: "2026-12-16", dayOff: "holiday", dayCap: 0, sentToday: 0, dueNow: 0, queued: 1 });
    test.clock.advance(24 * 60 * 60 * 1000);
    const [result] = await dispatchOutreach(test.ctx);
    expect(result?.sent).not.toBeNull();
    expect(test.provider.sent).toHaveLength(1);
    expect(await getOutreachBudget(test.ctx, "sales")).toMatchObject({ date: "2026-12-17", dayOff: null, dayCap: 50, sentToday: 1 });
  });

  it("answers cap 0 with the weekday as the reason outside the window's days", async () => {
    test = await createTestOutreach({ pacing: { window: { start: "08:00", end: "13:00", days: [1, 2] } } });
    expect(await getOutreachBudget(test.ctx, "sales")).toEqual({ mailbox: "sales", date: "2026-12-16", dayOff: "weekday", dayCap: 0, sentToday: 0, dueNow: 0, queued: 0 });
  });

  it("keeps minGapMinutes between sends when passed slots piled up, so a backlog leaves at the configured pace (issue #2008)", async () => {
    // Wednesday 15:00 in Warsaw: most slots of the 09:00 to 16:00 window already passed when the ten messages arrive.
    test = await createTestOutreach({ now: new Date("2026-12-16T14:00:00Z"), pacing: { window: { start: "09:00", end: "16:00" }, dailyCap: 10, minGapMinutes: 20 } });
    for (let index = 0; index < 10; index += 1) await queue(test, { to: `lead-${index}@example.org` });
    const sentAt: number[] = [];
    for (let minute = 0; minute < 60; minute += 1) {
      const [result] = await dispatchOutreach(test.ctx);
      if (result?.sent !== null && result?.sent !== undefined) sentAt.push(minute);
      if (minute === 1) expect(await getOutreachBudget(test.ctx, "sales")).toMatchObject({ sentToday: 1, dueNow: 0 });
      test.clock.advance(60_000);
    }
    expect(sentAt).toEqual([0, 20, 40]);
  });

  it("takes the pacing of a run from the call, keeping the cap and the warm-up counted per mailbox (issue #2008)", async () => {
    // The static window opens at 08:00; the run's own window opens at 14:00, so at 12:59 nothing is due.
    test = await createTestOutreach();
    await queue(test);
    const late = { timeZone: "Europe/Warsaw", window: { start: "14:00", end: "18:00" }, dailyCap: 5, warmup: [], minGapMinutes: 0 };
    expect(await dispatchOutreach(test.ctx, { mailbox: "sales", pacing: late })).toEqual([{ mailbox: "sales", sent: null, rejected: 0, skipped: 0, halted: null }]);
    expect(await getOutreachBudget(test.ctx, "sales", { pacing: late })).toMatchObject({ dayCap: 5, dueNow: 0, queued: 1 });
    const warming = { timeZone: "Europe/Warsaw", window: { start: "08:00", end: "13:00" }, dailyCap: 50, warmup: [{ untilDay: 3, cap: 1 }], minGapMinutes: 0 };
    await queue(test, { to: "carol@example.org" });
    await dispatchOutreach(test.ctx, { mailbox: "sales", pacing: warming });
    await dispatchOutreach(test.ctx, { mailbox: "sales", pacing: warming });
    expect(test.provider.sent).toHaveLength(1);
    expect(await getOutreachBudget(test.ctx, "sales", { pacing: warming })).toMatchObject({ dayCap: 1, sentToday: 1, dueNow: 0, queued: 1 });
  });

  it("reads the pacing of every run from outreach.resolvePacing, for the job and the budget, and falls back to the static one (issue #2008)", async () => {
    let pacing: MailboxPacingInput | null = { timeZone: "Europe/Warsaw", window: { start: "14:00", end: "18:00" }, dailyCap: 3 };
    const resolvePacing = vi.fn(() => Promise.resolve(pacing));
    test = await createTestOutreach({ mailing: { outreach: { resolvePacing } } });
    await queue(test);
    expect(await dispatchOutreach(test.ctx)).toEqual([{ mailbox: "sales", sent: null, rejected: 0, skipped: 0, halted: null }]);
    expect(resolvePacing).toHaveBeenCalledWith("sales", test.ctx);
    expect(await getOutreachBudget(test.ctx, "sales")).toMatchObject({ dayCap: 3, dueNow: 0 });
    pacing = null;
    const [result] = await dispatchOutreach(test.ctx);
    expect(result?.sent).not.toBeNull();
    expect(await getOutreachBudget(test.ctx, "sales")).toMatchObject({ dayCap: 50, sentToday: 1 });
  });

  it("throws, naming the mailbox, for an invalid pacing of a run", async () => {
    test = await createTestOutreach({ mailing: { outreach: { resolvePacing: () => Promise.resolve({ timeZone: "Mars/Olympus", dailyCap: 5 }) } } });
    await expect(dispatchOutreach(test.ctx)).rejects.toThrow(/pacing of mailbox sales.*timeZone/);
    await expect(getOutreachBudget(test.ctx, "sales", { pacing: { timeZone: "Europe/Warsaw", dailyCap: 0 } })).rejects.toThrow(/pacing of mailbox sales.*dailyCap/);
  });

  it("sends a follow-up into its first message's conversation, answering the Message-ID the provider gave it", async () => {
    test = await createTestOutreach();
    const first = await queue(test);
    await queue(test, { scope: "campaign-7:follow-up-1", to: undefined, subject: undefined, text: "Any thoughts?", follows: first });
    await dispatchOutreach(test.ctx);
    await dispatchOutreach(test.ctx);
    const [sentFirst, sentFollowUp] = test.provider.sent;
    expect(sentFollowUp?.threadId).toBe(sentFirst?.sentThreadId);
    expect(sentFollowUp?.headers).toEqual({ "In-Reply-To": "<fake-1@mail.example.net>", References: "<fake-1@mail.example.net>" });
    expect(sentFollowUp?.subject).toBe("Re: Quick question");
    expect((await listMessages(test))[1]).toMatchObject({ status: "sent", provider_thread_id: "thread-1" });
  });

  it("waits with a follow-up until its first message went out", async () => {
    test = await createTestOutreach();
    const first = await queue(test, { notBefore: new Date("2026-12-17T08:00:00Z") });
    await queue(test, { scope: "campaign-7:follow-up-1", to: undefined, subject: undefined, text: "Any thoughts?", follows: first });
    expect((await dispatchOutreach(test.ctx))[0]?.sent).toBeNull();
    expect(test.provider.sent).toEqual([]);
  });

  it("skips a follow-up whose conversation got a reply", async () => {
    test = await createTestOutreach();
    const first = await queue(test);
    await dispatchOutreach(test.ctx);
    await queue(test, { scope: "campaign-7:follow-up-1", to: undefined, subject: undefined, text: "Any thoughts?", follows: first });
    await test.database.client.query(
      "INSERT INTO mailing.outreach_replies (id, mailbox, provider_message_id, message_id, kind, received_at, text_body, created_at) VALUES (gen_random_uuid(), 'sales', 'in-1', $1, 'reply', now(), 'Yes', now())",
      [first],
    );
    expect((await dispatchOutreach(test.ctx))[0]).toMatchObject({ sent: null, skipped: 1 });
    expect((await listMessages(test))[1]).toMatchObject({ status: "skipped", reason: "mailing.thread_replied" });
  });

  it("cancels a follow-up whose first message was rejected", async () => {
    test = await createTestOutreach({ respond: (message) => (message.text === "Hello Bob" ? { status: "rejected", httpStatus: 400 } : undefined) });
    const first = await queue(test);
    await queue(test, { scope: "campaign-7:follow-up-1", to: undefined, subject: undefined, text: "Any thoughts?", follows: first });
    expect((await dispatchOutreach(test.ctx))[0]).toMatchObject({ sent: null, rejected: 1 });
    expect((await dispatchOutreach(test.ctx))[0]).toMatchObject({ skipped: 1 });
    expect((await listMessages(test)).map((row) => [row.status, row.reason])).toEqual([
      ["rejected", "mailing.rejected"],
      ["cancelled", null],
    ]);
  });

  it("rejects a message whose recipient was suppressed after it was queued, and sends the next in the same run", async () => {
    test = await createTestOutreach();
    await queue(test);
    const next = await queue(test, { to: "carol@example.org" });
    await suppressRecipient(test.ctx, "bob@example.org");
    expect((await dispatchOutreach(test.ctx))[0]).toMatchObject({ sent: next, rejected: 1 });
    expect((await listMessages(test))[0]).toMatchObject({ status: "rejected", reason: "mailing.suppressed" });
  });

  it("queues the message again with a backoff while the provider is unavailable, until the ledger gives up", async () => {
    let answer: Exclude<ProviderOutcome, { status: "sent" }> = { status: "unavailable", httpStatus: 503 };
    test = await createTestOutreach({ mailing: { maxAttempts: 2 }, now: new Date("2026-12-16T11:50:00Z"), respond: () => answer });
    await queue(test);
    expect((await dispatchOutreach(test.ctx))[0]?.halted).toBe("mailing.unavailable");
    const [row] = await listMessages(test);
    expect(row).toMatchObject({ status: "queued", attempts: 1 });
    expect(row?.not_before.toISOString()).toBe("2026-12-16T11:51:00.000Z");
    test.clock.advance(60_000);
    answer = { status: "unavailable", httpStatus: 429, retryAfterSeconds: 30 };
    await dispatchOutreach(test.ctx);
    expect((await listMessages(test))[0]).toMatchObject({ status: "rejected", reason: "mailing.unavailable", attempts: 2 });
  });

  it("honours the provider's Retry-After", async () => {
    test = await createTestOutreach({ respond: () => ({ status: "unavailable", httpStatus: 429, retryAfterSeconds: 300 }) });
    await queue(test);
    await dispatchOutreach(test.ctx);
    expect((await listMessages(test))[0]?.not_before.toISOString()).toBe("2026-12-16T12:04:00.000Z");
  });

  it("gives the attempt back and halts when the provider refuses the account", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    test = await createTestOutreach({ respond: () => ({ status: "refused", httpStatus: 403 }) });
    await queue(test);
    expect((await dispatchOutreach(test.ctx))[0]?.halted).toBe("mailing.provider_refused");
    expect((await listMessages(test))[0]).toMatchObject({ status: "queued", attempts: 0 });
  });

  it("closes a stale claim as sent when the provider finds the mail, without sending it again", async () => {
    test = await createTestOutreach();
    const id = await queue(test);
    const claimedAt = new Date("2026-12-16T11:00:00Z");
    // A crash after the provider took the mail: both claims are open, and the provider has the mail.
    await test.provider.send(
      { from: "Ann <ann@sales.example.com>", to: "bob@example.org", replyTo: null, subject: "Quick question", text: "Hello Bob", html: null, headers: {}, idempotencyKey: `outreach:campaign-7:first:${BOB_KEY}` },
      { signal: new AbortController().signal },
    );
    await test.database.client.query("UPDATE mailing.outreach_messages SET status = 'claimed', attempts = 1, claimed_at = $1", [claimedAt]);
    await test.database.client.query(
      "INSERT INTO mailing.deliveries (scope, recipient_key, kind, status, attempts, claimed_at, created_at) VALUES ('outreach:campaign-7:first', $1, 'transactional', 'claimed', 1, $2, $2)",
      [BOB_KEY, claimedAt],
    );
    expect((await dispatchOutreach(test.ctx))[0]).toMatchObject({ sent: id, halted: null });
    expect(test.provider.sent).toHaveLength(1);
    expect((await listMessages(test))[0]).toMatchObject({ id, status: "sent", attempts: 2, provider_thread_id: "thread-1", rfc_message_id: "fake-1@mail.example.net" });
  });

  it("records a message the ledger already closed as sent, after a crash before the queue was told", async () => {
    test = await createTestOutreach();
    const id = await queue(test);
    await test.database.client.query("UPDATE mailing.outreach_messages SET status = 'claimed', attempts = 1, claimed_at = $1", [new Date("2026-12-16T11:00:00Z")]);
    await test.database.client.query(
      "INSERT INTO mailing.deliveries (scope, recipient_key, kind, status, attempts, claimed_at, finished_at, provider_message_id, created_at) VALUES ('outreach:campaign-7:first', $1, 'transactional', 'sent', 1, $2, $2, 'gmail-9', $2)",
      [BOB_KEY, new Date("2026-12-16T11:00:00Z")],
    );
    expect((await dispatchOutreach(test.ctx))[0]).toMatchObject({ sent: id });
    expect(test.provider.sent).toEqual([]);
    expect((await listMessages(test))[0]).toMatchObject({ status: "sent", provider_message_id: "gmail-9", provider_thread_id: null });
  });

  it("leaves a fresh claim alone", async () => {
    test = await createTestOutreach();
    await queue(test);
    await test.database.client.query("UPDATE mailing.outreach_messages SET status = 'claimed', attempts = 1, claimed_at = $1", [new Date("2026-12-16T11:55:00Z")]);
    expect((await dispatchOutreach(test.ctx))[0]).toMatchObject({ sent: null, halted: null });
    expect(test.provider.sent).toEqual([]);
  });

  it("dispatches only the mailbox named", async () => {
    test = await createTestOutreach();
    await queue(test);
    expect(await dispatchOutreach(test.ctx, { mailbox: "support" })).toEqual([]);
    expect(test.provider.sent).toEqual([]);
  });
});
