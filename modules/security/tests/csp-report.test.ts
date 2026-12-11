import { afterEach, describe, expect, it } from "vitest";
import { createCspReportHandler, CSP_REPORT_MAX_FIELD_LENGTH, parseCspReports, type CspViolation } from "@softure-ai/security/server";
import { createTestSecurity, type TestSecurity } from "./support.js";

const BUCKETS = { "csp-report": { limit: 2, windowMinutes: 15 } };

let security: TestSecurity | undefined;

afterEach(async () => {
  await security?.database.close();
  security = undefined;
});

async function setUp(): Promise<{ handler: (request: Request) => Promise<Response>; seen: CspViolation[] }> {
  security = await createTestSecurity({ buckets: BUCKETS });
  const { ctx } = security;
  const seen: CspViolation[] = [];
  const handler = createCspReportHandler(() => ctx, {
    bucket: "csp-report",
    onViolation: (violation) => {
      seen.push(violation);
    },
  });
  return { handler, seen };
}

function post(body: string, headers: Record<string, string> = { "x-real-ip": "203.0.113.7" }): Request {
  return new Request("http://localhost:3000/api/csp-report", { method: "POST", body, headers });
}

const LEGACY = JSON.stringify({
  "csp-report": {
    "document-uri": "https://app.example.com/account",
    "blocked-uri": "inline",
    "violated-directive": "script-src-elem",
    disposition: "report",
    "source-file": "https://app.example.com/account",
    "line-number": 12,
    "column-number": 3,
    "script-sample": "alert(1)",
  },
});

const REPORTING_API = JSON.stringify([
  {
    type: "csp-violation",
    url: "https://app.example.com/account",
    body: {
      documentURL: "https://app.example.com/account",
      blockedURL: "https://cdn.example.net/x.js",
      effectiveDirective: "script-src-elem",
      disposition: "enforce",
      lineNumber: 1,
    },
  },
  { type: "deprecation", url: "https://app.example.com/", body: { id: "x" } },
]);

describe("createCspReportHandler", () => {
  it("passes a report-uri report to onViolation and answers 204", async () => {
    const { handler, seen } = await setUp();
    const response = await handler(post(LEGACY));
    expect(response.status).toBe(204);
    expect(seen).toEqual([
      {
        documentUrl: "https://app.example.com/account",
        blockedUrl: "inline",
        effectiveDirective: "script-src-elem",
        disposition: "report",
        sourceFile: "https://app.example.com/account",
        lineNumber: 12,
        columnNumber: 3,
        sample: "alert(1)",
      },
    ]);
  });

  it("passes the csp-violation entries of a Reporting API body and skips other types", async () => {
    const { handler, seen } = await setUp();
    expect((await handler(post(REPORTING_API))).status).toBe(204);
    expect(seen).toEqual([
      {
        documentUrl: "https://app.example.com/account",
        blockedUrl: "https://cdn.example.net/x.js",
        effectiveDirective: "script-src-elem",
        disposition: "enforce",
        sourceFile: null,
        lineNumber: 1,
        columnNumber: null,
        sample: null,
      },
    ]);
  });

  it("answers 400 for a body that is not a report and for a client it cannot identify", async () => {
    const { handler, seen } = await setUp();
    for (const body of ["not json", "{}", "[1]", '[{"type":"csp-violation","body":"x"}]', '{"csp-report":[]}']) {
      const response = await handler(post(body, { "x-real-ip": "203.0.113.8" }));
      expect(response.status, body).toBe(400);
      expect(await response.json()).toEqual({ error: "security.csp_report_invalid" });
      security?.clock.advance(15 * 60_000);
    }
    const anonymous = await handler(post(LEGACY, {}));
    expect(anonymous.status).toBe(400);
    expect(await anonymous.json()).toEqual({ error: "security.client_unidentified" });
    expect(seen).toEqual([]);
  });

  it("answers 413 for a body over the cap", async () => {
    const { handler } = await setUp();
    const response = await handler(post(`{"csp-report":{"document-uri":"${"a".repeat(17 * 1024)}"}}`));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "security.body_too_large" });
  });

  it("answers 429 with Retry-After over the bucket's limit", async () => {
    const { handler, seen } = await setUp();
    expect((await handler(post(LEGACY))).status).toBe(204);
    expect((await handler(post(LEGACY))).status).toBe(204);
    const limited = await handler(post(LEGACY));
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
    expect(seen).toHaveLength(2);
  });
});

describe("parseCspReports", () => {
  it("cuts long fields and keeps at most 20 entries per body", () => {
    const entry = { type: "csp-violation", body: { blockedURL: "b".repeat(2000) } };
    const violations = parseCspReports(JSON.stringify(Array.from({ length: 30 }, () => entry))) ?? [];
    expect(violations).toHaveLength(20);
    expect(violations[0]?.blockedUrl).toHaveLength(CSP_REPORT_MAX_FIELD_LENGTH);
  });

  it("returns an empty list for a Reporting API body without violations", () => {
    expect(parseCspReports("[]")).toEqual([]);
  });
});
