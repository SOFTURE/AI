// Security headers for every response of a web app: no framing by other sites, no MIME sniffing, a referrer policy,
// HSTS and a Content Security Policy. Pure: an app passes the result to `next.config`'s `headers()` (or to its own
// proxy), so the same set holds on a VPS and on Cloudflare Workers. No network, no Node built-ins.

/** One response header, in the shape `next.config`'s `headers()` takes. */
export interface SecurityHeader {
  readonly key: string;
  readonly value: string;
}

/** A `headers()` entry of `next.config`: the header set for every path that matches `source`. */
export interface SecurityHeaderRoute {
  readonly source: string;
  readonly headers: SecurityHeader[];
}

export interface ContentSecurityPolicyOptions {
  /**
   * Origins allowed in addition to `'self'` per directive, e.g. `{ connectSrc: ["https://api.example.com"] }`.
   * Values are emitted as given; pass only fixed origins of the app's own choice, never request data.
   */
  readonly scriptSrc?: readonly string[];
  readonly styleSrc?: readonly string[];
  readonly imgSrc?: readonly string[];
  readonly fontSrc?: readonly string[];
  readonly connectSrc?: readonly string[];
  readonly frameSrc?: readonly string[];
  /**
   * `true` adds `'unsafe-eval'` to `script-src`, which a framework's development server needs (React's call stacks in
   * `next dev`). Never `true` in production: pass `process.env.NODE_ENV === "development"`.
   */
  readonly development?: boolean;
}

export interface StrictTransportSecurityOptions {
  /** Default two years (63072000 s). */
  readonly maxAgeSeconds?: number;
  /** Default `false`: a self-hosted instance may share its domain with subdomains not on HTTPS. */
  readonly includeSubDomains?: boolean;
  /** Default `false`; only for a domain submitted to the browsers' preload list. */
  readonly preload?: boolean;
}

export interface SecurityHeadersOptions {
  /**
   * The policy (default: on). `false` sends none, for an app that sets its own policy with per-request nonces.
   * The default allows the app's own scripts and inline scripts and styles (a framework's hydration data and a theme
   * script), images from `'self'`, `data:`, `blob:` and any `https:` origin, and connections to `'self'` only.
   */
  readonly contentSecurityPolicy?: ContentSecurityPolicyOptions | false;
  /** Default on. Browsers ignore it over plain HTTP, so it is harmless on a local instance. */
  readonly strictTransportSecurity?: StrictTransportSecurityOptions | false;
  /** `"deny"` (default) or `"sameorigin"` for an app that frames its own pages. */
  readonly framing?: "deny" | "sameorigin";
  /** Default `strict-origin-when-cross-origin`: other sites see the origin, never a path or a query. */
  readonly referrerPolicy?: string;
  /** Default turns off camera, microphone, geolocation and the payment API. */
  readonly permissionsPolicy?: string;
}

export const DEFAULT_REFERRER_POLICY = "strict-origin-when-cross-origin";
export const DEFAULT_PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(), payment=()";
const DEFAULT_HSTS_MAX_AGE_SECONDS = 63_072_000;

/** Characters that would end a directive or a header value; a source containing one is refused. */
const UNSAFE_SOURCE = /[;,\r\n]/;

/**
 * The header set: `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`,
 * `Permissions-Policy` and `Strict-Transport-Security`. Throws on a policy source that holds `;`, `,` or a line break
 * (a configuration bug, never request data).
 */
export function buildSecurityHeaders(options: SecurityHeadersOptions = {}): SecurityHeader[] {
  const framing = options.framing ?? "deny";
  const headers: SecurityHeader[] = [];
  if (options.contentSecurityPolicy !== false) {
    headers.push({ key: "Content-Security-Policy", value: buildContentSecurityPolicy(options.contentSecurityPolicy ?? {}, framing) });
  }
  headers.push(
    { key: "X-Frame-Options", value: framing === "deny" ? "DENY" : "SAMEORIGIN" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: options.referrerPolicy ?? DEFAULT_REFERRER_POLICY },
    { key: "Permissions-Policy", value: options.permissionsPolicy ?? DEFAULT_PERMISSIONS_POLICY },
  );
  if (options.strictTransportSecurity !== false) {
    headers.push({ key: "Strict-Transport-Security", value: buildStrictTransportSecurity(options.strictTransportSecurity ?? {}) });
  }
  return headers;
}

/**
 * The header set for every path, as one `next.config` `headers()` entry:
 * `headers: () => Promise.resolve([buildSecurityHeaderRoute(), ...otherEntries])`. Put it first: Next applies every
 * matching entry in order, so a later entry for a narrower path (a page's own policy) wins for that path.
 */
export function buildSecurityHeaderRoute(options: SecurityHeadersOptions = {}): SecurityHeaderRoute {
  return { source: "/:path*", headers: buildSecurityHeaders(options) };
}

/**
 * No `form-action`: a form that posts to the app and is then redirected to another origin (an OAuth consent sending the
 * browser to the client's callback, a "connect" button handing over to a provider) is checked against it in Chrome, so
 * a `'self'`-only list would break those flows.
 */
function buildContentSecurityPolicy(options: ContentSecurityPolicyOptions, framing: "deny" | "sameorigin"): string {
  const directive = (name: string, base: readonly string[], extra: readonly string[] = []): string =>
    [name, ...base, ...extra.map(checkSource)].join(" ");
  return [
    directive("default-src", ["'self'"]),
    directive("script-src", ["'self'", "'unsafe-inline'", ...(options.development === true ? ["'unsafe-eval'"] : [])], options.scriptSrc),
    directive("style-src", ["'self'", "'unsafe-inline'"], options.styleSrc),
    directive("img-src", ["'self'", "data:", "blob:", "https:"], options.imgSrc),
    directive("font-src", ["'self'", "data:"], options.fontSrc),
    directive("connect-src", ["'self'"], options.connectSrc),
    directive("frame-src", ["'self'"], options.frameSrc),
    "object-src 'none'",
    "base-uri 'self'",
    `frame-ancestors ${framing === "deny" ? "'none'" : "'self'"}`,
  ].join("; ");
}

function buildStrictTransportSecurity(options: StrictTransportSecurityOptions): string {
  const maxAge = options.maxAgeSeconds ?? DEFAULT_HSTS_MAX_AGE_SECONDS;
  if (!Number.isInteger(maxAge) || maxAge < 0) {
    throw new Error(`buildSecurityHeaders: strictTransportSecurity.maxAgeSeconds must be a whole number of seconds (${String(maxAge)})`);
  }
  return [`max-age=${String(maxAge)}`, ...(options.includeSubDomains === true ? ["includeSubDomains"] : []), ...(options.preload === true ? ["preload"] : [])].join("; ");
}

function checkSource(source: string): string {
  if (source.trim() === "" || UNSAFE_SOURCE.test(source) || /\s/.test(source)) {
    throw new Error(`buildSecurityHeaders: a policy source must be one token without ';', ',' or whitespace (${JSON.stringify(source)})`);
  }
  return source;
}
