// The sales feed on PGlite (issue #1827): every recorded sale change appends one event in its own transaction, a
// refusal or a repeated delivery appends none, and `listSalesEvents` pages through them exactly once, in order. Per
// payment, what the refund events take minus what the failures give back is the payment's refunded total.
import { type BillingOptionsInput } from "@softure-ai/billing";
import {
  decodeSalesCursor,
  dismissPaymentRequest,
  encodeSalesCursor,
  extendTrialManually,
  failRefund,
  grantLifetimeManually,
  grantPlanManually,
  listSalesEvents,
  recordPayment,
  recordPaymentRequest,
  refundPayment,
  revokeManualGrant,
  SALES_FEED_MAX_LIMIT,
  type SalesEvent,
} from "@softure-ai/billing/server";
import { eraseUserData } from "@softure-ai/privacy/server";
import { err } from "@softure-ai/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAccount, createTestBilling, NOW, type BillingInput, type TestBilling } from "./support.js";

const PLANS: BillingOptionsInput["plans"] = [
  { id: "monthly", name: { en: "Monthly" }, price: { amount: 2900, currency: "PLN" }, period: "month" },
  { id: "lifetime", name: { en: "Lifetime" }, price: { amount: 49900, currency: "PLN" }, period: "lifetime" },
];
const DAY = 86_400_000;
const LATER = new Date(NOW.getTime() + DAY);
/** Midnight starting 17 October in Warsaw: the end of the 14-day trial begun at NOW. */
const TRIAL_END = new Date("2026-10-16T22:00:00Z");
/** Midnight starting 17 November in Warsaw (CET): one month after the trial. */
const MONTH_AFTER_TRIAL = new Date("2026-11-16T23:00:00Z");
const INVOICE = { name: "Acme Sp. z o.o.", taxId: "PL5260001246", address: "ul. Prosta 1, 00-001 Warszawa" };

function paid(userId: string, overrides: Partial<Parameters<typeof recordPayment>[1]> = {}): Parameters<typeof recordPayment>[1] {
  return { provider: "stripe", checkoutId: "cs_test_a1", paymentId: "pi_test_a1", userId, planId: "monthly", amount: 2900, currency: "PLN", ...overrides };
}

async function readAll(test: TestBilling, limit = SALES_FEED_MAX_LIMIT): Promise<SalesEvent[]> {
  const events: SalesEvent[] = [];
  let after: string | undefined;
  for (;;) {
    const page = await listSalesEvents(test.ctx, { ...(after === undefined ? {} : { after }), limit });
    if (!page.ok) throw new Error(`listing failed with ${page.error}`);
    events.push(...page.value.events);
    after = page.value.cursor ?? undefined;
    if (!page.value.hasMore) return events;
  }
}

async function countEvents(test: TestBilling): Promise<number> {
  const result = await test.database.client.query<{ count: string }>("SELECT count(*)::text AS count FROM billing.sales_events");
  return Number(result.rows[0]?.count);
}

