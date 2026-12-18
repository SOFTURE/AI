// The sales feed for another system (issue #1827): `GET` route handlers that hand an outbound tool the app's sales
// (`billingFeedRoute`) and its plans with prices (`billingPlansRoute`). Mount them with a rename:
// `export { billingFeedRoute as GET } from "@softure-ai/billing/feed"` in app/api/billing/feed/route.ts, and
// `export { billingPlansRoute as GET } from "@softure-ai/billing/feed"` in app/api/billing/plans/route.ts.
//
// Every request passes, in this order: `requireApiToken` of `@softure-ai/mcp-access/tokens` (the per-address count
// before any lookup, the hashed token, the per-token count, the `billing:feed` scope), then the token's account must
// hold `billing({ adminRole })` (a token is personal; only an admin's sees every account's sales), then the query is
// checked strictly. Refusals carry a code and nothing else; a failure is logged by its label and answered 503.
// Answers are never cached.
import { findUserRoles } from "@softure-ai/auth/server";
import { users } from "@softure-ai/auth";
import { errorLogLabel, type SoftureConfig } from "@softure-ai/core";
import { getSoftureConfig } from "@softure-ai/core/next";
import { apiTokenErrorResponse, createMcpAccessContext, requireApiToken } from "@softure-ai/mcp-access/tokens";
import { eq } from "drizzle-orm";
import { getBillingContext } from "../next/context.js";
import type { BillingContext } from "../server/entitlements.js";
import { getBillingOptions } from "../server/options.js";
import { getBillingPlans } from "../server/plans.js";
import { listSalesEvents, SALES_FEED_MAX_CURSOR_LENGTH, SALES_FEED_MAX_LIMIT, type SalesEvent } from "../server/sales-events.js";

/** The API token scope both routes need; declare it in `mcpAccess({ apiTokens: { scopes } })` with `access: "read"`. */
export const BILLING_FEED_SCOPE = "billing:feed";

/** What a refusal of the billing routes says, after the token checks of mcp-access. */
export type BillingFeedErrorCode = "feed_forbidden" | "feed_query_invalid" | "feed_cursor_invalid" | "feed_unavailable";

const NO_STORE = "no-store";
const FEED_QUERY_KEYS = new Set(["after", "limit"]);
const LIMIT_SHAPE = /^[1-9][0-9]{0,2}$/;
/** Longer than any query the feed takes: refused before it is parsed further. */
const MAX_QUERY_LENGTH = 256;

function answer(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": NO_STORE, "x-content-type-options": "nosniff" } });
}

function refuse(error: BillingFeedErrorCode, status: number): Response {
  return answer({ error }, status);
}

/** Whether the account holds the billing admin role (its rows, or `adminEmails`). */
async function isBillingAdmin(ctx: BillingContext, userId: string): Promise<boolean> {
  const [account] = await ctx.db.select({ id: users.id, email: users.email }).from(users).where(eq(users.id, userId));
  if (account === undefined) return false;
  const roles = await findUserRoles(ctx, account);
  return roles.has(getBillingOptions(ctx.config).adminRole);
}

type Authorized = { readonly ok: true; readonly ctx: BillingContext } | { readonly ok: false; readonly response: Response };

/**
 * The token, its scope and the admin role, in that order. A scope the app does not declare is a setup bug:
 * `requireApiToken` throws, and the caller logs it and answers 503.
 */
async function authorizeFeedRequest(config: SoftureConfig, request: Request): Promise<Authorized> {
  const caller = await requireApiToken(await createMcpAccessContext(config), request, { scopes: [BILLING_FEED_SCOPE] });
  if (!caller.ok) return { ok: false, response: apiTokenErrorResponse(caller) };
  const ctx = await getBillingContext(config);
  if (!(await isBillingAdmin(ctx, caller.value.userId))) return { ok: false, response: refuse("feed_forbidden", 403) };
  return { ok: true, ctx };
}

type FeedQuery = { readonly ok: true; readonly after?: string; readonly limit?: number } | { readonly ok: false };

