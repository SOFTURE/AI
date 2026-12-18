// The admin page of one-to-one mail: the read API (mailboxes with budget and last sync, the queue, the replies), the
// rows in the app's copy, and the page and cancel action with Next's request scope replaced: `notFound` throws,
// `revalidatePath` is recorded, the guard is a stub, and the config hands the test PGlite to the page and the action.
import { createTestClock, defineSoftureConfig, err, ok, type SoftureConfig, type TestClock } from "@softure-ai/core";
import { clearSoftureConfig, registerSoftureConfig } from "@softure-ai/core/next";
import { closeConfiguredDatabases, createPgliteHandle } from "@softure-ai/db";
import { createTestDatabase, type TestDatabase } from "@softure-ai/db/testing";
import { mailing, mailingMessages, type MailingOptionsInput, type MailingPanelGuard } from "@softure-ai/mailing";
import { cancelOutreachAction, getOutreachStatusFilter, MailingPage, toOutreachPanelData } from "@softure-ai/mailing/next";
import { getOutreachOverview, listOutreachQueue, listOutreachReplies, queueOutreach, type OutreachContext } from "@softure-ai/mailing/server";
import { fakeMailboxReader, fakeMailProvider } from "@softure-ai/mailing/testing";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const scope = vi.hoisted(() => ({ isAdmin: true, checkedRoles: [] as string[], revalidated: [] as string[] }));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("test: notFound");
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => {
    scope.revalidated.push(path);
  },
}));

const guard: MailingPanelGuard = {
  requireRole: (role) => {
    scope.checkedRoles.push(role);
    if (!scope.isAdmin) throw new Error("test: notFound");
    return Promise.resolve({ id: "admin-1" });
  },
  authorizeRole: (role) => {
    scope.checkedRoles.push(role);
    return Promise.resolve(scope.isAdmin ? ok({ id: "admin-1" }) : err("auth.forbidden"));
  },
};

/** Wednesday 2026-12-16, 09:00 in Warsaw: inside the 08:00 to 13:00 window. */
const NOW = new Date("2026-12-16T08:00:00Z");
const messages = mailingMessages.en;

interface TestAdmin {
  readonly ctx: OutreachContext;
  readonly clock: TestClock;
  readonly database: TestDatabase;
}

function createConfig(options: Partial<MailingOptionsInput>): SoftureConfig {
  return defineSoftureConfig({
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
            provider: fakeMailProvider(),
            reader: fakeMailboxReader(),
            pacing: { timeZone: "Europe/Warsaw", window: { start: "08:00", end: "13:00" }, dailyCap: 20, warmup: [], minGapMinutes: 0 },
          },
          support: { from: "help@example.com", provider: fakeMailProvider() },
          inbox: { from: "inbox@example.com", provider: fakeMailProvider(), reader: fakeMailboxReader() },
        },
        ...options,
      }),
    ],
  });
}

async function createTestAdmin(options: Partial<MailingOptionsInput> = { panelGuard: guard, panelRole: "ops" }): Promise<TestAdmin> {
  const config = createConfig(options);
  const database = await createTestDatabase(config.modules);
  const clock = createTestClock(NOW);
  return { ctx: { db: database.db, clock, config }, clock, database };
}

/** Registers the test's config for the page and the action, on the test's PGlite. */
function register(test: TestAdmin): void {
  const client = test.database.client;
  registerSoftureConfig(defineSoftureConfig({ ...test.ctx.config, modules: [...test.ctx.config.modules], database: { url: "pglite://", handle: () => createPgliteHandle(client) } }));
}

async function queue(test: TestAdmin, scope: string, to: string): Promise<string> {
  const result = await queueOutreach(test.ctx, { mailbox: "sales", scope, to, subject: "Quick question", text: "Hello" });
  if (!result.ok) throw new Error(`queue failed: ${result.error}`);
  return result.value.id;
}

