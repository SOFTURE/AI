// A nonce-based Content-Security-Policy for a Next.js app (issues #1726, #1729). Next stamps its own inline
// scripts (bootstrap, flight data, `next/script`) with the nonce it finds in the request's
// `Content-Security-Policy` (or `…-Report-Only`) header, so the proxy draws one per request, forwards the policy
// on the request and answers with it on the response. Like the auth and analytics proxy pieces it uses only Web
// `Request` and `Response` and imports nothing from Next: it writes Next's request-override fields itself
// (the ones `NextResponse.next({ request: { headers } })` writes) and merges with what another piece forwarded.
// A prerendered page has no request to draw a nonce for: `buildHashContentSecurityPolicy` builds the same policy with
// the hashes of its inline scripts (`getInlineScriptHashes`, issue #1968).

export { getInlineScriptHashes, type InlineScriptHashAlgorithm } from "./csp-hashes.js";

/** A CSP directive name, e.g. `script-src`. */
export type CspDirective = string;

/** Sources per directive; `null` drops a default directive. */
export type CspDirectives = Readonly<Record<CspDirective, readonly string[] | null>>;

export interface NonceContentSecurityPolicyOptions {
  /** The request's nonce, from `createCspNonce()`. */
  readonly nonce: string;
  /** Development server: adds `'unsafe-eval'` to `script-src` (React refresh and the error overlay need it). */
  readonly development?: boolean;
  /**
   * `false` leaves `'strict-dynamic'` out of `script-src` (default `true`). Under `'strict-dynamic'` a browser ignores
   * `'self'` and host sources, so a script the edge injects into the HTML without the nonce (Cloudflare's Web
   * Analytics beacon) is blocked whatever `directives` allow. Without it, the nonce still covers Next's inline
   * scripts, `'self'` its chunks, and a host added to `script-src` is honoured.
   */
  readonly strictDynamic?: boolean;
  /** Where browsers send violation reports (`/api/csp-report`): adds `report-uri` and `report-to`. */
  readonly reportUri?: string;
  /**
   * Sources added to a directive (`{ "connect-src": ["https://api.example.com"] }`), merged with the defaults.
   * `replace` lists directives whose defaults are dropped first; `null` drops a directive.
   */
  readonly directives?: CspDirectives;
  /** Directives whose default sources are replaced by `directives` instead of extended. */
  readonly replace?: readonly CspDirective[];
}

/** Options shared by the nonce and the hash policy. */
type SharedPolicyOptions = Omit<NonceContentSecurityPolicyOptions, "nonce" | "strictDynamic">;

export interface HashContentSecurityPolicyOptions extends SharedPolicyOptions {
  /**
   * The hash sources of the page's inline scripts (`'sha256-…'`, `'sha384-…'`, `'sha512-…'`), from
   * `getInlineScriptHashes(html)` on the exact HTML the page is served with.
   */
  readonly hashes: readonly string[];
}

/** The group name `report-to` uses and `Reporting-Endpoints` defines. */
export const CSP_REPORT_GROUP = "csp-endpoint";

/** The request header that carries the nonce to server components (`getCspNonce`). */
export const CSP_NONCE_HEADER = "x-nonce";

const NONCE_PATTERN = /^[A-Za-z0-9+/_-]{16,}={0,2}$/;
const DIRECTIVE_PATTERN = /^[a-z][a-z-]*$/;
const UNSAFE_SOURCE_PATTERN = /[\s;,]/;
const NONCE_BYTES = 16;
// A CSP3 hash source: the algorithm and the digest in base64 or base64url (padding optional), length per algorithm.
const HASH_SOURCE_PATTERN = /^'(sha256|sha384|sha512)-([A-Za-z0-9+/_-]+)(={0,2})'$/;
const HASH_DIGEST_LENGTHS: Readonly<Record<string, number>> = { sha256: 43, sha384: 64, sha512: 86 };

/**
 * The defaults. `style-src` carries no nonce: a nonce switches `'unsafe-inline'` off, and components set inline
 * `style` attributes. No `form-action`: Chrome applies it to the redirect after a form, and an OAuth consent form
 * redirects to the client's own origin. `frame-ancestors 'none'` stays, because this header takes the place of the
 * consent page's own anti-framing policy on the same path.
 */
