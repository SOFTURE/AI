// The sales feed routes (issue #1827) with Next's request scope replaced: the config, the database and the clock come
// from the test. Every request passes the API token, its `billing:feed` scope and the billing admin role, in that
// order; the query is checked strictly; refusals say a code and nothing more; nothing is cached.
import { auth, AUTH_RATE_LIMIT_BUCKETS } from "@softure-ai/auth";
import { billing, BILLING_RATE_LIMIT_BUCKETS, type BillingOptionsInput } from "@softure-ai/billing";
import { BILLING_FEED_SCOPE, billingFeedRoute, billingPlansRoute } from "@softure-ai/billing/feed";
import { recordPayment, refundPayment, type BillingContext } from "@softure-ai/billing/server";
import { createTestClock, defineSoftureConfig, type SoftureConfig } from "@softure-ai/core";
import { createTestDatabase, type TestDatabase } from "@softure-ai/db/testing";
import { API_TOKEN_RATE_LIMIT_BUCKETS, mcpAccess } from "@softure-ai/mcp-access";
import { issueApiToken as issueRouteToken, revokeAccessToken } from "@softure-ai/mcp-access/tokens";
import { privacy, PRIVACY_RATE_LIMIT_BUCKETS } from "@softure-ai/privacy";
import { headerIp, security } from "@softure-ai/security";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { createAccount, NOW } from "./support.js";

interface RequestScope {
  config: SoftureConfig | undefined;
  context: BillingContext | undefined;
  isDown: boolean;
}

const scope = vi.hoisted((): RequestScope => ({ config: undefined, context: undefined, isDown: false }));

vi.mock("@softure-ai/core/next", () => ({
  getSoftureConfig: () => {
    if (scope.config === undefined) throw new Error("test: no config registered");
    return scope.config;
  },
}));
vi.mock("../src/next/context.ts", () => ({
  getBillingContext: () => (scope.context === undefined || scope.isDown ? Promise.reject(new Error("test: the database is down at 10.0.0.5")) : Promise.resolve(scope.context)),
}));
vi.mock("@softure-ai/mcp-access/tokens", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@softure-ai/mcp-access/tokens")>()),
  createMcpAccessContext: () => (scope.context === undefined ? Promise.reject(new Error("test: no context")) : Promise.resolve(scope.context)),
}));

const PLANS: BillingOptionsInput["plans"] = [
  { id: "monthly", name: { en: "Monthly", de: "Monatlich" }, price: { amount: 2900, currency: "PLN" }, period: "month" },
  { id: "lifetime", name: { en: "Lifetime" }, price: { amount: 49900, currency: "PLN" }, period: "lifetime" },
];
const FEED = "https://app.example.com/api/billing/feed";
const PLANS_URL = "https://app.example.com/api/billing/plans";
const ADMIN_EMAIL = "owner@example.com";

function createConfig(addressLimit: number): SoftureConfig {
  return defineSoftureConfig({
    database: { url: "pglite://" },
    locale: "en",
    timezone: "Europe/Warsaw",
    appOrigin: "https://app.example.com",
    modules: [
      security({
        clientIp: headerIp("x-real-ip"),
        buckets: {
          ...AUTH_RATE_LIMIT_BUCKETS,
          ...PRIVACY_RATE_LIMIT_BUCKETS,
          ...BILLING_RATE_LIMIT_BUCKETS,
          ...API_TOKEN_RATE_LIMIT_BUCKETS,
          api: { limit: addressLimit, windowMinutes: 15, key: "ip" },
        },
        cleanupProbability: 0,
      }),
      auth({ password: { scrypt: { cost: 2 ** 10 } }, requireConsent: false, adminEmails: [ADMIN_EMAIL] }),
      privacy(),
      mcpAccess({
        serverName: "acme",
        apiTokens: {
          prefix: "acme_",
          scopes: [
            { name: BILLING_FEED_SCOPE, access: "read", description: { en: "Reads the app's sales." } },
            { name: "recipes:read", access: "read", description: { en: "Reads your recipes." } },
          ],
        },
      }),
      billing({ plans: PLANS }),
    ],
  });
}

