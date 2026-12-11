import { getScriptNonceFromHeader } from "next/dist/server/app-render/get-script-nonce-from-header.js";
import { NextResponse } from "next/server.js";
import { describe, expect, it } from "vitest";
import {
  buildContentSecurityPolicy,
  buildReportingEndpoints,
  createCspNonce,
  createCspProxy,
  CSP_NONCE_HEADER,
  getCspNonce,
} from "@softure-ai/security/csp";

const NONCE = "AAECAwQFBgcICQoLDA0ODw==";

function directivesOf(policy: string): Map<string, string> {
  return new Map(
    policy.split("; ").map((entry) => {
      const [name = "", ...sources] = entry.split(" ");
      return [name, sources.join(" ")];
    }),
  );
}

function page(path = "/account", headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost:3000${path}`, { headers: { cookie: "sid=1", accept: "text/html", ...headers } });
}

describe("createCspNonce", () => {
  it("draws 16 random bytes as base64, different each time", () => {
    const first = createCspNonce();
    expect(first).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(atob(first)).toHaveLength(16);
    expect(createCspNonce()).not.toBe(first);
  });
});

describe("buildContentSecurityPolicy", () => {
  it("builds the safe defaults with the nonce and strict-dynamic in script-src", () => {
    expect(buildContentSecurityPolicy({ nonce: NONCE })).toBe(
      `default-src 'self'; script-src 'self' 'nonce-${NONCE}' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; ` +
        "img-src 'self' blob: data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; " +
        "frame-ancestors 'none'",
    );
  });

  it("keeps the nonce out of style-src and sets no form-action", () => {
    const directives = directivesOf(buildContentSecurityPolicy({ nonce: NONCE }));
    expect(directives.get("style-src")).toBe("'self' 'unsafe-inline'");
    expect(directives.has("form-action")).toBe(false);
  });

  it("adds 'unsafe-eval' to script-src only in development", () => {
    expect(directivesOf(buildContentSecurityPolicy({ nonce: NONCE, development: true })).get("script-src")).toBe(
      `'self' 'nonce-${NONCE}' 'strict-dynamic' 'unsafe-eval'`,
    );
    expect(buildContentSecurityPolicy({ nonce: NONCE, development: false })).not.toContain("unsafe-eval");
  });

  it("leaves 'strict-dynamic' out when strictDynamic is false, so script-src host sources apply", () => {
    const directives = directivesOf(
      buildContentSecurityPolicy({
        nonce: NONCE,
        strictDynamic: false,
        directives: { "script-src": ["https://static.cloudflareinsights.com"] },
      }),
    );
    expect(directives.get("script-src")).toBe(`'self' 'nonce-${NONCE}' https://static.cloudflareinsights.com`);
    expect(directivesOf(buildContentSecurityPolicy({ nonce: NONCE, strictDynamic: false, development: true })).get("script-src")).toBe(
      `'self' 'nonce-${NONCE}' 'unsafe-eval'`,
    );
    expect(directivesOf(buildContentSecurityPolicy({ nonce: NONCE, strictDynamic: true })).get("script-src")).toBe(
      `'self' 'nonce-${NONCE}' 'strict-dynamic'`,
    );
  });

  it("keeps the nonce when a proxy built with strictDynamic false answers", () => {
    const csp = createCspProxy({ mode: "enforce", strictDynamic: false });
    const policy = csp.apply(page("/account"), NextResponse.next()).headers.get("content-security-policy") ?? "";
    const scriptSrc = directivesOf(policy).get("script-src") ?? "";
    expect(scriptSrc).toMatch(/^'self' 'nonce-[A-Za-z0-9+/]{22}==' *$/);
  });

  it("adds sources, replaces a directive's defaults, drops one and adds a new one", () => {
    const directives = directivesOf(
      buildContentSecurityPolicy({
        nonce: NONCE,
        directives: {
          "connect-src": ["https://api.example.com", "'self'"],
          "img-src": ["https://images.example.com"],
          "font-src": null,
          "worker-src": ["'self'", "blob:"],
          "upgrade-insecure-requests": [],
        },
        replace: ["img-src"],
      }),
    );
    expect(directives.get("connect-src")).toBe("'self' https://api.example.com");
    expect(directives.get("img-src")).toBe("https://images.example.com");
    expect(directives.has("font-src")).toBe(false);
    expect(directives.get("worker-src")).toBe("'self' blob:");
    expect(directives.get("upgrade-insecure-requests")).toBe("");
  });

  it("names the report endpoint for report-uri and report-to", () => {
    const directives = directivesOf(buildContentSecurityPolicy({ nonce: NONCE, reportUri: "/api/csp-report" }));
    expect(directives.get("report-uri")).toBe("/api/csp-report");
    expect(directives.get("report-to")).toBe("csp-endpoint");
    expect(buildReportingEndpoints("/api/csp-report")).toBe('csp-endpoint="/api/csp-report"');
  });

  it("throws on a nonce, directive or source that could break the header", () => {
    expect(() => buildContentSecurityPolicy({ nonce: "short" })).toThrow(RangeError);
    expect(() => buildContentSecurityPolicy({ nonce: `${NONCE}; script-src *` })).toThrow(RangeError);
    expect(() => buildContentSecurityPolicy({ nonce: NONCE, directives: { "script-src; x": ["'self'"] } })).toThrow(RangeError);
    expect(() => buildContentSecurityPolicy({ nonce: NONCE, directives: { "img-src": ["a.com; script-src *"] } })).toThrow(RangeError);
    expect(() => buildContentSecurityPolicy({ nonce: NONCE, directives: { "img-src": ["a.com b.com"] } })).toThrow(RangeError);
    expect(() => buildContentSecurityPolicy({ nonce: NONCE, directives: { "img-src": [""] } })).toThrow(RangeError);
    expect(() => buildContentSecurityPolicy({ nonce: NONCE, reportUri: "/r, x" })).toThrow(RangeError);
    expect(() => buildReportingEndpoints('/r"')).toThrow(RangeError);
  });

  it("gives Next the nonce from script-src, as its renderer reads it", () => {
    expect(getScriptNonceFromHeader(buildContentSecurityPolicy({ nonce: NONCE }))).toBe(NONCE);
    expect(getScriptNonceFromHeader(buildContentSecurityPolicy({ nonce: NONCE, development: true }))).toBe(NONCE);
  });
});