function getDefaultDirectives(scriptSources: readonly string[], development: boolean): Map<CspDirective, string[]> {
  return new Map<CspDirective, string[]>([
    ["default-src", ["'self'"]],
    ["script-src", ["'self'", ...scriptSources, ...(development ? ["'unsafe-eval'"] : [])]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'", "blob:", "data:"]],
    ["font-src", ["'self'", "data:"]],
    ["connect-src", ["'self'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
  ]);
}

/** A fresh nonce: 16 random bytes from Web Crypto, base64. One per request, never reused. */
export function createCspNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  return btoa(String.fromCharCode(...bytes));
}

/**
 * The policy as a header value. Throws on a nonce, directive name or source that could break out of its place in
 * the header (whitespace, `;`, `,`): those come from code, so a bad one is a bug.
 */
export function buildContentSecurityPolicy(options: NonceContentSecurityPolicyOptions): string {
  assertNonce(options.nonce, "buildContentSecurityPolicy");
  const scriptSources = [`'nonce-${options.nonce}'`, ...(options.strictDynamic === false ? [] : ["'strict-dynamic'"])];
  return buildPolicy(scriptSources, options);
}

/**
 * The same policy for a page that cannot carry a nonce (a prerendered page: static, ISR, the 404): `script-src` trusts
 * `'self'` and the page's inline scripts by their hashes instead of a nonce. No `'strict-dynamic'`: the chunk
 * `<script src>` tags in prerendered HTML carry neither a nonce nor a hash, so `'self'` has to cover them. Throws on a
 * hash that is not a hash source, and on a directive or source as `buildContentSecurityPolicy` does.
 */
export function buildHashContentSecurityPolicy(options: HashContentSecurityPolicyOptions): string {
  const hashes: string[] = [];
  for (const hash of options.hashes) {
    assertHashSource(hash);
    if (!hashes.includes(hash)) hashes.push(hash);
  }
  return buildPolicy(hashes, options);
}

function buildPolicy(scriptSources: readonly string[], options: SharedPolicyOptions): string {
  const directives = getDefaultDirectives(scriptSources, options.development === true);
  for (const name of options.replace ?? []) {
    assertDirectiveName(name);
    directives.set(name, []);
  }
  for (const [name, sources] of Object.entries(options.directives ?? {})) {
    assertDirectiveName(name);
    if (sources === null) {
      directives.delete(name);
      continue;
    }
    const merged = directives.get(name) ?? [];
    for (const source of sources) {
      assertSource(name, source);
      if (!merged.includes(source)) merged.push(source);
    }
    directives.set(name, merged);
  }
  if (options.reportUri !== undefined) {
    assertSource("report-uri", options.reportUri);
    directives.set("report-uri", [options.reportUri]);
    directives.set("report-to", [CSP_REPORT_GROUP]);
  }
  return [...directives].map(([name, sources]) => (sources.length === 0 ? name : `${name} ${sources.join(" ")}`)).join("; ");
}

/** The `Reporting-Endpoints` value that names `reportUri` as the `report-to` group. */
export function buildReportingEndpoints(reportUri: string): string {
  assertSource("report-uri", reportUri);
  return `${CSP_REPORT_GROUP}="${reportUri}"`;
}

/**
 * The nonce the proxy forwarded, for a server component that renders an inline script:
 * `<ThemeScript nonce={getCspNonce(await headers())} />`. `undefined` when the request carries none (a page the
 * proxy skips) or the value is not a nonce.
 */
export function getCspNonce(headers: Pick<Headers, "get">): string | undefined {
  const value = headers.get(CSP_NONCE_HEADER);
  return value !== null && NONCE_PATTERN.test(value) ? value : undefined;
}

export type CspMode = "report-only" | "enforce";

export interface CspProxyOptions extends Omit<NonceContentSecurityPolicyOptions, "nonce"> {
  /** `"report-only"` (default) reports violations without blocking; `"enforce"` blocks them. */
  readonly mode?: CspMode;
  /**
   * Path prefixes that get no policy, besides the defaults (`/_next/static/`, `/_next/image`, `/favicon.ico`,
   * `/api/`). Set `includeApi: true` to keep `/api/` in.
   */
  readonly exclude?: readonly string[];
  /** Applies the policy to `/api/…` routes too (they answer data, not documents, so they are skipped by default). */
  readonly includeApi?: boolean;
}

export interface CspProxy {
  /**
   * `response` with the policy: the response header for the browser and, when the response lets the request go on
   * (`NextResponse.next()` or a rewrite), the request headers Next reads to stamp its scripts with the nonce. A
   * redirect, a skipped path and a prefetch come back unchanged. Call it last:
   * `return csp.apply(request, guard(request) ?? NextResponse.next())`.
   */
  apply(request: Request, response: Response): Response;
  /** The response header name of the mode: `Content-Security-Policy` or `Content-Security-Policy-Report-Only`. */
  readonly headerName: string;
}

const DEFAULT_EXCLUDED_PREFIXES = ["/_next/static/", "/_next/image", "/favicon.ico"] as const;
const API_PREFIX = "/api/";
const OVERRIDE_HEADERS = "x-middleware-override-headers";
const REQUEST_HEADER_PREFIX = "x-middleware-request-";

/**
 * The proxy piece. A new nonce per request; the policy from `buildContentSecurityPolicy` with these options.
 * Start in `"report-only"`, watch the reports (`createCspReportHandler`), then switch to `"enforce"`.
 */
export function createCspProxy(options: CspProxyOptions = {}): CspProxy {
  const { mode = "report-only", exclude = [], includeApi = false, ...policyOptions } = options;
  const headerName = mode === "enforce" ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";
  const excluded = [...DEFAULT_EXCLUDED_PREFIXES, ...(includeApi ? [] : [API_PREFIX]), ...exclude];
  // Build once with a placeholder so a bad option throws when the proxy is created, not on the first request.
  buildContentSecurityPolicy({ ...policyOptions, nonce: createCspNonce() });
  const reportingEndpoints = policyOptions.reportUri === undefined ? null : buildReportingEndpoints(policyOptions.reportUri);

  return {
    headerName,
    apply(request, response) {
      if (!shouldApply(request, response, excluded)) {
        return response;
      }
      const nonce = createCspNonce();
      const policy = buildContentSecurityPolicy({ ...policyOptions, nonce });
      const headers = new Headers(response.headers);
      headers.set(headerName, policy);
      if (reportingEndpoints !== null) {
        headers.set("Reporting-Endpoints", reportingEndpoints);
      }
      if (isPassThrough(response)) {
        forwardRequestHeaders(request, headers, [
          [headerName.toLowerCase(), policy],
          [CSP_NONCE_HEADER, nonce],
        ]);
      }
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    },
  };
}

function shouldApply(request: Request, response: Response, excluded: readonly string[]): boolean {
  if (response.status >= 300 && response.status < 400 && response.headers.has("location")) {
    return false;
  }
  if (request.headers.has("next-router-prefetch") || request.headers.get("purpose") === "prefetch") {
    return false;
  }
  const { pathname } = new URL(request.url);
  return !excluded.some((prefix) => pathname === prefix.replace(/\/$/, "") || pathname.startsWith(prefix));
}

function isPassThrough(response: Response): boolean {
  return response.headers.get("x-middleware-next") === "1" || response.headers.has("x-middleware-rewrite");
}

/**
 * Next's request-override fields: `x-middleware-override-headers` lists the whole forwarded header set (a header
 * not listed is dropped), `x-middleware-request-<name>` carries each value. When another piece already forwarded
 * headers, its list is extended; otherwise the incoming request's headers are forwarded as they are, plus ours.
 */
function forwardRequestHeaders(request: Request, headers: Headers, added: readonly (readonly [string, string])[]): void {
  const existing = headers.get(OVERRIDE_HEADERS);
  const names: string[] = [];
  if (existing === null) {
    for (const [name, value] of request.headers) {
      headers.set(REQUEST_HEADER_PREFIX + name, value);
      names.push(name);
    }
  } else {
    names.push(...existing.split(",").map((name) => name.trim()).filter((name) => name !== ""));
  }
  for (const [name, value] of added) {
    headers.set(REQUEST_HEADER_PREFIX + name, value);
    if (!names.includes(name)) names.push(name);
  }
  headers.set(OVERRIDE_HEADERS, names.join(","));
}

function assertNonce(nonce: string, caller: string): void {
  if (!NONCE_PATTERN.test(nonce)) {
    throw new RangeError(`${caller}: the nonce must be at least 16 base64 characters, got ${JSON.stringify(nonce)}`);
  }
}

function assertHashSource(hash: string): void {
  const match = HASH_SOURCE_PATTERN.exec(hash);
  const algorithm = match?.[1];
  const digest = match?.[2];
  const padding = match?.[3] ?? "";
  const isHashSource =
    algorithm !== undefined &&
    digest !== undefined &&
    digest.length === HASH_DIGEST_LENGTHS[algorithm] &&
    (padding === "" || (digest + padding).length % 4 === 0);
  if (!isHashSource) {
    throw new RangeError(`buildHashContentSecurityPolicy: ${JSON.stringify(hash)} is not a hash source`);
  }
}

function assertDirectiveName(name: string): void {
  if (!DIRECTIVE_PATTERN.test(name)) {
    throw new RangeError(`buildContentSecurityPolicy: ${JSON.stringify(name)} is not a directive name`);
  }
}

function assertSource(directive: string, source: string): void {
  if (source === "" || UNSAFE_SOURCE_PATTERN.test(source) || source.includes('"')) {
    throw new RangeError(`buildContentSecurityPolicy: ${JSON.stringify(source)} is not a valid source for ${directive}`);
  }
}