describe("the sales feed routes", () => {
  let database: TestDatabase;
  let ctx: BillingContext;
  let ownerId: string;
  let adaId: string;
  let log: MockInstance<typeof console.error>;

  const setUp = async (addressLimit = 300) => {
    const config = createConfig(addressLimit);
    database = await createTestDatabase(config.modules);
    ctx = { db: database.db, clock: createTestClock(NOW), config };
    scope.config = config;
    scope.context = ctx;
    scope.isDown = false;
    ownerId = await createAccount({ ctx }, ADMIN_EMAIL);
    adaId = await createAccount({ ctx }, "ada@example.com");
  };

  beforeEach(async () => {
    log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await setUp();
  });
  afterEach(async () => {
    await database.close();
    log.mockRestore();
  });

  async function issue(userId: string, scopes: readonly string[] = [BILLING_FEED_SCOPE]): Promise<string> {
    const issued = await issueRouteToken(ctx, { userId, name: "Lead generator", scopes });
    if (!issued.ok) throw new Error(`issue failed: ${issued.error}`);
    return issued.value.token;
  }

  function get(url: string, token?: string, headers: Record<string, string> = {}): Request {
    return new Request(url, { headers: { "x-real-ip": "203.0.113.7", ...(token === undefined ? {} : { authorization: `Bearer ${token}` }), ...headers } });
  }

  async function read(response: Response): Promise<{ status: number; body: unknown; cache: string | null }> {
    return { status: response.status, body: await response.json(), cache: response.headers.get("cache-control") };
  }

  it("answers an admin's token with the page, oldest first, and a cursor to read on", async () => {
    await recordPayment(ctx, { provider: "stripe", checkoutId: "cs_test_a1", paymentId: "pi_test_a1", userId: adaId, planId: "monthly", amount: 2900, currency: "PLN" });
    await refundPayment(ctx, { provider: "stripe", paymentId: "pi_test_a1" });
    const token = await issue(ownerId);

    const first = await read(await billingFeedRoute(get(`${FEED}?limit=1`, token)));
    expect(first).toMatchObject({
      status: 200,
      cache: "no-store",
      body: {
        events: [
          {
            type: "payment.recorded",
            occurredAt: NOW.toISOString(),
            accountId: adaId,
            email: "ada@example.com",
            planId: "monthly",
            amount: 2900,
            currency: "PLN",
            provider: "stripe",
            providerRef: "cs_test_a1",
            access: { status: "paid", endsAt: "2026-11-16T23:00:00.000Z" },
            invoice: null,
            channel: null,
          },
        ],
        hasMore: true,
      },
    });
    const { cursor } = first.body as { cursor: string };
    const second = await read(await billingFeedRoute(get(`${FEED}?after=${cursor}`, token)));
    expect(second).toMatchObject({ status: 200, body: { events: [{ type: "payment.refunded", amount: 2900 }], hasMore: false } });
    expect(Object.keys((second.body as { events: object[] }).events[0] ?? {}).sort()).toEqual(
      ["access", "accountId", "amount", "channel", "currency", "email", "id", "invoice", "occurredAt", "planId", "provider", "providerRef", "type"].sort(),
    );
  });

  it("refuses a request without a token, with a token it does not know, and a revoked one", async () => {
    expect(await read(await billingFeedRoute(get(FEED)))).toMatchObject({ status: 401, body: { error: "api_token_missing" }, cache: "no-store" });
    expect(await read(await billingFeedRoute(get(FEED, "acme_not-a-real-token")))).toMatchObject({ status: 401, body: { error: "api_token_invalid" } });
    const issued = await issueRouteToken(ctx, { userId: ownerId, name: "Old", scopes: [BILLING_FEED_SCOPE] });
    if (!issued.ok) throw new Error(issued.error);
    await revokeAccessToken(ctx, { userId: ownerId, tokenId: issued.value.id });
    expect((await billingFeedRoute(get(FEED, issued.value.token))).status).toBe(401);
    expect((await billingPlansRoute(get(PLANS_URL))).status).toBe(401);
  });

  it("refuses an admin's token without the scope, and a token of an account that is not an admin", async () => {
    const otherScope = await issue(ownerId, ["recipes:read"]);
    expect(await read(await billingFeedRoute(get(FEED, otherScope)))).toMatchObject({ status: 403, body: { error: "api_scope_missing", missingScopes: [BILLING_FEED_SCOPE] } });
    const notAdmin = await issue(adaId);
    expect(await read(await billingFeedRoute(get(FEED, notAdmin)))).toEqual({ status: 403, body: { error: "feed_forbidden" }, cache: "no-store" });
    expect(await read(await billingPlansRoute(get(PLANS_URL, notAdmin)))).toEqual({ status: 403, body: { error: "feed_forbidden" }, cache: "no-store" });
  });

  it("refuses any query but one after and one limit in range, before reading the feed", async () => {
    const token = await issue(ownerId);
    const queries = [
      "?limit=0",
      "?limit=501",
      "?limit=01",
      "?limit=1.5",
      "?limit=-1",
      "?limit=1e2",
      "?limit=",
      "?limit=1&limit=2",
      "?after=a&after=b",
      "?after=",
      `?after=${"a".repeat(65)}`,
      "?cursor=abc",
      "?limit=10&sql=select",
      `?limit=10&${"x".repeat(300)}`,
    ];
    for (const query of queries) {
      expect(await read(await billingFeedRoute(get(`${FEED}${query}`, token))), query).toEqual({ status: 400, body: { error: "feed_query_invalid" }, cache: "no-store" });
    }
    for (const after of ["not-a-cursor", "djEuMS4w", "dj=xLjE", encodeURIComponent("' OR 1=1 --")]) {
      const response = await read(await billingFeedRoute(get(`${FEED}?after=${after}`, token)));
      expect(response.status, after).toBe(400);
      expect(["feed_cursor_invalid", "feed_query_invalid"], after).toContain((response.body as { error: string }).error);
    }
    expect(await read(await billingPlansRoute(get(`${PLANS_URL}?x=1`, token)))).toMatchObject({ status: 400, body: { error: "feed_query_invalid" } });
  });

  it("answers the plans with their prices, in the configured order", async () => {
    const token = await issue(ownerId);
    expect(await read(await billingPlansRoute(get(PLANS_URL, token)))).toEqual({
      status: 200,
      cache: "no-store",
      body: {
        plans: [
          { id: "monthly", name: { en: "Monthly", de: "Monatlich" }, price: { amount: 2900, currency: "PLN" }, period: { unit: "month", count: 1 } },
          { id: "lifetime", name: { en: "Lifetime" }, price: { amount: 49900, currency: "PLN" }, period: { unit: "lifetime" } },
        ],
      },
    });
  });

  it("counts requests per address before it looks a token up", async () => {
    await database.close();
    await setUp(2);
    const lookups = vi.spyOn(ctx.db, "select");
    expect((await billingFeedRoute(get(FEED, "acme_guess-1"))).status).toBe(401);
    expect((await billingFeedRoute(get(FEED, "acme_guess-2"))).status).toBe(401);
    const before = lookups.mock.calls.length;
    const limited = await billingFeedRoute(get(FEED, "acme_guess-3"));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toMatch(/^[0-9]+$/);
    expect(lookups.mock.calls.length).toBe(before);
    lookups.mockRestore();
  });

  it("answers 503 with no detail when the database fails, and logs no secret", async () => {
    const token = await issue(ownerId);
    scope.isDown = true;
    const response = await billingFeedRoute(get(FEED, token));
    expect(await read(response)).toEqual({ status: 503, body: { error: "feed_unavailable" }, cache: "no-store" });
    const logged = log.mock.calls.map((call) => call.join(" ")).join("\n");
    expect(logged).toContain("@softure-ai/billing: authorizing a sales feed request failed");
    expect(logged).not.toContain(token);
    expect(logged).not.toContain("10.0.0.5");
  });

  it("exports only GET handlers", async () => {
    const entry = await import("@softure-ai/billing/feed");
    expect(Object.keys(entry).sort()).toEqual(["BILLING_FEED_SCOPE", "billingFeedRoute", "billingPlansRoute"]);
  });
});
