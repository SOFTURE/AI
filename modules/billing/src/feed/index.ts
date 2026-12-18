// The sales feed routes for other systems (an app's lead tool, an accounting export), behind an API token of
// `@softure-ai/mcp-access` (an optional peer, loaded only through this entry). Mount them with a rename:
//   app/api/billing/feed/route.ts:  export { billingFeedRoute as GET } from "@softure-ai/billing/feed";
//   app/api/billing/plans/route.ts: export { billingPlansRoute as GET } from "@softure-ai/billing/feed";
// A request needs `Authorization: Bearer <token>` with the `billing:feed` scope (declared by the app in
// `mcpAccess({ apiTokens })`), and the token's account must hold `billing({ adminRole })`. The address and the
// token are counted in the `api` and `api-token` buckets before anything is read. Answers are JSON, never cached.
import { errorLogLabel, type SoftureConfig } from "@softure-ai/core";
import { getSoftureConfig } from "@softure-ai/core/next";
import { apiTokenErrorResponse, createMcpAccessContext, requireApiToken } from "@softure-ai/mcp-access/tokens";
import { getBillingContext } from "../next/context.js";
import type { BillingContext } from "../server/entitlements.js";
import { BILLING_FEED_SCOPE, getFeedPlans, isBillingAdmin, readBillingFeed } from "../server/feed.js";

export {
  BILLING_FEED_DEFAULT_LIMIT,
  BILLING_FEED_MAX_LIMIT,
  BILLING_FEED_SCOPE,
  type BillingFeedEvent,
  type BillingFeedPage,
  type FeedEventType,
  type FeedInvoice,
  type FeedPlan,
} from "../server/feed.js";

const NO_STORE = "no-store";
const LIMIT_PATTERN = /^[0-9]{1,4}$/;

function answerJson(status: number, body: unknown): Response {
  return Response.json(body, { status, headers: { "cache-control": NO_STORE } });
}

/**
 * The caller's billing context once its token holds the scope and its account the admin role, or the refusal's
 * answer: 400, 401, 403, 429 or 503 from `apiTokenErrorResponse`, `403 { error: "forbidden" }` for a token of an
 * account that is not a billing admin.
 */
async function authorizeFeed(request: Request, config: SoftureConfig): Promise<{ readonly ok: true; readonly ctx: BillingContext } | { readonly ok: false; readonly response: Response }> {
  const caller = await requireApiToken(await createMcpAccessContext(config), request, { scopes: [BILLING_FEED_SCOPE] });
  if (!caller.ok) return { ok: false, response: apiTokenErrorResponse(caller) };
  const ctx = await getBillingContext(config);
  if (!(await isBillingAdmin(ctx, caller.value.userId))) return { ok: false, response: answerJson(403, { error: "forbidden" }) };
  return { ok: true, ctx };
}

/**
 * `GET /api/billing/feed?after=<cursor>&limit=<n>`: events oldest first after the cursor (from the first one without
 * it), at most `limit` (1 to 500, default 100). `200 { events, cursor, hasMore }`; pass `cursor` as `after` to read
 * on. `400 { error: "invalid_cursor" }` or `{ error: "invalid_limit" }`; `503 { error: "unavailable" }` when the
 * database fails (logged).
 */
export async function billingFeedRoute(request: Request): Promise<Response> {
  const config = getSoftureConfig();
  try {
    const authorized = await authorizeFeed(request, config);
    if (!authorized.ok) return authorized.response;
    const params = new URL(request.url).searchParams;
    const limitParam = params.get("limit");
    if (limitParam !== null && !LIMIT_PATTERN.test(limitParam)) return answerJson(400, { error: "invalid_limit" });
    const page = await readBillingFeed(authorized.ctx, { after: params.get("after"), ...(limitParam === null ? {} : { limit: Number(limitParam) }) });
    if (!page.ok) return answerJson(400, { error: page.error === "billing.feed_cursor_invalid" ? "invalid_cursor" : "invalid_limit" });
    return answerJson(200, page.value);
  } catch (error) {
    console.error(`@softure-ai/billing: reading the sales feed failed: ${errorLogLabel(error)}`);
    return answerJson(503, { error: "unavailable" });
  }
}

/** `GET /api/billing/plans`: `200 { plans }`, the plans `billing({ plans })` declares with their prices and periods. */
export async function billingPlansRoute(request: Request): Promise<Response> {
  const config = getSoftureConfig();
  try {
    const authorized = await authorizeFeed(request, config);
    if (!authorized.ok) return authorized.response;
    return answerJson(200, { plans: getFeedPlans(config) });
  } catch (error) {
    console.error(`@softure-ai/billing: reading the plans for the sales feed failed: ${errorLogLabel(error)}`);
    return answerJson(503, { error: "unavailable" });
  }
}
