// The test factory of @softure-ai/billing/testing: rows written as a fixture would, and accounts put in a
// named state relative to the clock, read back through `getEntitlement`.
import { getEntitlement } from "@softure-ai/billing/server";
import { createTestEntitlement, setTestEntitlementState } from "@softure-ai/billing/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAccount, createTestBilling, NOW, readRow, type TestBilling } from "./support.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/** The end of a 14-day trial begun at NOW: midnight starting 17 October in Warsaw. */
const TRIAL_END = new Date("2026-10-16T22:00:00Z");
const PAID_END = new Date("2026-11-30T23:00:00Z");
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const UTC_MICROS = `'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'`;

/** The row's clocks in UTC with all six fractional digits, as Postgres stores them. */
async function readMicros(test: TestBilling, userId: string): Promise<{ trial_ends_at: string; paid_until: string | null } | undefined> {
  const result = await test.database.client.query<{ trial_ends_at: string; paid_until: string | null }>(
    `SELECT to_char(trial_ends_at AT TIME ZONE 'UTC', ${UTC_MICROS}) AS trial_ends_at, to_char(paid_until AT TIME ZONE 'UTC', ${UTC_MICROS}) AS paid_until FROM billing.entitlements WHERE user_id = $1`,
    [userId],
  );
  return result.rows[0];
}

describe("createTestEntitlement", () => {
  let test: TestBilling;
  let adaId: string;

  beforeEach(async () => {
    test = await createTestBilling();
    adaId = await createAccount(test, "ada@example.com");
  });
  afterEach(() => test.database.close());

  it("writes the derived trial when given a context and nothing else", async () => {
    expect(await createTestEntitlement(test.ctx, { userId: adaId })).toEqual({ trialEndsAt: TRIAL_END, paidUntil: null, isLifetime: false });
    expect(await readRow(test, adaId)).toEqual({ trial_ends_at: TRIAL_END, paid_until: null, is_lifetime: false, created_at: NOW, updated_at: NOW });
  });

  it("ends the trial at the account's creation when given a bare database without a trial end", async () => {
    await createTestEntitlement(test.database.db, { userId: adaId, paidUntil: PAID_END, now: NOW });
    expect(await readRow(test, adaId)).toMatchObject({ trial_ends_at: NOW, paid_until: PAID_END, is_lifetime: false });
    expect(await getEntitlement(test.ctx, adaId)).toEqual({ status: "paid", endsAt: PAID_END, daysLeft: 59, isEnding: false });
  });

  it("overwrites the row on a second call and keeps updated_at after created_at", async () => {
    await createTestEntitlement(test.ctx, { userId: adaId, paidUntil: PAID_END });
    const earlier = new Date(NOW.getTime() - DAY_MS);
    await createTestEntitlement(test.database.db, { userId: adaId, trialEndsAt: TRIAL_END, lifetime: true, now: earlier });
    expect(await readRow(test, adaId)).toEqual({ trial_ends_at: TRIAL_END, paid_until: null, is_lifetime: true, created_at: NOW, updated_at: NOW });
    expect(await getEntitlement(test.ctx, adaId)).toEqual({ status: "paid", endsAt: null, daysLeft: null, isEnding: false });
  });

  it("throws for an account that does not exist", async () => {
    await expect(createTestEntitlement(test.ctx, { userId: UNKNOWN_ID })).rejects.toThrow(/no account/);
  });

  it("writes ISO string clocks to the microsecond and returns them as dates cut to the millisecond", async () => {
    const record = await createTestEntitlement(test.ctx, {
      userId: adaId,
      trialEndsAt: "2026-12-30T12:00:00.123456Z",
      paidUntil: "2027-01-30T12:00:00.654321+01:00",
    });
    expect(record).toEqual({ trialEndsAt: new Date("2026-12-30T12:00:00.123Z"), paidUntil: new Date("2027-01-30T11:00:00.654Z"), isLifetime: false });
    expect(await readMicros(test, adaId)).toEqual({ trial_ends_at: "2026-12-30T12:00:00.123456Z", paid_until: "2027-01-30T11:00:00.654321Z" });
  });

  it("overwrites a row with string clocks on a second call", async () => {
    await createTestEntitlement(test.ctx, { userId: adaId, paidUntil: PAID_END });
    await createTestEntitlement(test.ctx, { userId: adaId, trialEndsAt: "2026-12-30T12:00:00.000001Z", paidUntil: "2026-12-31T00:00:00.5Z" });
    expect(await readMicros(test, adaId)).toEqual({ trial_ends_at: "2026-12-30T12:00:00.000001Z", paid_until: "2026-12-31T00:00:00.500000Z" });
  });

  it("throws for a string clock without an offset, with a seventh fractional digit or that is not a date", async () => {
    await expect(createTestEntitlement(test.ctx, { userId: adaId, trialEndsAt: "2026-12-30T12:00:00.123456" })).rejects.toThrow(/not an ISO 8601 instant/);
    await expect(createTestEntitlement(test.ctx, { userId: adaId, paidUntil: "2026-12-30T12:00:00.1234567Z" })).rejects.toThrow(/not an ISO 8601 instant/);
    await expect(createTestEntitlement(test.ctx, { userId: adaId, trialEndsAt: "2026-13-45T12:00:00Z" })).rejects.toThrow(/not an ISO 8601 instant/);
    expect(await readRow(test, adaId)).toBeUndefined();
  });
});

