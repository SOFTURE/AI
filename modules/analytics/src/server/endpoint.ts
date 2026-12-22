// The public funnel endpoint: a POST beacon from the browser (`navigator.sendBeacon`, body
// `step=<id>`) and a GET pixel (an image on a page, `?step=<id>`). Both take Web `Request`s and
// return `Response`s, so the Next adapter only supplies the context.
//
// Bad input is not an error: an unknown step, a step of another kind, a body too large or a request
// that did not come from one of this app's pages gets the same answer as a counted one (204, or the
// pixel). A scanner gets no oracle, and access logs that record every 4xx do not fill with noise.
// The only other answer is 503, when the count did not reach the database.
//
// The wire format is configurable (`funnel.wire`): the step may come under several field names, so
// pages cached with an older format keep counting, and with `channelField` a page may send its channel
// itself, under one name or several. That channel is no less trusted than the Referer's: both come
// from the client.
//
// A pixel step that names its pages (`pages`) counts only from one of them: a framework that
// prefetches a link loads the linked page's pixel with the current page as its Referer, which would
// otherwise count that step from every page linking to it.
//
// The origin check is a noise filter, not a defence: headers come from the client, and a forged
// Referer passes. The rate limit is the defence against a flood: a token bucket per step
// (`funnel.rateLimit`), held in this process's memory, so a request over it writes nothing and gets
// the counted answer. It is keyed by step, never by address: a per-address limit would store the
// address of every visitor, and the module promises to store none. The daily channel cap bounds the
// table's growth.
import type { SoftureConfig } from "@softure-ai/core";
import { readSmallBody } from "@softure-ai/security";
import { deriveChannel, isFirstParty, parseChannel, readChannel } from "./channel.js";
import { findPublicStep, recordFunnelStepQuietly, type AnalyticsContext } from "./funnel.js";
import { toFieldList, type FunnelStep } from "../options.js";
import { getAnalyticsOptions } from "./options.js";

/** The beacon's body is `step=<id>`; anything larger is not a beacon. */
export const MAX_BEACON_BYTES = 256;
/** The default field (body of a beacon, query of a pixel) that names the step: `funnel.wire.stepFields[0]`. */
export const STEP_FIELD = "step";

const MINUTE_MS = 60_000;
const NO_STORE = { "cache-control": "no-store" };
/** A transparent 1×1 GIF: the smallest image every browser accepts. */
const PIXEL = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), (character) => character.charCodeAt(0));

/** `POST`: a beacon step reported by a page of this app. */
export async function handleFunnelBeacon(ctx: AnalyticsContext, request: Request): Promise<Response> {
  const counted = await countBeacon(ctx, request);
  return new Response(null, { status: counted ? 204 : 503, headers: NO_STORE });
}

/** `GET`: a pixel step requested by an image on a page of this app. */
export async function handleFunnelPixel(ctx: AnalyticsContext, request: Request): Promise<Response> {
  const counted = await countPixel(ctx, request);
  if (!counted) return new Response(null, { status: 503, headers: NO_STORE });
  return new Response(PIXEL, { status: 200, headers: { ...NO_STORE, "content-type": "image/gif" } });
}

/** False only when a count failed in the database; ignored input counts as handled. */
async function countBeacon(ctx: AnalyticsContext, request: Request): Promise<boolean> {
  const visit = readVisit(ctx.config, request);
  if (visit === null) return true;
  const body = await readSmallBody(request, { maxBytes: MAX_BEACON_BYTES });
  if (!body.ok) return true;
  return countStep(ctx, new URLSearchParams(body.value), visit, "beacon");
}

async function countPixel(ctx: AnalyticsContext, request: Request): Promise<boolean> {
  const visit = readVisit(ctx.config, request);
  if (visit === null) return true;
  return countStep(ctx, new URL(request.url).searchParams, visit, "pixel");
}

/** Counts the step `fields` name for a visit, with the channel the fields, the page or its path give. */
async function countStep(ctx: AnalyticsContext, fields: URLSearchParams, visit: Visit, via: "beacon" | "pixel"): Promise<boolean> {
  const { funnel, channel: channelOptions } = getAnalyticsOptions(ctx.config);
  const step = findPublicStep(funnel.steps, readSingle(fields, funnel.wire.stepFields), via);
  if (step === null || !isStepPage(step, visit.page)) return true;
  if (!takeAllowance(ctx, step.id)) return true;
  const channelFields = toFieldList(funnel.wire.channelField);
  const sent = channelFields.length === 0 ? null : parseChannel(readSingle(fields, channelFields), channelOptions);
  const channel = sent ?? visit.channel ?? deriveChannel(ctx.config, { hook: funnel.channelFromReferer, label: "funnel.channelFromReferer" }, visit.page);
  return recordFunnelStepQuietly(ctx, { step: step.id, channel });
}

