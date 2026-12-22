// The join action without double opt-in: the channel the app resolves for the request, no
// unsubscribe link in any answer (it reaches the person only through their mailbox), and the same
// answer for a suppressed address. Next's request scope is replaced: the config
// and the database come from the test and `after` callbacks are dropped (the mail is tested elsewhere).
import type { SoftureConfig } from "@softure-ai/core";
import { getScopeFieldName, INITIAL_WAITLIST_FORM_STATE, type WaitlistOptionsInput } from "@softure-ai/waitlist";
import { joinWaitlistAction } from "@softure-ai/waitlist/next";
import { isSuppressed, suppressRecipient } from "@softure-ai/mailing/server";
import { getSignup, joinWaitlist, type WaitlistContext } from "@softure-ai/waitlist/server";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { jobs } from "@softure-ai/jobs";
import { listJobs } from "@softure-ai/jobs/testing";
import { CONFIRMATION_MAIL_QUEUE, enqueueConfirmationMail } from "@softure-ai/waitlist/jobs";
import { CLIENT, createTestWaitlist, OPTIONS, SECRET, type ConfigOptions, type TestWaitlist } from "./support.js";

interface RequestScope {
  config: SoftureConfig | undefined;
  context: WaitlistContext | undefined;
  /** How many callbacks went to `after` (the mails). */
  afterCalls: number;
}

const scope = vi.hoisted((): RequestScope => ({ config: undefined, context: undefined, afterCalls: 0 }));

vi.mock("@softure-ai/core/next", () => ({
  getSoftureConfig: () => {
    if (scope.config === undefined) throw new Error("test: no config registered");
    return scope.config;
  },
}));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers({ "x-real-ip": "192.0.2.10" })) }));
vi.mock("next/navigation", () => ({ redirect: () => undefined }));
vi.mock("next/server", () => ({ after: () => void scope.afterCalls++ }));
vi.mock("../src/next/context.ts", () => ({ getWaitlistContext: () => Promise.resolve(scope.context) }));

const ADA = "ada@example.com";

function joinForm(email = ADA): FormData {
  const form = new FormData();
  form.set("email", email);
  form.set("placement", "hero");
  form.set(getScopeFieldName("launch"), "on");
  return form;
}

