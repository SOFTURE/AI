// robots.txt: the group for the crawler's product token (else `*`), its Allow and Disallow rules with `*` and `$`,
// the longest match wins and Allow wins a tie (RFC 9309). A site without a readable robots.txt allows everything;
// a robots.txt the server refuses with 401 or 403 is read as "disallow all", as the RFC says.

export interface RobotsRules {
  readonly rules: readonly RobotsRule[];
}

interface RobotsRule {
  readonly isAllow: boolean;
  readonly pattern: string;
}

export const ALLOW_ALL: RobotsRules = { rules: [] };
export const DISALLOW_ALL: RobotsRules = { rules: [{ isAllow: false, pattern: "/" }] };

/** The product token of a user agent: its first word before `/`, lowercased (`Mozilla/5.0 (compatible; bot)` → `mozilla`). */
export function getProductToken(userAgent: string): string {
  const compatible = /compatible;\s*([a-z0-9_-]+)/i.exec(userAgent);
  const token = compatible?.[1] ?? userAgent.split(/[\s/]/)[0] ?? "";
  return token.toLowerCase();
}

/** The rules of `robotsTxt` that apply to `productToken`. */
export function parseRobots(robotsTxt: string, productToken: string): RobotsRules {
  const groups: { agents: string[]; rules: RobotsRule[] }[] = [];
  let current: { agents: string[]; rules: RobotsRule[] } | null = null;
  let isReadingAgents = false;
  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const comment = rawLine.indexOf("#");
    const line = (comment === -1 ? rawLine : rawLine.slice(0, comment)).trim();
    const separator = line.indexOf(":");
    if (separator <= 0) continue;
    const field = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (field === "user-agent") {
      if (current === null || !isReadingAgents) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      isReadingAgents = true;
    } else if ((field === "allow" || field === "disallow") && current !== null) {
      isReadingAgents = false;
      if (value.length > 0) current.rules.push({ isAllow: field === "allow", pattern: value });
    } else {
      isReadingAgents = false;
    }
  }
  const named = groups.filter((group) => group.agents.some((agent) => agent !== "*" && productToken.startsWith(agent)));
  const chosen = named.length > 0 ? named : groups.filter((group) => group.agents.includes("*"));
  return { rules: chosen.flatMap((group) => group.rules) };
}

/** Whether `path` (path and query of the URL) may be fetched under `robots`. */
export function isPathAllowed(robots: RobotsRules, path: string): boolean {
  let best: RobotsRule | null = null;
  for (const rule of robots.rules) {
    if (!matchesPattern(rule.pattern, path)) continue;
    if (best === null || rule.pattern.length > best.pattern.length || (rule.pattern.length === best.pattern.length && rule.isAllow)) best = rule;
  }
  return best === null || best.isAllow;
}

/**
 * Whether `path` starts with `pattern`, where `*` matches any run of characters and a final `$` anchors the end. A
 * wildcard match by two pointers, never a regular expression built from the site's own text.
 */
function matchesPattern(pattern: string, path: string): boolean {
  const isAnchored = pattern.endsWith("$");
  const body = isAnchored ? pattern.slice(0, -1) : pattern;
  let p = 0;
  let s = 0;
  let star = -1;
  let starMatch = 0;
  while (s < path.length) {
    if (p < body.length && body[p] !== "*" && body[p] === path[s]) {
      p += 1;
      s += 1;
    } else if (p < body.length && body[p] === "*") {
      star = p;
      starMatch = s;
      p += 1;
    } else if (p === body.length && !isAnchored) {
      return true;
    } else if (star !== -1) {
      p = star + 1;
      starMatch += 1;
      s = starMatch;
    } else {
      return false;
    }
  }
  while (p < body.length && body[p] === "*") p += 1;
  return p === body.length;
}