interface Bucket {
  tokens: number;
  updatedAt: number;
  /** When a drop was last logged; null before the first. */
  loggedAt: number | null;
}

/** Each config's buckets by step id: at most `MAX_STEPS` each, dropped with the config. */
const bucketsByConfig = new WeakMap<SoftureConfig, Map<string, Bucket>>();

/**
 * Takes one request from the step's allowance; false when it is spent. A token bucket that holds
 * `perMinute` requests and refills at that rate, so a quiet minute allows a burst of a full minute's
 * worth and a flood counts `perMinute` a minute.
 */
function takeAllowance(ctx: AnalyticsContext, stepId: string): boolean {
  const { rateLimit } = getAnalyticsOptions(ctx.config).funnel;
  if (rateLimit === false) return true;
  let buckets = bucketsByConfig.get(ctx.config);
  if (buckets === undefined) {
    buckets = new Map();
    bucketsByConfig.set(ctx.config, buckets);
  }
  const now = ctx.clock.now().getTime();
  const capacity = rateLimit.perMinute;
  const bucket = buckets.get(stepId) ?? { tokens: capacity, updatedAt: now, loggedAt: null };
  // A clock that moved back refills nothing.
  const elapsed = Math.max(0, now - bucket.updatedAt);
  bucket.tokens = Math.min(capacity, bucket.tokens + (elapsed * capacity) / MINUTE_MS);
  bucket.updatedAt = now;
  buckets.set(stepId, bucket);
  if (bucket.tokens < 1) {
    warnDropOncePerMinute(bucket, { stepId, perMinute: capacity, now });
    return false;
  }
  bucket.tokens -= 1;
  return true;
}

/**
 * Says that a step's requests are being dropped, at most once a minute per step: during a flood real
 * visits are lost too, and the operator must be able to see it. Names the step and the limit only.
 */
function warnDropOncePerMinute(bucket: Bucket, drop: { stepId: string; perMinute: number; now: number }): void {
  if (bucket.loggedAt !== null && drop.now - bucket.loggedAt < MINUTE_MS) return;
  bucket.loggedAt = drop.now;
  console.warn(
    `@softure-ai/analytics: the funnel step "${drop.stepId}" is over its rate limit (${String(drop.perMinute)} a minute); its requests are not counted until it refills`,
  );
}

/**
 * Whether the page a request came from is one the step sits on: any first-party page when the step
 * names none, else a pathname in its list or a page its predicate accepts. A predicate that throws is
 * logged and counts nothing.
 */
function isStepPage(step: FunnelStep, page: URL): boolean {
  const { pages } = step;
  if (pages === undefined) return true;
  if (typeof pages !== "function") return pages.includes(page.pathname);
  try {
    // A copy: the page is read again for its channel.
    return pages(new URL(page)) === true;
  } catch (error) {
    console.error(`@softure-ai/analytics: funnel.steps["${step.id}"].pages failed: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
}

interface Visit {
  /** The channel tag of the page the request came from. */
  readonly channel: string | null;
  /** That page, for `channelFromReferer`. */
  readonly page: URL;
}

/**
 * The visit a request reports for: sent from a page on one of this app's origins (`Referer`, and
 * `Sec-Fetch-Site` when the browser sends it), with that page's channel. Behind a proxy `request.url`
 * carries the server's own host, so the configured origins decide, not the request URL alone. Null
 * for anything else: crawlers, previews and tools fetching the URL directly send no Referer.
 */
function readVisit(config: SoftureConfig, request: Request): Visit | null {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return null;
  const referer = request.headers.get("referer");
  if (referer === null || !URL.canParse(referer)) return null;
  // The request's own query never decides the channel: only the page it came from does.
  const url = new URL(request.url);
  url.search = "";
  const page = new URL(referer);
  if (!isFirstParty(page, { config, url, host: null })) return null;
  return { channel: readChannel(config, { url, referer }), page };
}

/** The value when exactly one appears across `fields` (a step, a sent channel); two or none give null. */
function readSingle(params: URLSearchParams, fields: readonly string[]): string | null {
  const values = fields.flatMap((field) => params.getAll(field));
  return values.length === 1 ? (values[0] ?? null) : null;
}
