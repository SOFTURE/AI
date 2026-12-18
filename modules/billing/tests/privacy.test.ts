// The billing part of a GDPR export and deletion: the account's entitlement row, if it has one, its
// invoice requests, its manual grants, its trial extensions and its usage ledger (payments:
// stripe-payments.test.ts).
import { changeEntitlement, consumeUsage, dismissPaymentRequest, exportBillingUserData, extendTrialManually, getEntitlement, grantPlanManually, recordPaymentRequest } from "@softure-ai/billing/server";
import { collectUserData, eraseUserData } from "@softure-ai/privacy/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAccount, createTestBilling, NOW, readRow, type TestBilling } from "./support.js";

const PAID_END = new Date("2026-11-30T23:00:00Z");
/** The end of a trial extended through 31 October (Warsaw). */
const TRIAL_EXTENDED = new Date("2026-10-31T23:00:00Z");
const EMPTY = { entitlement: null, payments: [], refundFailures: [], paymentRequests: [], manualGrants: [], trialExtensions: [], usage: [], feedEvents: [] };
/** A feed event's fields that are null unless its kind sets them. */
const NO_FEED_FIELDS = { planId: null, amount: null, currency: null, provider: null, providerReference: null, invoiceName: null, invoiceTaxId: null, invoiceAddress: null, endsAt: null };
const INVOICE = { name: "Ada Lovelace Ltd", taxId: null, address: "1 Analytical Way, London" };
const PRICE = { amount: 2900, currency: "PLN" };