describe("the join action", () => {
  let test: TestWaitlist;
  let log: MockInstance<typeof console.error>;

  async function start(options: WaitlistOptionsInput, config: ConfigOptions = {}): Promise<void> {
    test = await createTestWaitlist({ ...config, waitlist: options });
    scope.config = test.config;
    scope.context = test.ctx;
    scope.afterCalls = 0;
  }

  beforeEach(() => {
    log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(async () => {
    await test.database.close();
    vi.unstubAllEnvs();
    log.mockRestore();
  });

  it("leaves a queued confirmation mail to its job and defers nothing to after()", async () => {
    await start(
      { ...OPTIONS, doubleOptIn: true, confirmationMail: { enqueue: enqueueConfirmationMail } },
      { modules: [jobs({ queues: { [CONFIRMATION_MAIL_QUEUE]: {} } })] },
    );
    expect(await joinWaitlistAction(INITIAL_WAITLIST_FORM_STATE, joinForm())).toEqual({ status: "confirmation_sent" });
    expect(scope.afterCalls).toBe(0);
    expect(await listJobs(test.database.db)).toMatchObject([{ queue: CONFIRMATION_MAIL_QUEUE, status: "pending" }]);
  });

  it("answers a rate-limited submission with the limiter's wait, and no wait on other refusals", async () => {
    await start(OPTIONS, { buckets: { waitlist: { limit: 2, windowMinutes: 15 }, "waitlist-email": { limit: 3, windowMinutes: 60 } } });
    expect(await joinWaitlistAction(INITIAL_WAITLIST_FORM_STATE, joinForm("x"))).toEqual({
      status: "error",
      error: "waitlist.email_invalid",
      field: "email",
      email: "x",
      scopes: ["launch"],
    });
    expect(await joinWaitlistAction(INITIAL_WAITLIST_FORM_STATE, joinForm())).toEqual({ status: "ok" });
    // The test clock stands still, so the client's window has all of its 15 minutes left.
    expect(await joinWaitlistAction(INITIAL_WAITLIST_FORM_STATE, joinForm())).toEqual({
      status: "error",
      error: "security.rate_limited",
      retryAfterSeconds: 900,
      email: ADA,
      scopes: ["launch"],
    });
  });

  it("stores the channel the app resolves for the request", async () => {
    const resolveChannel = vi.fn(() => Promise.resolve("newsletter"));
    await start({ ...OPTIONS, resolveChannel });
    expect(await joinWaitlistAction(INITIAL_WAITLIST_FORM_STATE, joinForm())).toEqual({ status: "ok" });
    expect(resolveChannel).toHaveBeenCalledWith({ config: test.config });
    expect(await getSignup(test.ctx, ADA)).toMatchObject({ channel: "newsletter" });
  });

  it("signs up without a channel when the resolver throws or returns something the table cannot hold, and logs only the kind", async () => {
    await start({
      ...OPTIONS,
      resolveChannel: () => {
        throw new Error("secret detail");
      },
    });
    expect(await joinWaitlistAction(INITIAL_WAITLIST_FORM_STATE, joinForm())).toEqual({ status: "ok" });
    expect(await getSignup(test.ctx, ADA)).toMatchObject({ channel: null });
    expect(log.mock.calls.flat().join(" ")).not.toContain("secret detail");
    await test.database.close();

    await start({ ...OPTIONS, resolveChannel: () => "with space" });
    expect(await joinWaitlistAction(INITIAL_WAITLIST_FORM_STATE, joinForm())).toEqual({ status: "ok" });
    expect(await getSignup(test.ctx, ADA)).toMatchObject({ channel: null });
    expect(log).toHaveBeenLastCalledWith(expect.stringContaining("resolveChannel returned a value that is not a channel"));
  });

  it("stores no channel without a resolver", async () => {
    await start(OPTIONS);
    expect(await joinWaitlistAction(INITIAL_WAITLIST_FORM_STATE, joinForm())).toEqual({ status: "ok" });
    expect(await getSignup(test.ctx, ADA)).toMatchObject({ channel: null });
  });

  it("gives no unsubscribe link even to the request that created the sign-up: only the mailbox gets it", async () => {
    vi.stubEnv("MAILING_UNSUBSCRIBE_SECRET", SECRET);
    await start({ ...OPTIONS, unsubscribeLinkOnSuccess: true });
    expect(await joinWaitlistAction(INITIAL_WAITLIST_FORM_STATE, joinForm())).toEqual({ status: "ok" });
    expect(await getSignup(test.ctx, ADA)).not.toBeNull();
  });

  it("gives no unsubscribe link for an address already on the list, so nobody gets another person's link", async () => {
    vi.stubEnv("MAILING_UNSUBSCRIBE_SECRET", SECRET);
    await start({ ...OPTIONS, unsubscribeLinkOnSuccess: true });
    await joinWaitlistAction(INITIAL_WAITLIST_FORM_STATE, joinForm());
    expect(await joinWaitlistAction(INITIAL_WAITLIST_FORM_STATE, joinForm(" Ada@Example.com "))).toEqual({ status: "ok" });
  });

  it("returns no link when the option is off, and none for a request waiting for its confirmation", async () => {
    vi.stubEnv("MAILING_UNSUBSCRIBE_SECRET", SECRET);
    await start(OPTIONS);
    expect(await joinWaitlistAction(INITIAL_WAITLIST_FORM_STATE, joinForm())).toEqual({ status: "ok" });
    await test.database.close();
    await start({ ...OPTIONS, unsubscribeLinkOnSuccess: true, doubleOptIn: true });
    expect(await joinWaitlistAction(INITIAL_WAITLIST_FORM_STATE, joinForm())).toEqual({ status: "confirmation_sent" });
  });

  it("answers a suppressed address like a known one, without an unsubscribe link, writes nothing and sends no mail", async () => {
    vi.stubEnv("MAILING_UNSUBSCRIBE_SECRET", SECRET);
    await start({ ...OPTIONS, unsubscribeLinkOnSuccess: true });
    await joinWaitlistAction(INITIAL_WAITLIST_FORM_STATE, joinForm("bob@example.com"));
    const known = await joinWaitlistAction(INITIAL_WAITLIST_FORM_STATE, joinForm("bob@example.com"));
    const mailsBefore = scope.afterCalls;
    await suppressRecipient(test.ctx, ADA, "page");

    const suppressed = await joinWaitlistAction(INITIAL_WAITLIST_FORM_STATE, joinForm(" Ada@Example.com "));
    expect(suppressed).toEqual({ status: "ok" });
    expect(suppressed).toEqual(known);
    expect(scope.afterCalls).toBe(mailsBefore);
    expect(await getSignup(test.ctx, ADA)).toBeNull();
    expect(await isSuppressed(test.ctx, ADA)).toBe(true);
  });

  it("runs with the deprecated option and no unsubscribe secret", async () => {
    vi.stubEnv("MAILING_UNSUBSCRIBE_SECRET", "");
    await start({ ...OPTIONS, unsubscribeLinkOnSuccess: true });
    const joined = await joinWaitlist(test.ctx, { email: ADA, scopes: ["launch"], placement: "hero", clientKey: CLIENT });
    expect(joined.ok).toBe(true);
  });
});