describe("the sales feed", () => {
  let test: TestBilling;
  let adaId: string;
  let eveId: string;

  const setUp = async (options: BillingInput = {}) => {
    test = await createTestBilling({ plans: PLANS, ...options });
    adaId = await createAccount(test, "ada@example.com");
    eveId = await createAccount(test, "eve@example.com");
  };
  afterEach(() => test.database.close());

  describe("with plans", () => {
    beforeEach(() => setUp());

    it("records a paid checkout once, with its price, checkout and the access it gave", async () => {
      await recordPayment(test.ctx, paid(adaId));
      await recordPayment(test.ctx, paid(adaId));
      expect(await readAll(test)).toEqual([
        {
          id: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
          type: "payment.recorded",
          occurredAt: NOW,
          accountId: adaId,
          email: "ada@example.com",
          planId: "monthly",
          amount: 2900,
          currency: "PLN",
          provider: "stripe",
          providerRef: "cs_test_a1",
          access: { status: "paid", endsAt: MONTH_AFTER_TRIAL },
          invoice: null,
          channel: null,
        },
      ]);
    });

    it("records nothing for a payment it refuses", async () => {
      expect(await recordPayment(test.ctx, paid(adaId, { planId: "gone" }))).toEqual(err("billing.plan_unknown"));
      expect(await recordPayment(test.ctx, paid("00000000-0000-4000-8000-000000000000"))).toEqual(err("billing.account_unknown"));
      expect(await countEvents(test)).toBe(0);
    });

    it("shows a refund after the payment, each step by what it refunded, and nets failures out", async () => {
      await recordPayment(test.ctx, paid(adaId));
      test.clock.set(LATER);
      await refundPayment(test.ctx, { provider: "stripe", paymentId: "pi_test_a1", amountRefunded: 1000 });
      // A repeated or stale delivery adds nothing.
      await refundPayment(test.ctx, { provider: "stripe", paymentId: "pi_test_a1", amountRefunded: 1000 });
      await refundPayment(test.ctx, { provider: "stripe", paymentId: "pi_test_a1", amountRefunded: 1900 });
      await failRefund(test.ctx, { provider: "stripe", paymentId: "pi_test_a1", refundId: "re_test_b", amount: 900, refundCreatedAt: LATER, failedAt: new Date(LATER.getTime() + DAY) });
      // The same failure again gives back nothing twice.
      await failRefund(test.ctx, { provider: "stripe", paymentId: "pi_test_a1", refundId: "re_test_b", amount: 900, refundCreatedAt: LATER, failedAt: new Date(LATER.getTime() + DAY) });
      // The rest, reported after the failure.
      const END = new Date(LATER.getTime() + 2 * DAY);
      test.clock.set(END);
      await refundPayment(test.ctx, { provider: "stripe", paymentId: "pi_test_a1" });

      const events = await readAll(test);
      expect(events.map(({ type, amount, occurredAt }) => ({ type, amount, occurredAt }))).toEqual([
        { type: "payment.recorded", amount: 2900, occurredAt: NOW },
        { type: "payment.partially_refunded", amount: 1000, occurredAt: LATER },
        { type: "payment.partially_refunded", amount: 900, occurredAt: LATER },
        { type: "refund.failed", amount: 900, occurredAt: LATER },
        { type: "payment.refunded", amount: 1900, occurredAt: END },
      ]);
      expect(new Set(events.map((event) => event.providerRef))).toEqual(new Set(["cs_test_a1"]));
      const refunded = events.reduce((sum, { type, amount }) => sum + (type.startsWith("payment.") && type !== "payment.recorded" ? (amount ?? 0) : type === "refund.failed" ? -(amount ?? 0) : 0), 0);
      const row = await test.database.client.query<{ refunded_amount: string }>("SELECT refunded_amount::text FROM billing.payments");
      expect(String(refunded)).toBe(row.rows[0]?.refunded_amount);
      expect(events.at(-1)?.access).toEqual({ status: "trial", endsAt: TRIAL_END });
    });

    it("records a refund of a payment it never recorded as nothing", async () => {
      await refundPayment(test.ctx, { provider: "stripe", paymentId: "pi_unknown" });
      expect(await countEvents(test)).toBe(0);
    });

    it("records a manual grant with the invoice details of the request it answered, and its revoke", async () => {
      const requestId = await recordPaymentRequest(test.ctx, { userId: adaId, planId: "monthly", invoice: INVOICE, price: { amount: 2500, currency: "PLN" } });
      const granted = await grantPlanManually(test.ctx, { userId: adaId, planId: "monthly", adminId: eveId, requestId });
      if (!granted.ok) throw new Error(granted.error);
      test.clock.set(LATER);
      await revokeManualGrant(test.ctx, { grantId: granted.value.grantId, adminId: eveId });
      await revokeManualGrant(test.ctx, { grantId: granted.value.grantId, adminId: eveId });

      const events = await readAll(test);
      expect(events).toMatchObject([
        { type: "grant.recorded", occurredAt: NOW, planId: "monthly", amount: 2500, currency: "PLN", provider: "manual", providerRef: granted.value.grantId, invoice: INVOICE, access: { status: "paid", endsAt: MONTH_AFTER_TRIAL } },
        { type: "grant.revoked", occurredAt: LATER, planId: "monthly", amount: 2500, currency: "PLN", provider: "manual", providerRef: granted.value.grantId, invoice: null, access: { status: "trial", endsAt: TRIAL_END } },
      ]);
      // The request itself keeps no details once closed.
      const request = await test.database.client.query<{ invoice_name: string | null }>("SELECT invoice_name FROM billing.payment_requests");
      expect(request.rows).toEqual([{ invoice_name: null }]);
    });

    it("still grants a request stored before invoice details had to be printable, leaving its details out of the feed", async () => {
      // Such rows predate migration 0006, whose CHECK is NOT VALID: recreate one.
      await test.database.client.query("ALTER TABLE billing.payment_requests DROP CONSTRAINT payment_requests_invoice_name_printable");
      const requestId = await recordPaymentRequest(test.ctx, { userId: adaId, planId: "monthly", invoice: { ...INVOICE, name: "Acme\u0007" }, price: { amount: 2900, currency: "PLN" } });
      const granted = await grantPlanManually(test.ctx, { userId: adaId, planId: "monthly", adminId: eveId, requestId });
      expect(granted.ok).toBe(true);
      expect(await readAll(test)).toMatchObject([{ type: "grant.recorded", invoice: null }]);
    });

    it("records nothing when the request was closed before the grant", async () => {
      const requestId = await recordPaymentRequest(test.ctx, { userId: adaId, planId: "monthly", invoice: INVOICE, price: { amount: 2900, currency: "PLN" } });
      await dismissPaymentRequest(test.ctx, requestId);
      expect(await grantPlanManually(test.ctx, { userId: adaId, planId: "monthly", adminId: eveId, requestId })).toEqual(err("billing.request_closed"));
      expect(await countEvents(test)).toBe(0);
    });

    it("records a lifetime granted without a plan with no price, and a trial extension with its new end", async () => {
      const until = new Date("2026-10-30T23:00:00Z");
      await extendTrialManually(test.ctx, { userId: eveId, until, adminId: adaId });
      await grantLifetimeManually(test.ctx, { userId: adaId, adminId: eveId });
      expect(await grantLifetimeManually(test.ctx, { userId: adaId, adminId: eveId })).toEqual(err("billing.lifetime_active"));
      expect(await readAll(test)).toMatchObject([
        { type: "trial.extended", accountId: eveId, planId: null, amount: null, currency: null, provider: null, providerRef: null, access: { status: "trial", endsAt: until } },
        { type: "grant.recorded", accountId: adaId, amount: null, currency: null, provider: "manual", access: { status: "paid", endsAt: null } },
      ]);
    });

    it("pages through every event exactly once, in order, across types and accounts", async () => {
      for (let index = 0; index < 7; index += 1) {
        await recordPayment(test.ctx, paid(index % 2 === 0 ? adaId : eveId, { checkoutId: `cs_test_${index}`, paymentId: `pi_test_${index}` }));
        if (index % 3 === 0) await refundPayment(test.ctx, { provider: "stripe", paymentId: `pi_test_${index}` });
      }
      const all = await readAll(test);
      expect(all).toHaveLength(10);
      for (const limit of [1, 2, 3, 4]) expect(await readAll(test, limit)).toEqual(all);
      expect(new Set(all.map((event) => event.id)).size).toBe(10);
    });

    it("keeps the cursor of an empty page, so polling on loses nothing written later", async () => {
      const empty = await listSalesEvents(test.ctx);
      expect(empty).toEqual({ ok: true, value: { events: [], cursor: null, hasMore: false } });
      await recordPayment(test.ctx, paid(adaId));
      const first = await listSalesEvents(test.ctx);
      if (!first.ok || first.value.cursor === null) throw new Error("no cursor");
      const idle = await listSalesEvents(test.ctx, { after: first.value.cursor });
      expect(idle).toEqual({ ok: true, value: { events: [], cursor: first.value.cursor, hasMore: false } });
      await recordPayment(test.ctx, paid(eveId, { checkoutId: "cs_test_b", paymentId: "pi_test_b" }));
      const next = await listSalesEvents(test.ctx, { after: first.value.cursor });
      expect(next.ok && next.value.events.map((event) => event.accountId)).toEqual([eveId]);
    });

    it("refuses a cursor it did not issue and a limit out of range", async () => {
      const forged = ["", "x".repeat(65), "not a cursor", "djEuMS4w", btoa("v1.-1.1"), btoa("v1.1.0"), btoa("v2.1.1"), btoa(`v1.${2n ** 64n}.1`), btoa(`v1.1.${2n ** 63n}`), btoa("v1.1.1' OR 1=1"), "dj=xLjE"];
      for (const after of forged) expect(await listSalesEvents(test.ctx, { after })).toEqual(err("billing.feed_cursor_invalid"));
      for (const limit of [0, -1, 1.5, SALES_FEED_MAX_LIMIT + 1, Number.NaN]) expect(await listSalesEvents(test.ctx, { limit })).toEqual(err("billing.feed_limit_invalid"));
    });

    it("round-trips a cursor and keeps it free of padding and URL-unsafe characters", () => {
      const position = { txId: "18446744073709551615", seq: "9223372036854775807" };
      const cursor = encodeSalesCursor(position);
      expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(decodeSalesCursor(cursor)).toEqual(position);
    });

    it("drops an erased account's events and reads the current e-mail", async () => {
      await recordPayment(test.ctx, paid(adaId));
      await recordPayment(test.ctx, paid(eveId, { checkoutId: "cs_test_b", paymentId: "pi_test_b" }));
      await test.database.client.query("UPDATE auth.users SET email = 'eve@new.example.com' WHERE id = $1", [eveId]);
      expect((await eraseUserData(test.ctx, adaId)).ok).toBe(true);
      expect((await readAll(test)).map(({ accountId, email }) => ({ accountId, email }))).toEqual([{ accountId: eveId, email: "eve@new.example.com" }]);
    });
  });

  describe("with a channel resolver", () => {
    it("adds each account's channel, asking once per account, and reads a failure or a bad answer as none", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const asked: string[] = [];
      await setUp({
        feed: {
          getAccountChannel: (accountId) => {
            asked.push(accountId);
            if (accountId === eveId) throw new Error("secret detail");
            return "linkedin";
          },
        },
      });
      const malId = await createAccount(test, "mal@example.com");
      await recordPayment(test.ctx, paid(adaId));
      await refundPayment(test.ctx, { provider: "stripe", paymentId: "pi_test_a1" });
      await recordPayment(test.ctx, paid(eveId, { checkoutId: "cs_test_b", paymentId: "pi_test_b" }));
      await recordPayment(test.ctx, paid(malId, { checkoutId: "cs_test_c", paymentId: "pi_test_c" }));
      expect((await readAll(test)).map(({ channel }) => channel)).toEqual(["linkedin", "linkedin", null, "linkedin"]);
      expect(asked).toEqual([adaId, eveId, malId]);
      expect(log.mock.calls.join("\n")).not.toContain("secret detail");
      log.mockRestore();
    });

    it("refuses an answer that is not a short string", async () => {
      await setUp({ feed: { getAccountChannel: () => "x".repeat(201) } });
      await recordPayment(test.ctx, paid(adaId));
      expect((await readAll(test)).map(({ channel }) => channel)).toEqual([null]);
    });
  });
});

