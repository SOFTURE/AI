// Test helpers for apps that use the nonce-based Content-Security-Policy of `@softure-ai/security/csp`.

/** An inline `<script>` without the request's nonce: the opening tag as rendered, and its position in the HTML. */
export interface ScriptWithoutNonce {
  readonly tag: string;
  readonly index: number;
}

const SCRIPT_TAG_PATTERN = /<script\b[^>]*>/gi;
const NONCE_ATTRIBUTE_PATTERN = /\snonce\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const SRC_ATTRIBUTE_PATTERN = /\ssrc\s*=/i;
const DATA_TYPE_PATTERN = /\stype\s*=\s*["']?(application\/(?:ld\+)?json|text\/plain)["'\s>]/i;

/**
 * The inline scripts of a rendered page that do not carry `nonce`, so an enforced policy would block them:
 * `expect(findScriptsWithoutNonce(html, nonce)).toEqual([])`. Scripts with `src` are left out (`'strict-dynamic'`
 * lets a nonced script load them, and Next stamps its own), and so are data blocks (`application/json`,
 * `application/ld+json`), which a browser never runs. Read the nonce from the response's policy header.
 */
export function findScriptsWithoutNonce(html: string, nonce: string): ScriptWithoutNonce[] {
  const found: ScriptWithoutNonce[] = [];
  for (const match of html.matchAll(SCRIPT_TAG_PATTERN)) {
    const tag = match[0];
    if (SRC_ATTRIBUTE_PATTERN.test(tag) || DATA_TYPE_PATTERN.test(tag)) continue;
    const attribute = NONCE_ATTRIBUTE_PATTERN.exec(tag);
    const value = attribute === null ? null : (attribute[1] ?? attribute[2] ?? attribute[3] ?? null);
    if (value !== nonce) found.push({ tag, index: match.index });
  }
  return found;
}

/** The nonce of a policy header value (`script-src`, else `default-src`), as Next reads it; null without one. */
export function readCspNonce(policy: string): string | null {
  const directives = policy.split(";").map((directive) => directive.trim());
  const directive = directives.find((entry) => entry.startsWith("script-src ")) ?? directives.find((entry) => entry.startsWith("default-src "));
  const source = directive?.split(/\s+/).find((entry) => /^'nonce-[A-Za-z0-9+/_-]+={0,2}'$/.test(entry));
  return source === undefined ? null : source.slice("'nonce-".length, -1);
}