/** `after` and `limit`, each at most once, nothing else; `limit` a plain integer from 1 to the maximum. */
function readFeedQuery(url: URL): FeedQuery {
  if (url.search.length > MAX_QUERY_LENGTH) return { ok: false };
  const keys = [...url.searchParams.keys()];
  if (keys.some((key) => !FEED_QUERY_KEYS.has(key)) || new Set(keys).size !== keys.length) return { ok: false };
  const after = url.searchParams.get("after");
  const limitText = url.searchParams.get("limit");
  if (after !== null && (after.length === 0 || after.length > SALES_FEED_MAX_CURSOR_LENGTH)) return { ok: false };
  if (limitText !== null && (!LIMIT_SHAPE.test(limitText) || Number(limitText) > SALES_FEED_MAX_LIMIT)) return { ok: false };
  return { ok: true, ...(after === null ? {} : { after }), ...(limitText === null ? {} : { limit: Number(limitText) }) };
}

function toJsonEvent(event: SalesEvent) {
  return {
    id: event.id,
    type: event.type,
    occurredAt: event.occurredAt.toISOString(),
    accountId: event.accountId,
    email: event.email,
    planId: event.planId,
    amount: event.amount,
    currency: event.currency,
    provider: event.provider,
    providerRef: event.providerRef,
    access: event.access === null ? null : { status: event.access.status, endsAt: event.access.endsAt?.toISOString() ?? null },
    invoice: event.invoice,
    channel: event.channel,
  };
}

/** Runs a handler after the checks; anything it throws is logged by label and answered 503. */
async function runFeedHandler(request: Request, handle: (ctx: BillingContext, url: URL) => Promise<Response>): Promise<Response> {
  const config = getSoftureConfig();
  let authorized: Authorized;
  try {
    authorized = await authorizeFeedRequest(config, request);
  } catch (error) {
    // `requireApiToken` answers its own failures; what reaches here is the admin lookup or a setup bug.
    console.error(`@softure-ai/billing: authorizing a sales feed request failed: ${errorLogLabel(error)}`);
    return refuse("feed_unavailable", 503);
  }
  if (!authorized.ok) return authorized.response;
  try {
    return await handle(authorized.ctx, new URL(request.url));
  } catch (error) {
    console.error(`@softure-ai/billing: answering a sales feed request failed: ${errorLogLabel(error)}`);
    return refuse("feed_unavailable", 503);
  }
}

/**
 * `GET ?after=<cursor>&limit=<1..500>`: one page of the sales feed, oldest first:
 * `{ events, cursor, hasMore }` (see `listSalesEvents`). 400 `feed_query_invalid` for any other query,
 * 400 `feed_cursor_invalid` for a cursor the feed did not issue, 403 `feed_forbidden` for a token whose account is not
 * a billing admin, the token refusals of mcp-access (401, 403 `api_scope_missing`, 429), 503 `feed_unavailable`.
 */
export async function billingFeedRoute(request: Request): Promise<Response> {
  return runFeedHandler(request, async (ctx, url) => {
    const query = readFeedQuery(url);
    if (!query.ok) return refuse("feed_query_invalid", 400);
    const page = await listSalesEvents(ctx, { ...(query.after === undefined ? {} : { after: query.after }), ...(query.limit === undefined ? {} : { limit: query.limit }) });
    if (!page.ok) return refuse(page.error === "billing.feed_cursor_invalid" ? "feed_cursor_invalid" : "feed_query_invalid", 400);
    return answer({ events: page.value.events.map(toJsonEvent), cursor: page.value.cursor, hasMore: page.value.hasMore });
  });
}

/**
 * `GET`: the plans the app sells, in its order, with their prices in the currency's minor unit:
 * `{ plans: [{ id, name, price: { amount, currency }, period }] }`, so the outbound tool never hard-codes a price.
 * The checks and refusals of `billingFeedRoute`; it takes no query.
 */
export async function billingPlansRoute(request: Request): Promise<Response> {
  return runFeedHandler(request, (ctx, url) => {
    if (url.search !== "") return Promise.resolve(refuse("feed_query_invalid", 400));
    const plans = getBillingPlans(ctx.config).map((plan) => ({ id: plan.id, name: plan.name, price: plan.price, period: plan.period }));
    return Promise.resolve(answer({ plans }));
  });
}
