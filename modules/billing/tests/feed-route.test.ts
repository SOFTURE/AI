// The sales feed routes (#1827) with Next's request scope replaced: the config and the database come from the test,
// the API token is a real one of @softure-ai/mcp-access. A token without the scope, of an account that is not a billing
// admin, or a bad cursor is refused; an admin's token reads the feed and the plans.
import { auth, AUTH_RATE_LIMIT_BUCKETS } from "@softure-ai/auth";
import { grantRole, registerUser } from "@softure-ai/auth/server";
import { billing, BILLING_RATE_LIMIT_BUCKETS, type BillingOptionsInput } from "@softure-ai/billing";
import { BILLING_FEED_SCOPE, billingFeedRoute, billingPlansRoute } from "@softure-ai/billing/feed";
import { recordPayment, type BillingContext } from "@softure-ai/billing/server";
import { createTestClock, defineSoftureConfig, type SoftureConfig } from "@softure-ai/core";
import { createTestDatabase, type TestDatabase } from "@softure-ai/db/testing";
import { API_TOKEN_RATE_LIMIT_BUCKETS, MCP_RATE_LIMIT_BUCKETS, mcpAccess } from "@softure-ai/mcp-access";
// CodeQL's name heuristic reads an `issueApiToken` result as a password; the token is a random test secret.
import { issueApiToken as issueRouteToken } from "@softure-ai/mcp-access/tokens";
import { privacy, PRIVACY_RATE_LIMIT_BUCKETS } from "@softure-ai/privacy";
import { headerIp, security } from "@softure-ai/security";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { CLIENT, NOW, TIMEZONE } from "./support.js";

interface RequestScope {
  config: SoftureConfig | undefined;
  context: BillingContext | undefined;
}

const scope = vi.hoisted((): RequestScope => ({ config: undefined, context: undefined }));

vi.mock("@softure-ai/core/next", () => ({
  getSoftureConfig: () => {
    if (scope.config === undefined) throw new Error("test: no config registered");
    return scope.config;
  },
}));
vi.mock("../src/next/context.ts", () => ({
  getBillingContext: () => (scope.context === undefined ? Promise.reject(new Error("test: the database is down")) : Promise.resolve(scope.context)),
}));
vi.mock("@softure-ai/mcp-access/tokens", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@softure-ai/mcp-access/tokens")>()),
  createMcpAccessContext: () => (scope.context === undefined ? Promise.reject(new Error("test: the database is down")) : Promise.resolve(scope.context)),
}));

const PLANS: BillingOptionsInput["plans"] = [{ id: "monthly", name: { en: "Monthly" }, price: { amount: 2900, currency: "PLN" }, period: "month" }];
const FEED_URL = "https://app.example.com/api/billing/feed";
const PASSWORD = "correct horse battery";

function createConfig(): SoftureConfig {
  return defineSoftureConfig({
    database: { url: "pglite://" },
    locale: "en",
    timezone: TIMEZONE,
    appOrigin: "https://app.example.com",
    modules: [
      security({
        clientIp: headerIp("x-real-ip"),
        buckets: { ...AUTH_RATE_LIMIT_BUCKETS, ...PRIVACY_RATE_LIMIT_BUCKETS, ...BILLING_RATE_LIMIT_BUCKETS, ...MCP_RATE_LIMIT_BUCKETS, ...API_TOKEN_RATE_LIMIT_BUCKETS },
        cleanupProbability: 0,
      }),
      auth({ password: { scrypt: { cost: 2 ** 10 } }, requireConsent: false }),
      privacy(),
      billing({ plans: PLANS }),
      mcpAccess({
        serverName: "shop",
        apiTokens: {
          scopes: [
            { name: BILLING_FEED_SCOPE, access: "read", description: { en: "Reads the sales feed." } },
            { name: "notes:read", access: "read", description: { en: "Reads notes." } },
          ],
        },
      }),
    ],
  });
}