describe("setTestEntitlementState", () => {
  let test: TestBilling;
  let adaId: string;

  beforeEach(async () => {
    test = await createTestBilling();
    adaId = await createAccount(test, "ada@example.com");
  });
  afterEach(() => test.database.close());

  it("puts the account on a trial ending in the given number of days", async () => {
    await setTestEntitlementState(test.ctx, { userId: adaId, state: { status: "trial", days: 2 } });
    expect(await getEntitlement(test.ctx, adaId)).toEqual({ status: "trial", endsAt: new Date(NOW.getTime() + 2 * DAY_MS), daysLeft: 3, isEnding: true });
  });

  it("puts the account on paid access, dated or lifetime", async () => {
    await setTestEntitlementState(test.ctx, { userId: adaId, state: { status: "paid" } });
    expect(await getEntitlement(test.ctx, adaId)).toMatchObject({ status: "paid", endsAt: new Date(NOW.getTime() + 30 * DAY_MS) });
    await setTestEntitlementState(test.ctx, { userId: adaId, state: { status: "lifetime" } });
    expect(await getEntitlement(test.ctx, adaId)).toEqual({ status: "paid", endsAt: null, daysLeft: null, isEnding: false });
  });

  it("makes the account read-only after its trial or after its paid access", async () => {
    await setTestEntitlementState(test.ctx, { userId: adaId, state: { status: "read_only" } });
    expect(await getEntitlement(test.ctx, adaId)).toEqual({ status: "read_only", since: new Date(NOW.getTime() - DAY_MS), reason: "trial_ended" });
    await setTestEntitlementState(test.ctx, { userId: adaId, state: { status: "read_only", reason: "paid_ended", days: 3 } });
    expect(await getEntitlement(test.ctx, adaId)).toEqual({ status: "read_only", since: new Date(NOW.getTime() - 3 * DAY_MS), reason: "paid_ended" });
  });

  it("puts the account on the free tier after its trial or its paid access, under a config with one", async () => {
    const free = await createTestBilling({ free: { limits: { "ai-calls": 5 } } });
    try {
      const id = await createAccount(free, "eve@example.com");
      await setTestEntitlementState(free.ctx, { userId: id, state: { status: "free" } });
      expect(await getEntitlement(free.ctx, id)).toEqual({ status: "free", since: new Date(NOW.getTime() - DAY_MS), reason: "trial_ended" });
      await setTestEntitlementState(free.ctx, { userId: id, state: { status: "free", reason: "paid_ended", days: 2 } });
      expect(await getEntitlement(free.ctx, id)).toEqual({ status: "free", since: new Date(NOW.getTime() - 2 * DAY_MS), reason: "paid_ended" });
    } finally {
      await free.database.close();
    }
  });

  it("counts from the given instant with a bare database", async () => {
    const later = new Date(NOW.getTime() + 40 * DAY_MS);
    await setTestEntitlementState(test.database.db, { userId: adaId, state: { status: "trial", days: 1 }, now: later });
    test.clock.set(later);
    expect(await getEntitlement(test.ctx, adaId)).toMatchObject({ status: "trial", endsAt: new Date(later.getTime() + DAY_MS) });
  });
});