describe("the billing privacy contributor", () => {
  let test: TestBilling;
  let adaId: string;
  let eveId: string;

  beforeEach(async () => {
    test = await createTestBilling({
      paid: { limits: { "ai-calls": 10 } },
      plans: [{ id: "monthly", name: { en: "Monthly" }, price: { amount: 2900, currency: "PLN" }, period: "month" }],
    });
    adaId = await createAccount(test, "ada@example.com");
    eveId = await createAccount(test, "eve@example.com");
    for (const id of [adaId, eveId]) await changeEntitlement(test.ctx, id, { type: "grant", until: PAID_END });
  });
  afterEach(() => test.database.close());

  it("exports the account's entitlement row, its requests (details only while open), its manual grants, trial extensions and usage", async () => {
    await consumeUsage(test.ctx, { userId: adaId, meter: "ai-calls", amount: 3 });
    await consumeUsage(test.ctx, { userId: eveId, meter: "ai-calls" });
    const dismissed = await recordPaymentRequest(test.ctx, { userId: adaId, planId: "monthly", invoice: INVOICE, price: PRICE });
    await dismissPaymentRequest(test.ctx, dismissed);
    const later = new Date("2026-10-04T08:00:00Z");
    test.clock.set(later);
    await recordPaymentRequest(test.ctx, { userId: adaId, planId: "monthly", invoice: INVOICE, price: PRICE });
    await grantPlanManually(test.ctx, { userId: adaId, planId: "monthly", adminId: eveId });
    await extendTrialManually(test.ctx, { userId: adaId, until: TRIAL_EXTENDED, adminId: eveId });
    const collected = await collectUserData(test.ctx, adaId);
    expect(collected.ok).toBe(true);
    if (!collected.ok) return;
    const data = JSON.parse(collected.value.json) as { data: Record<string, unknown> };
    expect(data.data.billing).toEqual({
      entitlement: { trialEndsAt: TRIAL_EXTENDED.toISOString(), paidUntil: "2026-12-31T23:00:00.000Z", isLifetime: false, createdAt: NOW.toISOString(), updatedAt: later.toISOString() },
      payments: [],
      refundFailures: [],
      paymentRequests: [
        { planId: "monthly", invoiceName: null, invoiceTaxId: null, invoiceAddress: null, amount: 2900, currency: "PLN", status: "dismissed", requestedAt: NOW.toISOString(), closedAt: NOW.toISOString() },
        { planId: "monthly", invoiceName: INVOICE.name, invoiceTaxId: null, invoiceAddress: INVOICE.address, amount: 2900, currency: "PLN", status: "open", requestedAt: later.toISOString(), closedAt: null },
      ],
      // The admin who granted it (eve) is the admin's data, not ada's.
      manualGrants: [
        { planId: "monthly", grantedAt: later.toISOString(), grantKind: "period", grantedFrom: PAID_END.toISOString(), grantedUntil: "2026-12-31T23:00:00.000Z", status: "active", revokedAt: null, amount: 2900, currency: "PLN" },
      ],
      // The admin who extended it (eve) is left out too.
      trialExtensions: [{ extendedAt: later.toISOString(), previousEndsAt: "2026-10-16T22:00:00.000Z", endsAt: TRIAL_EXTENDED.toISOString() }],
      // October in Warsaw.
      usage: [{ meter: "ai-calls", period: "month", periodStart: "2026-09-30T22:00:00.000Z", used: 3, updatedAt: NOW.toISOString() }],
      // What the sales feed hands to other systems about ada: the manual sale and the access changes.
      feedEvents: [
        { ...NO_FEED_FIELDS, type: "payment.recorded", occurredAt: later.toISOString(), planId: "monthly", amount: 2900, currency: "PLN", provider: "manual", providerReference: expect.any(String) as unknown },
        { ...NO_FEED_FIELDS, type: "access.granted", occurredAt: later.toISOString(), planId: "monthly", endsAt: "2026-12-31T23:00:00.000Z" },
        { ...NO_FEED_FIELDS, type: "access.trial_extended", occurredAt: later.toISOString(), endsAt: TRIAL_EXTENDED.toISOString() },
      ],
    });
  });

  it("exports nothing for an account without a row, an unknown id or a malformed one", async () => {
    const bobId = await createAccount(test, "bob@example.com");
    expect(await exportBillingUserData(test.ctx, bobId)).toEqual({ ok: true, value: EMPTY });
    expect(await exportBillingUserData(test.ctx, "00000000-0000-4000-8000-000000000000")).toEqual({ ok: true, value: EMPTY });
    expect(await exportBillingUserData(test.ctx, "not-a-uuid")).toEqual({ ok: true, value: EMPTY });
  });

  it("deletes the account's rows with the account and leaves other accounts alone", async () => {
    await recordPaymentRequest(test.ctx, { userId: adaId, planId: "monthly", invoice: INVOICE, price: PRICE });
    await grantPlanManually(test.ctx, { userId: adaId, planId: "monthly", adminId: eveId });
    await grantPlanManually(test.ctx, { userId: eveId, planId: "monthly", adminId: adaId });
    await extendTrialManually(test.ctx, { userId: adaId, until: TRIAL_EXTENDED, adminId: eveId });
    await extendTrialManually(test.ctx, { userId: eveId, until: TRIAL_EXTENDED, adminId: adaId });
    await consumeUsage(test.ctx, { userId: adaId, meter: "ai-calls" });
    await consumeUsage(test.ctx, { userId: eveId, meter: "ai-calls", amount: 2 });
    expect(await eraseUserData(test.ctx, adaId)).toEqual({ ok: true, value: undefined });
    expect(await exportBillingUserData(test.ctx, adaId)).toEqual({ ok: true, value: EMPTY });
    // Eve's grant stays; ada is gone as the admin who granted it.
    const eves = await test.database.client.query<{ granted_by: string | null }>("SELECT granted_by FROM billing.manual_grants WHERE user_id = $1", [eveId]);
    expect(eves.rows).toEqual([{ granted_by: null }]);
    const eveExtensions = await test.database.client.query<{ extended_by: string | null }>("SELECT extended_by FROM billing.trial_extensions WHERE user_id = $1", [eveId]);
    expect(eveExtensions.rows).toEqual([{ extended_by: null }]);
    expect(await test.database.client.query("SELECT 1 FROM billing.trial_extensions WHERE user_id = $1", [adaId])).toMatchObject({ rows: [] });
    expect(await test.database.client.query("SELECT user_id, used::int AS used FROM billing.usage")).toMatchObject({ rows: [{ user_id: eveId, used: 2 }] });
    const feed = await test.database.client.query<{ user_id: string }>("SELECT DISTINCT user_id FROM billing.feed_events");
    expect(feed.rows).toEqual([{ user_id: eveId }]);
    expect(await readRow(test, adaId)).toBeUndefined();
    expect(await getEntitlement(test.ctx, adaId)).toBeNull();
    // Eve's own month, then the month ada granted her on top.
    expect(await readRow(test, eveId)).toMatchObject({ paid_until: new Date("2026-12-31T23:00:00Z") });
  });
});