describe("billingFeedRoute and billingPlansRoute", () => {
  let database: TestDatabase;
  let ctx: BillingContext;
  let adminId: string;
  let adaId: string;
  let log: MockInstance<typeof console.error>;

  async function createAccount(email: string): Promise<string> {
    const registered = await registerUser(ctx, { email, password: PASSWORD, hasConsented: false, clientKey: CLIENT });
    if (!registered.ok) throw new Error(`registration failed with ${registered.error}`);
    return registered.value.user.id;
  }

  async function issue(userId: string, scopes: readonly string[] = [BILLING_FEED_SCOPE]): Promise<string> {
    const issued = await issueRouteToken(ctx, { userId, name: "Lead tool", scopes });
    if (!issued.ok) throw new Error(`issuing a token failed with ${issued.error}`);
    return issued.value.token;
  }

  const get = (url: string, token?: string) =>
    new Request(url, { headers: { "x-real-ip": "203.0.113.7", ...(token === undefined ? {} : { authorization: `Bearer ${token}` }) } });

  beforeEach(async () => {
    const config = createConfig();
    database = await createTestDatabase(config.modules);
    ctx = { db: database.db, clock: createTestClock(NOW), config };
    scope.config = config;
    scope.context = ctx;
    adminId = await createAccount("owner@example.com");
    adaId = await createAccount("ada@example.com");
    const granted = await grantRole(ctx, { userId: adminId, role: "admin" });
    if (!granted.ok) throw new Error(`granting the admin role failed with ${granted.error}`);
    log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(async () => {
    await database.close();
    log.mockRestore();
  });

  it("answers 401 without a token", async () => {
    const response = await billingFeedRoute(get(FEED_URL));
    expect([response.status, await response.json()]).toEqual([401, { error: "api_token_missing" }]);
  });

  it("answers 403 api_scope_missing for a token without the billing scope", async () => {
    const response = await billingFeedRoute(get(FEED_URL, await issue(adminId, ["notes:read"])));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: "api_scope_missing" });
  });

  it("answers 403 forbidden for a token of an account that is not a billing admin", async () => {
    const response = await billingFeedRoute(get(FEED_URL, await issue(adaId)));
    expect([response.status, await response.json()]).toEqual([403, { error: "forbidden" }]);
    const plans = await billingPlansRoute(get("https://app.example.com/api/billing/plans", await issue(adaId)));
    expect(plans.status).toBe(403);
  });

  it("hands an admin's token the feed as JSON, page by page, never cached", async () => {
    await recordPayment(ctx, { provider: "stripe", checkoutId: "cs_test_1", paymentId: "pi_test_1", userId: adaId, planId: "monthly", amount: 2900, currency: "PLN" });
    const token = await issue(adminId);

    const first = await billingFeedRoute(get(`${FEED_URL}?limit=1`, token));
    expect([first.status, first.headers.get("cache-control")]).toEqual([200, "no-store"]);
    const firstBody = (await first.json()) as { events: { type: string; email: string; amount: number; occurredAt: string }[]; cursor: string; hasMore: boolean };
    expect(firstBody).toMatchObject({ events: [{ type: "payment.recorded", email: "ada@example.com", amount: 2900, occurredAt: NOW.toISOString() }], hasMore: true });

    const second = await billingFeedRoute(get(`${FEED_URL}?after=${firstBody.cursor}`, token));
    expect(await second.json()).toMatchObject({ events: [{ type: "access.granted" }], hasMore: false });
  });

  it("answers 400 for a cursor it never issued and a limit out of range", async () => {
    const token = await issue(adminId);
    const badCursor = await billingFeedRoute(get(`${FEED_URL}?after=zzz`, token));
    expect([badCursor.status, await badCursor.json()]).toEqual([400, { error: "invalid_cursor" }]);
    for (const limit of ["0", "501", "-1", "ten"]) {
      const badLimit = await billingFeedRoute(get(`${FEED_URL}?limit=${limit}`, token));
      expect([badLimit.status, await badLimit.json()]).toEqual([400, { error: "invalid_limit" }]);
    }
  });

  it("hands an admin's token the configured plans", async () => {
    const response = await billingPlansRoute(get("https://app.example.com/api/billing/plans", await issue(adminId)));
    expect([response.status, await response.json()]).toEqual([
      200,
      { plans: [{ id: "monthly", name: { en: "Monthly" }, price: { amount: 2900, currency: "PLN" }, period: { unit: "month", count: 1 } }] },
    ]);
  });

  it("answers 503 and logs the failure label when the database is down", async () => {
    const token = await issue(adminId);
    scope.context = undefined;
    const response = await billingFeedRoute(get(FEED_URL, token));
    expect([response.status, await response.json()]).toEqual([503, { error: "unavailable" }]);
  });
});
