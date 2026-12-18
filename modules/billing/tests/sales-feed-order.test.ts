// The sales feed on a real Postgres (tests/postgres.ts): an event whose transaction is still open when a later one
// commits is held back until it commits, then returned before the later one, so a consumer paging with the cursor
// reads every event exactly once. PGlite's single connection never has two transactions open at once.
import { type BillingOptionsInput } from "@softure-ai/billing";
import { listSalesEvents, recordPayment, type SalesEvent } from "@softure-ai/billing/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPostgresBilling, isPostgresRequired, openBlocker, POSTGRES_ADMIN_URL, type Blocker, type PostgresBilling } from "./postgres.js";
import { createAccount } from "./support.js";

const PLANS: BillingOptionsInput["plans"] = [{ id: "monthly", name: { en: "Monthly" }, price: { amount: 2900, currency: "PLN" }, period: "month" }];

describe("the Postgres server for the sales feed tests", () => {
  it.runIf(isPostgresRequired)("is configured in CI", () => {
    expect(POSTGRES_ADMIN_URL).toMatch(/^postgres(ql)?:\/\//);
  });
});

describe.skipIf(POSTGRES_ADMIN_URL === undefined)("the sales feed across connections", () => {
  let test: PostgresBilling;
  let adaId: string;
  let blocker: Blocker | undefined;

  beforeEach(async () => {
    test = await createPostgresBilling({ plans: PLANS });
    adaId = await createAccount(test, "ada@example.com");
  });
  afterEach(async () => {
    await blocker?.release();
    blocker = undefined;
    await test.close();
  });

  const pay = (index: number) =>
    recordPayment(test.ctx, { provider: "stripe", checkoutId: `cs_test_${String(index)}`, paymentId: `pi_test_${String(index)}`, userId: adaId, planId: "monthly", amount: 2900, currency: "PLN" });

  async function readAfter(after: string | null): Promise<{ events: readonly SalesEvent[]; cursor: string | null; hasMore: boolean }> {
    const page = await listSalesEvents(test.ctx, after === null ? {} : { after });
    if (!page.ok) throw new Error(`listing failed with ${page.error}`);
    return page.value;
  }

  it("holds back an event committed after a later one until it commits, and never skips it", async () => {
    await pay(1);
    const first = await readAfter(null);
    expect(first.events.map((event) => event.providerRef)).toEqual(["cs_test_1"]);

    // A transaction that writes its event first and commits last.
    blocker = await openBlocker(test);
    await blocker.query(
      "INSERT INTO billing.sales_events (user_id, type, occurred_at, plan_id, amount, currency, provider, provider_ref, access_status) VALUES ($1, 'payment.recorded', now(), 'monthly', 2900, 'PLN', 'stripe', 'cs_test_slow', 'paid')",
      [adaId],
    );
    await pay(2);
    // The later event has a higher sequence too, yet it waits: returning it now would move the cursor past the slow one.
    const held = await readAfter(first.cursor);
    expect(held).toEqual({ events: [], cursor: first.cursor, hasMore: false });

    await blocker.release();
    blocker = undefined;
    const caught = await readAfter(first.cursor);
    expect(caught.events.map((event) => event.providerRef)).toEqual(["cs_test_slow", "cs_test_2"]);
    expect((await readAfter(caught.cursor)).events).toEqual([]);
  });

  it("returns every event of concurrent payments exactly once", async () => {
    await Promise.all(Array.from({ length: 12 }, (_, index) => pay(index)));
    const seen: string[] = [];
    let cursor: string | null = null;
    for (;;) {
      const page = await listSalesEvents(test.ctx, { ...(cursor === null ? {} : { after: cursor }), limit: 5 });
      if (!page.ok) throw new Error(page.error);
      seen.push(...page.value.events.map((event) => event.id));
      cursor = page.value.cursor;
      if (!page.value.hasMore) break;
    }
    expect(seen).toHaveLength(12);
    expect(new Set(seen).size).toBe(12);
  });
});
