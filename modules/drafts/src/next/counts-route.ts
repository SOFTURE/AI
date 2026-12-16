// The counts route a nav badge reads (`useDraftCounts`): `GET` with the pending counts as JSON for the panel role,
// 404 for everyone while the app has not passed `panelGuard`, 403 for anyone else. Mount it with one line:
// `export { draftCountsRoute as GET } from "@softure-ai/drafts/next"`.
import { errorLogLabel } from "@softure-ai/core";
import { getSoftureConfig } from "@softure-ai/core/next";
import { countPendingDrafts } from "../server/drafts.js";
import { getDraftsOptions } from "../server/options.js";
import { getDraftsContext } from "./context.js";

const HEADERS = { "cache-control": "no-store" } as const;

export async function draftCountsRoute(): Promise<Response> {
  const config = getSoftureConfig();
  const options = getDraftsOptions(config);
  if (options.panelGuard === undefined) return Response.json({ error: "drafts.not_found" }, { status: 404, headers: HEADERS });
  const actor = await options.panelGuard.authorizeRole(options.panelRole);
  if (!actor.ok) return Response.json({ error: "drafts.forbidden" }, { status: 403, headers: HEADERS });
  try {
    return Response.json(await countPendingDrafts(await getDraftsContext(config)), { headers: HEADERS });
  } catch (error) {
    console.error(`@softure-ai/drafts: reading the draft counts failed: ${errorLogLabel(error)}`);
    return Response.json({ error: "drafts.unavailable" }, { status: 503, headers: HEADERS });
  }
}
