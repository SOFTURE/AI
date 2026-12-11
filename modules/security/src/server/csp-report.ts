// The route that receives Content-Security-Policy violation reports (`/api/csp-report`). Anyone can call it, so
// it counts the client in a rate-limit bucket and reads a capped body before parsing. Both report formats are
// accepted: `application/csp-report` from `report-uri` (one `{ "csp-report": { … } }`, kebab-case keys) and
// `application/reports+json` from the Reporting API's `report-to` (an array of `{ type: "csp-violation", body }`).
import { z } from "zod";
import { readSmallBody } from "../read-small-body.js";
import type { SecurityErrorCode } from "../contract.js";
import { identifyClient } from "./identify.js";
import { consumeRateLimit, type SecurityContext } from "./rate-limit.js";

/** One violation, the same shape whatever format the browser sent. Strings are cut to `MAX_FIELD_LENGTH`. */
export interface CspViolation {
  /** The page where it happened. */
  readonly documentUrl: string | null;
  /** What was blocked: a URL, `inline`, `eval`, … */
  readonly blockedUrl: string | null;
  /** The directive that refused it, e.g. `script-src-elem`. */
  readonly effectiveDirective: string | null;
  /** `"report"` in report-only mode, `"enforce"` when blocked. */
  readonly disposition: string | null;
  readonly sourceFile: string | null;
  readonly lineNumber: number | null;
  readonly columnNumber: number | null;
  /** The first characters of the blocked inline script or style, when the policy asks for `'report-sample'`. */
  readonly sample: string | null;
}

export interface CspReportHandlerOptions {
  /** A bucket from `security({ buckets })`, e.g. `"csp-report": { limit: 60, windowMinutes: 15 }`. */
  readonly bucket: string;
  /** Called once per violation, e.g. to log it through the app's logger. A throw becomes a 500. */
  readonly onViolation: (violation: CspViolation, request: Request) => void | Promise<void>;
  /** The largest body read, in bytes; 16 KiB by default. */
  readonly maxBytes?: number;
}

const DEFAULT_MAX_BYTES = 16 * 1024;
/** Longer report fields are cut: a report is evidence, not a place to store a page. */
export const MAX_FIELD_LENGTH = 512;
const MAX_REPORTS_PER_BODY = 20;

/**
 * A `POST` route handler: `export const POST = createCspReportHandler(getSecurityContext, { bucket, onViolation })`.
 * Answers 204 after `onViolation` ran for each violation, 400 for an unidentified client or a body that is not a
 * report, 413 for a body over `maxBytes`, 429 with `Retry-After` over the bucket's limit.
 */
export function createCspReportHandler(
  getContext: () => SecurityContext | Promise<SecurityContext>,
  options: CspReportHandlerOptions,
): (request: Request) => Promise<Response> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  return async (request) => {
    const ctx = await getContext();
    const client = identifyClient(ctx, request.headers);
    if (!client.ok) return errorResponse(client.error, 400);

    const limit = await consumeRateLimit(ctx, { bucket: options.bucket, key: client.value });
    if (!limit.ok) {
      return errorResponse(limit.error, 429, { "retry-after": String(limit.retryAfterSeconds) });
    }

    const body = await readSmallBody(request, { maxBytes });
    if (!body.ok) return errorResponse(body.error, body.error === "security.body_too_large" ? 413 : 400);

    const violations = parseCspReports(body.value);
    if (violations === null) return errorResponse("security.csp_report_invalid", 400);
    for (const violation of violations) {
      await options.onViolation(violation, request);
    }
    return new Response(null, { status: 204 });
  };
}

const optionalText = z.unknown().optional().transform((value) => (typeof value === "string" && value !== "" ? value.slice(0, MAX_FIELD_LENGTH) : null));
const optionalNumber = z.unknown().optional().transform((value) => (typeof value === "number" && Number.isFinite(value) ? value : null));

/** `report-to` (Reporting API): an array of typed reports, camelCase keys. */
const reportingApiBodySchema = z.array(z.looseObject({ type: z.unknown().optional(), url: z.unknown().optional(), body: z.unknown().optional() }));
const reportingApiViolationSchema = z.looseObject({
  documentURL: optionalText,
  blockedURL: optionalText,
  effectiveDirective: optionalText,
  disposition: optionalText,
  sourceFile: optionalText,
  lineNumber: optionalNumber,
  columnNumber: optionalNumber,
  sample: optionalText,
});

/** `report-uri`: one `{ "csp-report": { … } }`, kebab-case keys. */
const reportUriBodySchema = z.looseObject({
  "csp-report": z.looseObject({
    "document-uri": optionalText,
    "blocked-uri": optionalText,
    "effective-directive": optionalText,
    "violated-directive": optionalText,
    disposition: optionalText,
    "source-file": optionalText,
    "line-number": optionalNumber,
    "column-number": optionalNumber,
    "script-sample": optionalText,
  }),
});

/**
 * The violations in a report body of either format, or null when it is not JSON or not a report. Reporting API
 * entries of other types (deprecation, intervention) are skipped. At most 20 per body.
 */
export function parseCspReports(text: string): CspViolation[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const reports = reportingApiBodySchema.safeParse(parsed);
  if (reports.success) {
    const violations: CspViolation[] = [];
    for (const entry of reports.data.slice(0, MAX_REPORTS_PER_BODY)) {
      if (entry.type !== "csp-violation") continue;
      const body = reportingApiViolationSchema.safeParse(entry.body);
      if (!body.success) return null;
      const report = body.data;
      violations.push({
        documentUrl: report.documentURL ?? optionalText.parse(entry.url),
        blockedUrl: report.blockedURL,
        effectiveDirective: report.effectiveDirective,
        disposition: report.disposition,
        sourceFile: report.sourceFile,
        lineNumber: report.lineNumber,
        columnNumber: report.columnNumber,
        sample: report.sample,
      });
    }
    return violations;
  }
  const legacy = reportUriBodySchema.safeParse(parsed);
  if (!legacy.success) return null;
  const report = legacy.data["csp-report"];
  return [
    {
      documentUrl: report["document-uri"],
      blockedUrl: report["blocked-uri"],
      effectiveDirective: report["effective-directive"] ?? report["violated-directive"],
      disposition: report.disposition,
      sourceFile: report["source-file"],
      lineNumber: report["line-number"],
      columnNumber: report["column-number"],
      sample: report["script-sample"],
    },
  ];
}

function errorResponse(error: SecurityErrorCode, status: number, headers: Record<string, string> = {}): Response {
  return Response.json({ error }, { status, headers });
}
