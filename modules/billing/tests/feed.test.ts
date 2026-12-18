// The sales feed (#1827) on PGlite: every change billing records appends its events in its own transaction (a
// repeated delivery appends none), the reader pages them oldest first by an opaque cursor exactly once, with the
// account's e-mail and channel, and the privacy erase takes an account's events out of the feed.
import type { BillingOptionsInput } from "@softure-ai/billing";
import {
  decodeFeedCursor,
  deleteBillingUserData,
  encodeFeedCursor,
  exportBillingUserData,
  extendTrialManually,
  failRefund,
  getFeedPlans,
  grantLifetimeManually,
  grantPaymentRequest,
  grantPlanManually,
  isBillingAdmin,
  readBillingFeed,
  recordPayment,
  recordPaymentRequest,
  refundPayment,
  revokeManualGrant,
  type BillingFeedEvent,
} from "@softure-ai/billing/server";
import { grantRole } from "@softure-ai/auth/server";
import { err } from "@softure-ai/core";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAccount, createTestBilling, NOW, type TestBilling } from "./support.js";

const PLANS: BillingOptionsInput["plans"] = [
  { id: "monthly", name: { en: "Monthly" }, price: { amount: 2900, currency: "PLN" }, period: "month" },
  { id: "lifetime", name: { en: "Lifetime" }, price: { amount: 49900, currency: "PLN" }, period: "lifetime" },
];
const INVOICE = { name: "Ada Lovelace Ltd", taxId: "PL1234567890", address: "1 Analytical Way, London" };
/** The end of a 14-day trial begun at NOW, and of a month paid after it. */
const TRIAL_END = new Date("2026-10-16T22:00:00Z");
const MONTH_AFTER_TRIAL = new Date("2026-11-16T23:00:00Z");

const checkout = (userId: string, overrides: Partial<Parameters<typeof recordPayment>[1]> = {}) => ({
  provider: "stripe",
  checkoutId: "cs_test_1",
  paymentId: "pi_test_1",
  userId,
  planId: "monthly",
  amount: 2900,
  currency: "PLN",
  ...overrides,
});

/** The fields a test compares: everything but the generated id. */
function describeEvent(event: BillingFeedEvent): Omit<BillingFeedEvent, "id"> {
  const { id, ...rest } = event;
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  return rest;
}