describe("getCspNonce", () => {
  it("reads the forwarded nonce and refuses anything else", () => {
    expect(getCspNonce(new Headers({ [CSP_NONCE_HEADER]: NONCE }))).toBe(NONCE);
    expect(getCspNonce(new Headers())).toBeUndefined();
    expect(getCspNonce(new Headers({ [CSP_NONCE_HEADER]: "<script>" }))).toBeUndefined();
  });
});

describe("createCspProxy", () => {
  it("forwards the same request headers as NextResponse.next({ request: { headers } })", () => {
    const csp = createCspProxy({ mode: "enforce" });
    const request = page();
    const response = csp.apply(request, NextResponse.next());

    const policy = response.headers.get("content-security-policy") ?? "";
    const nonce = getScriptNonceFromHeader(policy) ?? "";
    expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    const forwarded = new Headers(request.headers);
    forwarded.set("content-security-policy", policy);
    forwarded.set(CSP_NONCE_HEADER, nonce);
    const expected = NextResponse.next({ request: { headers: forwarded } });
    const listed = (headers: Headers): string[] => (headers.get("x-middleware-override-headers") ?? "").split(",").sort();
    expect(listed(response.headers)).toEqual(listed(expected.headers));
    for (const [name, value] of expected.headers) {
      if (name !== "x-middleware-override-headers") expect(response.headers.get(name), name).toBe(value);
    }
    expect(response.headers.get("x-middleware-request-content-security-policy")).toBe(policy);
    expect(response.headers.get(`x-middleware-request-${CSP_NONCE_HEADER}`)).toBe(nonce);
  });

  it("draws a new nonce per request", () => {
    const csp = createCspProxy();
    const first = csp.apply(page(), NextResponse.next()).headers.get(csp.headerName);
    const second = csp.apply(page(), NextResponse.next()).headers.get(csp.headerName);
    expect(first).not.toBe(second);
  });

  it("starts in report-only mode, under the header name Next also reads the nonce from", () => {
    const csp = createCspProxy({ reportUri: "/api/csp-report" });
    expect(csp.headerName).toBe("Content-Security-Policy-Report-Only");
    const response = csp.apply(page(), NextResponse.next());
    const policy = response.headers.get("content-security-policy-report-only") ?? "";
    expect(response.headers.has("content-security-policy")).toBe(false);
    expect(response.headers.get("x-middleware-request-content-security-policy-report-only")).toBe(policy);
    expect(response.headers.get("reporting-endpoints")).toBe('csp-endpoint="/api/csp-report"');
    expect(getScriptNonceFromHeader(policy)).toBe(response.headers.get(`x-middleware-request-${CSP_NONCE_HEADER}`));
  });

  it("extends the headers another piece already forwarded instead of replacing them", () => {
    const csp = createCspProxy({ mode: "enforce" });
    const inner = NextResponse.next({ request: { headers: new Headers({ "x-tenant": "a", cookie: "sid=1" }) } });
    inner.headers.set("set-cookie", "seen=1; Path=/");
    const response = csp.apply(page(), inner);
    expect(response.headers.get("x-middleware-override-headers")).toBe(`cookie,x-tenant,content-security-policy,${CSP_NONCE_HEADER}`);
    expect(response.headers.get("x-middleware-request-x-tenant")).toBe("a");
    expect(response.headers.get("set-cookie")).toBe("seen=1; Path=/");
  });

  it("forwards on a rewrite too", () => {
    const csp = createCspProxy({ mode: "enforce" });
    const response = csp.apply(page(), NextResponse.rewrite(new URL("http://localhost:3000/other")));
    expect(response.headers.get("x-middleware-rewrite")).toBe("http://localhost:3000/other");
    expect(response.headers.has("x-middleware-request-content-security-policy")).toBe(true);
  });

  it("answers a response the proxy produced itself with the policy, without forwarding", () => {
    const csp = createCspProxy({ mode: "enforce" });
    const response = csp.apply(page(), new Response("Gone", { status: 410 }));
    expect(response.status).toBe(410);
    expect(response.headers.has("content-security-policy")).toBe(true);
    expect(response.headers.has("x-middleware-override-headers")).toBe(false);
  });

  it("leaves redirects, prefetches, static files and api routes unchanged", () => {
    const csp = createCspProxy({ mode: "enforce" });
    const redirect = NextResponse.redirect("http://localhost:3000/login");
    expect(csp.apply(page(), redirect)).toBe(redirect);
    for (const request of [
      page("/account", { "next-router-prefetch": "1" }),
      page("/account", { purpose: "prefetch" }),
      page("/_next/static/chunks/main.js"),
      page("/_next/image?url=%2Fa.png"),
      page("/favicon.ico"),
      page("/api/health"),
      page("/api"),
    ]) {
      const next = NextResponse.next();
      expect(csp.apply(request, next), request.url).toBe(next);
    }
  });

  it("takes extra exclusions and can include api routes", () => {
    const csp = createCspProxy({ mode: "enforce", exclude: ["/embed/"], includeApi: true });
    const embed = NextResponse.next();
    expect(csp.apply(page("/embed/widget"), embed)).toBe(embed);
    expect(csp.apply(page("/api/page"), NextResponse.next()).headers.has("content-security-policy")).toBe(true);
    expect(csp.apply(page("/embedded"), NextResponse.next()).headers.has("content-security-policy")).toBe(true);
  });

  it("throws on a bad option when it is created", () => {
    expect(() => createCspProxy({ directives: { "img-src": ["a; b"] } })).toThrow(RangeError);
  });
});
