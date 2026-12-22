// The provider's budget lock on a real Postgres (tests/postgres.ts): reservations that overlap in time, on separate
// connections, where PGlite's single connection would run them one after the other. A blocker connection holds the
// contested locks until every call waits, so the interleaving is the same on every run: the race happens, it is not
// hoped for.
import { getSpend, recordCharge, reserveSpend, setBudgetLimit } from "@softure-ai/metering/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPostgresMetering, isPostgresRequired, openBlocker, POSTGRES_ADMIN_URL, waitForLockWaiters, type Blocker, type PostgresMetering } from "./postgres.js";

/** The advisory lock `reserveSpend` and `setBudgetLimit` take for the `speech` provider. */
const SPEECH_LOCK = "SELECT pg_advisory_xact_lock(hashtextextended('metering:speech', 0))";
const RESERVATIONS = 10;

describe("the Postgres server for metering's lock tests", () => {
  it.runIf(isPostgresRequired)("is configured in CI", () => {
    expect(POSTGRES_ADMIN_URL).toMatch(/^postgres(ql)?:\/\//);
  });
});

describe.skipIf(POSTGRES_ADMIN_URL === undefined)("the budget lock on separate connections", () => {
  let test: PostgresMetering;
  let blocker: Blocker | undefined;

  beforeEach(async () => {
    test = await createPostgresMetering();
  });
  afterEach(async () => {
    await blocker?.release();
    blocker = undefined;
    await test.close();
  });

  it("lets only one of ten reservations started together take the last of the budget", async () => {
    // speech: 60 seconds a day; 30 are spent, so one reservation of 20 fits and a second does not.
    await recordCharge(test.ctx, { provider: "speech", amount: 30 });
    // The blocker holds the provider's lock and lets reads of the ledger through while it holds its writes. Without
    // the lock every reservation reads 30 spent and waits on its insert, so all of them would pass on release.
    blocker = await openBlocker(test);
    await blocker.query(SPEECH_LOCK);
    await blocker.query("LOCK TABLE metering.charges IN EXCLUSIVE MODE");

    const reservations = Promise.all(
      Array.from({ length: RESERVATIONS }, (_, index) => reserveSpend(test.ctx, { provider: "speech", amount: 20, step: `call-${String(index)}` })),
    );
    await waitForLockWaiters(test, RESERVATIONS);
    await blocker.release();

    const results = await reservations;
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok).map((result) => (result.ok ? null : result.error))).toEqual(
      Array.from({ length: RESERVATIONS - 1 }, () => "metering.budget_exceeded"),
    );
    expect((await getSpend(test.ctx, { provider: "speech", period: "day" })).value).toMatchObject({ spent: 50, remaining: 10 });
  });

  it("makes a budget limit change wait for a reservation that holds the provider's lock", async () => {
    blocker = await openBlocker(test);
    await blocker.query(SPEECH_LOCK);
    let isChanged = false;
    const change = setBudgetLimit(test.ctx, { provider: "speech", period: "day", limit: 40 }).then((result) => {
      isChanged = true;
      return result;
    });
    await waitForLockWaiters(test, 1);
    expect(isChanged).toBe(false);
    await blocker.release();

    expect(await change).toMatchObject({ ok: true, value: { provider: "speech", period: "day", limit: 40, storedLimit: 40 } });
  });
});
