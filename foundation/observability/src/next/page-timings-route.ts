import { metrics, type Histogram, type Meter } from "@opentelemetry/api";
import { z } from "zod";

import {
  MAX_PAGE_TIMING_ENTRIES,
  MAX_PAGE_TIMING_SECONDS,
  MAX_PAGE_TIMINGS_BODY_BYTES,
  PAGE_DEVICES,
  PAGE_TIMINGS,
} from "../page-timings.js";

/** The browser's page timings; Prometheus reads `browser_page_timing_seconds` with `route`, `device` and `timing`. */
export const PAGE_TIMING_METRIC_NAME = "browser.page.timing";

const BUCKETS = [0.05, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 60];

/** A body over the cap, told apart from any JSON value. */
const TOO_LARGE: unique symbol = Symbol("too-large");

const HEADERS = { "cache-control": "private, no-store" } as const;

/** What `limit` answers: go on, or wait this many seconds. */
export type PageTimingsLimit = { readonly ok: true } | { readonly ok: false; readonly retryAfterSeconds: number };

export type PageTimingsRouteOptions = {
  /** The app's route patterns, the same list its browser reporter matches paths against. */
  routes: readonly string[];
  /** Whether this request may report (the app's session). Refused: 401. */
  isAllowed: (request: Request) => Promise<boolean>;
  /** The app's rate limit, asked for a valid report before it is recorded. Refused: 429 with `retry-after`. */
  limit?: (request: Request) => Promise<PageTimingsLimit>;
  /** The meter to record on (tests); the global meter, read at the first report, by default. */
  meter?: Meter;
};

/**
 * A `POST` route handler for the reports `startPageTimings` (`./browser`) sends: 401 when `isAllowed` refuses, 413 for
 * a body over 16 KB, 400 for one that is not JSON or names a route outside `routes`, 429 when `limit` refuses, else
 * every entry is recorded on the histogram `browser.page.timing` (s) by route, device and timing, and 204. Never
 * cached. Without a meter provider (no metric export) the report is accepted and costs nothing.
 */
export function createPageTimingsRoute(options: PageTimingsRouteOptions): { POST: (request: Request) => Promise<Response> } {
  const [first, ...rest] = options.routes;
  if (first === undefined) throw new Error("createPageTimingsRoute needs at least one route pattern");
  const schema = z
    .object({
      entries: z
        .array(
          z
            .object({
              route: z.enum([first, ...rest]),
              device: z.enum(PAGE_DEVICES),
              timing: z.enum(PAGE_TIMINGS),
              seconds: z.number().finite().min(0).max(MAX_PAGE_TIMING_SECONDS),
            })
            .strict(),
        )
        .min(1)
        .max(MAX_PAGE_TIMING_ENTRIES),
    })
    .strict();
  let histogram: Histogram | null = null;
  const getHistogram = (): Histogram => {
    histogram ??= (options.meter ?? metrics.getMeter("@softure-ai/observability")).createHistogram(PAGE_TIMING_METRIC_NAME, {
      unit: "s",
      description: "Page and screen load timings the browser measured",
      advice: { explicitBucketBoundaries: BUCKETS },
    });
    return histogram;
  };

  return {
    POST: async (request) => {
      if (!(await options.isAllowed(request))) return answer(401);
      const body = await readBody(request);
      if (body === TOO_LARGE) return answer(413);
      const parsed = schema.safeParse(body);
      if (!parsed.success) return answer(400);
      const limited = (await options.limit?.(request)) ?? { ok: true };
      if (!limited.ok) return new Response(null, { status: 429, headers: { ...HEADERS, "retry-after": String(limited.retryAfterSeconds) } });
      const recorder = getHistogram();
      for (const { route, device, timing, seconds } of parsed.data.entries) recorder.record(seconds, { route, device, timing });
      return answer(204);
    },
  };
}

function answer(status: number): Response {
  return new Response(null, { status, headers: HEADERS });
}

/** The body as JSON; `null` when it is not JSON, `TOO_LARGE` past the cap (by its header or its text). */
async function readBody(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_PAGE_TIMINGS_BODY_BYTES) return TOO_LARGE;
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_PAGE_TIMINGS_BODY_BYTES) return TOO_LARGE;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
