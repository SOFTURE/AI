// The security header set: exact values for the defaults, each option, and refused policy sources.
import { buildSecurityHeaderRoute, buildSecurityHeaders } from "@softure-ai/security/headers";
import { describe, expect, it } from "vitest";

const DEFAULT_POLICY =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; " +
  "font-src 'self' data:; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

describe("buildSecurityHeaders", () => {
  it("answers the full default set", () => {
    expect(buildSecurityHeaders()).toEqual([
      { key: "Content-Security-Policy", value: DEFAULT_POLICY },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
      { key: "Strict-Transport-Security", value: "max-age=63072000" },
    ]);
  });

  it("adds the app's own sources after the defaults and allows eval only in development", () => {
    const policy = buildSecurityHeaders({
      contentSecurityPolicy: { connectSrc: ["https://api.example.com"], imgSrc: ["https://cdn.example.com"], development: true },
    })[0]?.value;
    expect(policy).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval';");
    expect(policy).toContain("connect-src 'self' https://api.example.com;");
    expect(policy).toContain("img-src 'self' data: blob: https: https://cdn.example.com;");
  });

  it("lets an app frame its own pages", () => {
    const headers = buildSecurityHeaders({ framing: "sameorigin" });
    expect(headers.find((header) => header.key === "X-Frame-Options")?.value).toBe("SAMEORIGIN");
    expect(headers[0]?.value.endsWith("frame-ancestors 'self'")).toBe(true);
  });

  it("leaves out the policy and HSTS when they are switched off", () => {
    expect(buildSecurityHeaders({ contentSecurityPolicy: false, strictTransportSecurity: false }).map((header) => header.key)).toEqual([
      "X-Frame-Options",
      "X-Content-Type-Options",
      "Referrer-Policy",
      "Permissions-Policy",
    ]);
  });

  it("builds HSTS from its options", () => {
    const headers = buildSecurityHeaders({ strictTransportSecurity: { maxAgeSeconds: 300, includeSubDomains: true, preload: true } });
    expect(headers.at(-1)).toEqual({ key: "Strict-Transport-Security", value: "max-age=300; includeSubDomains; preload" });
  });

  it("takes the referrer and permissions policies an app names", () => {
    const headers = buildSecurityHeaders({ referrerPolicy: "no-referrer", permissionsPolicy: "camera=()" });
    expect(headers.find((header) => header.key === "Referrer-Policy")?.value).toBe("no-referrer");
    expect(headers.find((header) => header.key === "Permissions-Policy")?.value).toBe("camera=()");
  });

  it.each(["https://a.example; script-src *", "https://a.example,x", "two words", "", "line\nbreak"])("refuses the source %j", (source) => {
    expect(() => buildSecurityHeaders({ contentSecurityPolicy: { scriptSrc: [source] } })).toThrow(/one token/);
  });

  it("refuses an HSTS max age that is not a whole number of seconds", () => {
    expect(() => buildSecurityHeaders({ strictTransportSecurity: { maxAgeSeconds: -1 } })).toThrow(/whole number/);
    expect(() => buildSecurityHeaders({ strictTransportSecurity: { maxAgeSeconds: 1.5 } })).toThrow(/whole number/);
  });
});

describe("buildSecurityHeaderRoute", () => {
  it("covers every path", () => {
    expect(buildSecurityHeaderRoute()).toEqual({ source: "/:path*", headers: buildSecurityHeaders() });
  });
});