describe("sales feed", () => {
  let test: TestBilling;
  let adaId: string;

  async function readAll(): Promise<BillingFeedEvent[]> {
    const page = await readBillingFeed(test.ctx, { limit: 500 });
    if (!page.ok) throw new Error(`reading the feed failed with ${page.error}`);
    return [...page.value.events];
  }

  beforeEach(async () => {
    test = await createTestBilling({ plans: PLANS });
    adaId = await createAccount(test, "ada@example.com");
  });
  afterEach(async () => {
    await test.database.close();
    vi.restoreAllMocks();
  });

  describe("writers", () => {
    it("records a provider payment and the access it granted, once for a repeated delivery", async () => {
      await recordPayment(test.ctx, checkout(adaId));
      await recordPayment(test.ctx, checkout(adaId));

      expect((await readAll()).map(describeEvent)).toEqual([
        {
          type: "payment.recorded",
          occurredAt: NOW,
          accountId: adaId,
          email: "ada@example.com",
          planId: "monthly",
          amount: 2900,
          currency: "PLN",
          provider: "stripe",
          providerReference: "cs_test_1",
          invoice: null,
          endsAt: null,
          channel: null,
        },
        {
          type: "access.granted",
          occurredAt: NOW,
          accountId: adaId,
          email: "ada@example.com",
          planId: "monthly",
          amount: null,
          currency: null,
          provider: null,
          providerReference: null,
          invoice: null,
          endsAt: MONTH_AFTER_TRIAL,
          channel: null,
        },
      ]);
    });

    it("shows a partial refund by the money it adds, the full refund after it, and nothing for a stale delivery", async () => {
      await recordPayment(test.ctx, checkout(adaId));
      await refundPayment(test.ctx, { provider: "stripe", paymentId: "pi_test_1", amountRefunded: 900 });
      await refundPayment(test.ctx, { provider: "stripe", paymentId: "pi_test_1", amountRefunded: 900 });
      await refundPayment(test.ctx, { provider: "stripe", paymentId: "pi_test_1" });

      expect((await readAll()).map((event) => [event.type, event.amount, event.providerReference])).toEqual([
        ["payment.recorded", 2900, "cs_test_1"],
        ["access.granted", null, null],
        ["payment.refunded", 900, "cs_test_1"],
        ["access.refunded", null, null],
        ["payment.refunded", 2000, "cs_test_1"],
        ["access.refunded", null, null],
      ]);
    });

    it("records a failed refund once and gives the access back", async () => {
      await recordPayment(test.ctx, checkout(adaId));
      test.clock.set(new Date("2026-10-04T08:00:00Z"));
      await refundPayment(test.ctx, { provider: "stripe", paymentId: "pi_test_1", observedAt: new Date("2026-10-04T08:00:00Z") });
      const failure = {
        provider: "stripe",
        paymentId: "pi_test_1",
        refundId: "re_test_1",
        amount: 2900,
        refundCreatedAt: new Date("2026-10-04T07:59:00Z"),
        failedAt: new Date("2026-10-05T08:00:00Z"),
      };
      await failRefund(test.ctx, failure);
      await failRefund(test.ctx, failure);

      expect((await readAll()).map((event) => [event.type, event.amount])).toEqual([
        ["payment.recorded", 2900],
        ["access.granted", null],
        ["payment.refunded", 2900],
        ["access.refunded", null],
        ["refund.failed", 2900],
        ["access.granted", null],
      ]);
    });

    it("records a granted invoice request as a manual payment with its invoice details", async () => {
      await recordPaymentRequest(test.ctx, { userId: adaId, planId: "monthly", invoice: INVOICE, price: { amount: 2500, currency: "PLN" } });
      const [request] = (await test.database.client.query<{ id: string }>("SELECT id FROM billing.payment_requests")).rows;
      if (request === undefined) throw new Error("the request was not stored");

      const granted = await grantPaymentRequest(test.ctx, { requestId: request.id, adminId: null });
      if (!granted.ok) throw new Error(`the grant failed with ${granted.error}`);

      const [payment, access] = await readAll();
      expect(payment).toMatchObject({
        type: "payment.recorded",
        planId: "monthly",
        amount: 2500,
        currency: "PLN",
        provider: "manual",
        providerReference: granted.value.grantId,
        invoice: { name: "Ada Lovelace Ltd", taxId: "PL1234567890", address: "1 Analytical Way, London" },
      });
      expect(access).toMatchObject({ type: "access.granted", planId: "monthly", invoice: null, endsAt: MONTH_AFTER_TRIAL });
    });

    it("records a revoked manual grant as refunded for its price, and lifetime access given away as access only", async () => {
      const granted = await grantPlanManually(test.ctx, { userId: adaId, planId: "monthly", adminId: null });
      if (!granted.ok) throw new Error(`the grant failed with ${granted.error}`);
      await revokeManualGrant(test.ctx, { grantId: granted.value.grantId, adminId: null });
      await grantLifetimeManually(test.ctx, { userId: adaId, adminId: null });

      expect((await readAll()).map((event) => [event.type, event.amount, event.provider, event.invoice])).toEqual([
        ["payment.recorded", 2900, "manual", null],
        ["access.granted", null, null, null],
        ["payment.refunded", 2900, "manual", null],
        ["access.refunded", null, null, null],
        ["access.granted", null, null, null],
      ]);
    });

    it("records a trial extension with its new end, and nothing for a refused one", async () => {
      const until = new Date("2026-10-30T22:00:00Z");
      await extendTrialManually(test.ctx, { userId: adaId, until, adminId: null });
      await extendTrialManually(test.ctx, { userId: adaId, until: TRIAL_END, adminId: null });

      expect((await readAll()).map((event) => [event.type, event.planId, event.endsAt])).toEqual([["access.trial_extended", null, until]]);
    });
  });

  describe("reader", () => {
    it("pages every event exactly once, in order, across accounts and kinds, and reads on from the last cursor", async () => {
      const graceId = await createAccount(test, "grace@example.com");
      await recordPayment(test.ctx, checkout(adaId));
      await recordPayment(test.ctx, checkout(graceId, { checkoutId: "cs_test_2", paymentId: "pi_test_2" }));
      await refundPayment(test.ctx, { provider: "stripe", paymentId: "pi_test_1" });
      const all = await readAll();

      const seen: BillingFeedEvent[] = [];
      let after: string | null = null;
      for (;;) {
        const page = await readBillingFeed(test.ctx, { after, limit: 2 });
        if (!page.ok) throw new Error(`reading the feed failed with ${page.error}`);
        seen.push(...page.value.events);
        after = page.value.cursor;
        if (!page.value.hasMore) break;
      }

      expect(seen).toEqual(all);
      expect(all.map((event) => [event.type, event.email])).toEqual([
        ["payment.recorded", "ada@example.com"],
        ["access.granted", "ada@example.com"],
        ["payment.recorded", "grace@example.com"],
        ["access.granted", "grace@example.com"],
        ["payment.refunded", "ada@example.com"],
        ["access.refunded", "ada@example.com"],
      ]);
      expect(new Set(all.map((event) => event.id)).size).toBe(6);
      // Nothing new: an empty page that keeps the cursor. A later event comes after it.
      expect(await readBillingFeed(test.ctx, { after })).toEqual({ ok: true, value: { events: [], cursor: after, hasMore: false } });
      await extendTrialManually(test.ctx, { userId: graceId, until: new Date("2026-10-30T22:00:00Z"), adminId: null });
      const next = await readBillingFeed(test.ctx, { after });
      expect(next.ok && next.value.events.map((event) => event.type)).toEqual(["access.trial_extended"]);
    });

    it("gives the same events with the same ids when a consumer re-reads from a cursor", async () => {
      await recordPayment(test.ctx, checkout(adaId));
      const first = await readBillingFeed(test.ctx, { limit: 1 });
      if (!first.ok) throw new Error("reading the feed failed");
      const again = await readBillingFeed(test.ctx, { after: first.value.cursor });
      const repeated = await readBillingFeed(test.ctx, { after: first.value.cursor });
      expect(again).toEqual(repeated);
      expect(again.ok && again.value.events.map((event) => event.type)).toEqual(["access.granted"]);
    });

    it("refuses a cursor it never issued and a limit out of range", async () => {
      expect(await readBillingFeed(test.ctx, { after: "not-a-cursor" })).toEqual(err("billing.feed_cursor_invalid"));
      expect(await readBillingFeed(test.ctx, { after: "f0" })).toEqual(err("billing.feed_cursor_invalid"));
      expect(await readBillingFeed(test.ctx, { limit: 0 })).toEqual(err("billing.feed_limit_invalid"));
      expect(await readBillingFeed(test.ctx, { limit: 501 })).toEqual(err("billing.feed_limit_invalid"));
      expect(await readBillingFeed(test.ctx, { limit: 1.5 })).toEqual(err("billing.feed_limit_invalid"));
    });

    it("encodes cursors opaquely and decodes only its own", () => {
      expect(encodeFeedCursor(1)).toBe("f1");
      expect(decodeFeedCursor(encodeFeedCursor(123_456_789))).toBe(123_456_789);
      expect([decodeFeedCursor(""), decodeFeedCursor("f"), decodeFeedCursor("F1"), decodeFeedCursor("f-1")]).toEqual([null, null, null, null]);
    });

    it("adds the channel the app resolves, once per account and page, and null when the resolver throws", async () => {
      const resolve = vi.fn((accountId: string) => (accountId === adaId ? "outbound" : Promise.reject(new Error("crm down"))));
      test = await createTestBilling({ plans: PLANS, getAccountChannel: resolve });
      adaId = await createAccount(test, "ada@example.com");
      const graceId = await createAccount(test, "grace@example.com");
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
      await recordPayment(test.ctx, checkout(adaId));
      await recordPayment(test.ctx, checkout(graceId, { checkoutId: "cs_test_2", paymentId: "pi_test_2" }));

      expect((await readAll()).map((event) => [event.email, event.channel])).toEqual([
        ["ada@example.com", "outbound"],
        ["ada@example.com", "outbound"],
        ["grace@example.com", null],
        ["grace@example.com", null],
      ]);
      expect(resolve).toHaveBeenCalledTimes(2);
      expect(log.mock.calls.join("\n")).not.toContain("crm down");
    });

    it("lists the configured plans with their prices and periods", () => {
      expect(getFeedPlans(test.config)).toEqual([
        { id: "monthly", name: { en: "Monthly" }, price: { amount: 2900, currency: "PLN" }, period: { unit: "month", count: 1 } },
        { id: "lifetime", name: { en: "Lifetime" }, price: { amount: 49900, currency: "PLN" }, period: { unit: "lifetime" } },
      ]);
    });

    it("knows a billing admin by role row and by adminEmails, and nobody else", async () => {
      const graceId = await createAccount(test, "grace@example.com");
      expect(await grantRole(test.ctx, { userId: graceId, role: "admin" })).toMatchObject({ ok: true });
      expect([await isBillingAdmin(test.ctx, graceId), await isBillingAdmin(test.ctx, adaId), await isBillingAdmin(test.ctx, "00000000-0000-4000-8000-000000000000")]).toEqual([true, false, false]);
    });
  });

  describe("backfill (migration 0014)", () => {
    const MIGRATION = readFileSync(new URL("../migrations/0014_create_feed_events.sql", import.meta.url), "utf8");
    /** The migration's INSERT, run again over what is stored now. */
    const BACKFILL = MIGRATION.slice(MIGRATION.indexOf("INSERT INTO"));

    it("rebuilds the money events recorded before it, in the order they happened, and no access events", async () => {
      await recordPayment(test.ctx, checkout(adaId));
      test.clock.set(new Date("2026-10-04T08:00:00Z"));
      await refundPayment(test.ctx, { provider: "stripe", paymentId: "pi_test_1", amountRefunded: 900, observedAt: new Date("2026-10-04T08:00:00Z") });
      test.clock.set(new Date("2026-10-05T08:00:00Z"));
      await failRefund(test.ctx, { provider: "stripe", paymentId: "pi_test_1", refundId: "re_test_1", amount: 900, refundCreatedAt: new Date("2026-10-04T07:00:00Z"), failedAt: new Date("2026-10-05T08:00:00Z") });
      test.clock.set(new Date("2026-10-06T08:00:00Z"));
      const granted = await grantPlanManually(test.ctx, { userId: adaId, planId: "monthly", adminId: null });
      if (!granted.ok) throw new Error(`the grant failed with ${granted.error}`);
      test.clock.set(new Date("2026-10-07T08:00:00Z"));
      await revokeManualGrant(test.ctx, { grantId: granted.value.grantId, adminId: null });
      await test.database.client.query("DELETE FROM billing.feed_events");

      await test.database.client.exec(`SET search_path TO billing; ${BACKFILL}; SET search_path TO public`);

      expect((await readAll()).map((event) => [event.type, event.occurredAt.toISOString(), event.amount, event.provider])).toEqual([
        ["payment.recorded", "2026-10-03T08:00:00.000Z", 2900, "stripe"],
        ["refund.failed", "2026-10-05T08:00:00.000Z", 900, "stripe"],
        ["payment.recorded", "2026-10-06T08:00:00.000Z", 2900, "manual"],
        ["payment.refunded", "2026-10-07T08:00:00.000Z", 2900, "manual"],
      ]);
    });
  });

  describe("privacy", () => {
    it("exports an account's events and takes them out of the feed on erase", async () => {
      const graceId = await createAccount(test, "grace@example.com");
      await recordPayment(test.ctx, checkout(adaId));
      await recordPayment(test.ctx, checkout(graceId, { checkoutId: "cs_test_2", paymentId: "pi_test_2" }));

      const exported = await exportBillingUserData(test.ctx, adaId);
      expect(exported.ok && exported.value.feedEvents.map((event) => event.type)).toEqual(["payment.recorded", "access.granted"]);

      await test.ctx.db.transaction((tx) => deleteBillingUserData({ ...test.ctx, db: tx }, adaId));
      expect((await readAll()).map((event) => event.email)).toEqual(["grace@example.com", "grace@example.com"]);
    });

    it("drops an account's events with the account", async () => {
      await recordPayment(test.ctx, checkout(adaId));
      await test.database.client.query("DELETE FROM auth.users WHERE id = $1", [adaId]);
      expect(await readAll()).toEqual([]);
    });
  });
});