describe("the sales feed's backfill", () => {
  it("lists what was recorded before the feed existed, oldest first, with the net refunded amount", async () => {
    const test = await createTestBilling({ plans: PLANS });
    try {
      const adaId = await createAccount(test, "ada@example.com");
      const eveId = await createAccount(test, "eve@example.com");
      await recordPayment(test.ctx, paid(adaId));
      await refundPayment(test.ctx, { provider: "stripe", paymentId: "pi_test_a1", amountRefunded: 700 });
      test.clock.set(LATER);
      const granted = await grantPlanManually(test.ctx, { userId: eveId, planId: "monthly", adminId: adaId });
      if (!granted.ok) throw new Error(granted.error);
      test.clock.set(new Date(LATER.getTime() + 60_000));
      await revokeManualGrant(test.ctx, { grantId: granted.value.grantId, adminId: adaId });
      test.clock.set(new Date(LATER.getTime() + 120_000));
      await extendTrialManually(test.ctx, { userId: eveId, until: new Date("2026-10-30T23:00:00Z"), adminId: adaId });
      // Re-run the migration's backfill over the stored rows, as if they predated it.
      await test.database.client.query("DELETE FROM billing.sales_events");
      const migration = await import("node:fs").then((fs) => fs.readFileSync(new URL("../migrations/0014_create_sales_events.sql", import.meta.url), "utf8"));
      const backfill = migration.slice(migration.indexOf("INSERT INTO sales_events"));
      await test.database.client.exec(`SET search_path TO billing, public; ${backfill}; RESET search_path;`);

      const page = await listSalesEvents(test.ctx);
      if (!page.ok) throw new Error(page.error);
      expect(page.value.events.map(({ type, amount, accountId, access }) => ({ type, amount, accountId, access }))).toEqual([
        { type: "payment.recorded", amount: 2900, accountId: adaId, access: null },
        { type: "payment.partially_refunded", amount: 700, accountId: adaId, access: null },
        { type: "grant.recorded", amount: 2900, accountId: eveId, access: null },
        { type: "grant.revoked", amount: 2900, accountId: eveId, access: null },
        { type: "trial.extended", amount: null, accountId: eveId, access: { status: "trial", endsAt: new Date("2026-10-30T23:00:00Z") } },
      ]);
    } finally {
      await test.database.close();
    }
  });
});