async function addReply(test: TestAdmin, input: { messageId: string; kind: string; text: string; receivedAt: Date }): Promise<void> {
  await test.database.client.query(
    "INSERT INTO mailing.outreach_replies (id, mailbox, provider_message_id, message_id, kind, received_at, text_body, created_at) VALUES (gen_random_uuid(), 'sales', $1, $2, $3, $4, $5, $4)",
    [`in-${input.kind}`, input.messageId, input.kind, input.receivedAt, input.text],
  );
}

function form(fields: Readonly<Record<string, string>>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

afterEach(async () => {
  clearSoftureConfig();
  // The configured handle wraps the test PGlite, so closing it closes the test database too.
  await closeConfiguredDatabases();
  scope.isAdmin = true;
  scope.checkedRoles.length = 0;
  scope.revalidated.length = 0;
});

describe("the admin read API", () => {
  let test: TestAdmin;
  afterEach(() => test.database.close());

  it("lists mailboxes that pace or read mail with today's budget and the last sync", async () => {
    test = await createTestAdmin();
    await queue(test, "campaign-7:first", "bob@example.org");
    await test.database.client.query("INSERT INTO mailing.outreach_syncs (mailbox, synced_at, outcome, gap_at) VALUES ('inbox', $1, 'gap', $1)", [NOW]);
    expect(await getOutreachOverview(test.ctx)).toEqual([
      {
        mailbox: "sales",
        from: "Ann <ann@sales.example.com>",
        budget: { mailbox: "sales", date: "2026-12-16", dayOff: null, dayCap: 20, sentToday: 0, dueNow: expect.any(Number) as number, queued: 1 },
        readsReplies: true,
        sync: null,
      },
      { mailbox: "inbox", from: "inbox@example.com", budget: null, readsReplies: true, sync: { syncedAt: NOW, outcome: "gap", gapAt: NOW } },
    ]);
  });

  it("lists the queue newest first, by state, and the replies with their message and an excerpt", async () => {
    test = await createTestAdmin();
    const first = await queue(test, "campaign-7:first", "bob@example.org");
    test.clock.advance(1_000);
    const second = await queue(test, "campaign-7:first", "carol@example.org");
    await test.database.client.query("UPDATE mailing.outreach_messages SET status = 'cancelled' WHERE id = $1", [first]);
    expect((await listOutreachQueue(test.ctx)).map((item) => [item.id, item.status, item.isFollowUp])).toEqual([
      [second, "queued", false],
      [first, "cancelled", false],
    ]);
    expect((await listOutreachQueue(test.ctx, { status: "cancelled" })).map((item) => item.id)).toEqual([first]);
    expect(await listOutreachQueue(test.ctx, { limit: 1 })).toHaveLength(1);
    await addReply(test, { messageId: second, kind: "reply", text: "x".repeat(300), receivedAt: NOW });
    await addReply(test, { messageId: second, kind: "opt-out", text: "Stop", receivedAt: new Date(NOW.getTime() + 1_000) });
    const replies = await listOutreachReplies(test.ctx);
    expect(replies.map((reply) => [reply.kind, reply.toAddress, reply.scope, reply.excerpt.length])).toEqual([
      ["opt-out", "carol@example.org", "campaign-7:first", 4],
      ["reply", "carol@example.org", "campaign-7:first", 200],
    ]);
  });
});

describe("toOutreachPanelData", () => {
  const format = { messages, config: { locale: "en", timezone: "UTC" }, panel: "/admin/mailing" } as const;

  it("writes the budget, the sync, a gap, the queue lines and the reply in the app's copy", () => {
    const data = toOutreachPanelData(
      {
        mailboxes: [
          {
            mailbox: "sales",
            from: "ann@example.com",
            budget: { mailbox: "sales", date: "2026-12-16", dayOff: null, dayCap: 20, sentToday: 3, dueNow: 1, queued: 4 },
            readsReplies: true,
            sync: { syncedAt: NOW, outcome: "ok", gapAt: NOW },
          },
          { mailbox: "support", from: "help@example.com", budget: null, readsReplies: false, sync: null },
        ],
        queue: [
          {
            id: "m-1",
            mailbox: "sales",
            scope: "c:follow-up",
            toAddress: "bob@example.org",
            status: "skipped",
            isFollowUp: true,
            notBefore: NOW,
            attempts: 0,
            reason: "mailing.thread_replied",
            sentAt: null,
            createdAt: NOW,
          },
          { id: "m-2", mailbox: "sales", scope: "c:first", toAddress: "ann@example.org", status: "queued", isFollowUp: false, notBefore: NOW, attempts: 2, reason: null, sentAt: null, createdAt: NOW },
        ],
        replies: [{ id: "r-1", mailbox: "sales", kind: "bounce", receivedAt: NOW, excerpt: "Address not found", messageId: "m-1", scope: "c:first", toAddress: "bob@example.org" }],
        status: "queued",
      },
      format,
    );
    expect(data.mailboxes).toEqual([
      {
        mailbox: "sales",
        heading: "sales: ann@example.com",
        details: ["Today (2026-12-16): 3 of 20 sent, 1 due now, 4 queued", "Replies read Dec 16, 2026, 8:00 AM: OK"],
        needsAttention: false,
        gapNotice: "Some replies were not read: the sync at Dec 16, 2026, 8:00 AM found its point expired",
      },
      { mailbox: "support", heading: "support: help@example.com", details: ["Takes no one-to-one mail", "Replies are not read"], needsAttention: false, gapNotice: null },
    ]);
    expect(data.queue).toEqual([
      {
        id: "m-1",
        heading: "bob@example.org, c:follow-up",
        status: "skipped",
        statusLabel: "Skipped",
        details: ["Follow-up", "From sales", "Not before Dec 16, 2026, 8:00 AM", `Reason: ${messages.errors.mailing.thread_replied}`],
        canCancel: false,
      },
      { id: "m-2", heading: "ann@example.org, c:first", status: "queued", statusLabel: "Queued", details: ["From sales", "Not before Dec 16, 2026, 8:00 AM", "Attempts: 2"], canCancel: true },
    ]);
    expect(data.filters.filter((filter) => filter.isCurrent)).toEqual([{ label: "Queued", href: "/admin/mailing?status=queued", isCurrent: true }]);
    expect(data.filters[0]).toEqual({ label: "All", href: "/admin/mailing", isCurrent: false });
    expect(data.replies).toEqual([
      { id: "r-1", heading: "bob@example.org, c:first", kind: "bounce", kindLabel: "Bounce", excerpt: "Address not found", details: ["Received Dec 16, 2026, 8:00 AM in sales"] },
    ]);
  });

  it("says why a day off sends nothing instead of the cap", () => {
    const mailbox = { from: "ann@example.com", readsReplies: false, sync: null } as const;
    const budget = { date: "2026-12-24", dayCap: 0, sentToday: 0, dueNow: 0, queued: 3 } as const;
    const data = toOutreachPanelData(
      {
        mailboxes: [
          { ...mailbox, mailbox: "sales", budget: { ...budget, mailbox: "sales", dayOff: "holiday" } },
          { ...mailbox, mailbox: "ops", budget: { ...budget, mailbox: "ops", dayOff: "weekday" } },
        ],
        queue: [],
        replies: [],
        status: null,
      },
      format,
    );
    expect(data.mailboxes.map((item) => item.details[0])).toEqual([
      "Today (2026-12-24): no sending, a holiday; 3 queued",
      "Today (2026-12-24): no sending, outside the window's weekdays; 3 queued",
    ]);
  });

  it("marks a mailbox whose last sync failed, and reads the status filter from the query", () => {
    const data = toOutreachPanelData(
      { mailboxes: [{ mailbox: "inbox", from: "i@example.com", budget: null, readsReplies: true, sync: { syncedAt: NOW, outcome: "refused", gapAt: null } }], queue: [], replies: [], status: null },
      format,
    );
    expect(data.mailboxes[0]).toMatchObject({ needsAttention: true, gapNotice: null, details: ["Takes no one-to-one mail", "Replies read Dec 16, 2026, 8:00 AM: the mailbox refused access"] });
    expect(getOutreachStatusFilter({ status: "sent" })).toBe("sent");
    expect(getOutreachStatusFilter({ status: "nope" })).toBeNull();
    expect(getOutreachStatusFilter({ status: ["sent"] })).toBeNull();
    expect(getOutreachStatusFilter({})).toBeNull();
  });
});

describe("MailingPage", () => {
  it("shows mailboxes, the queue with Cancel, replies and deliverability for the panel role", async () => {
    const test = await createTestAdmin();
    register(test);
    const id = await queue(test, "campaign-7:first", "bob@example.org");
    await addReply(test, { messageId: id, kind: "reply", text: "Sounds good, call me.", receivedAt: NOW });
    const html = renderToStaticMarkup(await MailingPage({ searchParams: Promise.resolve({ status: "queued" }) }));
    expect(scope.checkedRoles).toEqual(["ops"]);
    expect(html).toContain("sales: Ann &lt;ann@sales.example.com&gt;");
    expect(html).toContain("bob@example.org, campaign-7:first");
    expect(html).toContain(`value="${id}"`);
    expect(html).toContain(">Cancel<");
    expect(html).toContain('href="/admin/mailing?status=queued" class="sft:text-accent sft:underline" aria-current="page">Queued<');
    expect(html).toContain("Sounds good, call me.");
    expect(html).toContain(messages.deliverability.empty);
  });

  it("is not found without a guard and for anyone without the role", async () => {
    const unguarded = await createTestAdmin({});
    register(unguarded);
    await expect(MailingPage()).rejects.toThrow("test: notFound");
    clearSoftureConfig();
    await closeConfiguredDatabases();
    const test = await createTestAdmin();
    register(test);
    scope.isAdmin = false;
    await expect(MailingPage()).rejects.toThrow("test: notFound");
  });
});

describe("cancelOutreachAction", () => {
  it("cancels a queued message for the panel role and revalidates the page", async () => {
    const test = await createTestAdmin();
    register(test);
    const id = await queue(test, "campaign-7:first", "bob@example.org");
    expect(await cancelOutreachAction({ status: "idle" }, form({ id }))).toEqual({ status: "ok" });
    expect((await listOutreachQueue(test.ctx))[0]?.status).toBe("cancelled");
    expect(scope.revalidated).toEqual(["/admin/mailing"]);
    expect(await cancelOutreachAction({ status: "idle" }, form({ id }))).toEqual({ status: "error", error: "mailing.not_cancellable" });
    expect(await cancelOutreachAction({ status: "idle" }, form({ id: "not-an-id" }))).toEqual({ status: "error", error: "mailing.not_cancellable" });
    expect(scope.revalidated).toEqual(["/admin/mailing"]);
  });

  it("refuses anyone without the role, and everyone without a guard, before reading the form", async () => {
    const test = await createTestAdmin();
    register(test);
    const id = await queue(test, "campaign-7:first", "bob@example.org");
    scope.isAdmin = false;
    expect(await cancelOutreachAction({ status: "idle" }, form({ id }))).toEqual({ status: "error", error: "auth.forbidden" });
    clearSoftureConfig();
    await closeConfiguredDatabases();
    const unguarded = await createTestAdmin({});
    register(unguarded);
    const other = await queue(unguarded, "campaign-7:first", "bob@example.org");
    expect(await cancelOutreachAction({ status: "idle" }, form({ id: other }))).toEqual({ status: "error", error: "auth.forbidden" });
    expect((await listOutreachQueue(unguarded.ctx))[0]?.status).toBe("queued");
  });
});
