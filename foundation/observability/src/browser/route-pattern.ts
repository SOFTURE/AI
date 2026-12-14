/**
 * Maps a path to the app's route pattern, the only label a timing carries: `/reels/1f3c` is reported as
 * `/reels/[reelId]`, so no id reaches a metric. `[name]` matches one segment, `[...name]` one or more; a pattern with
 * fewer dynamic segments wins (`/clips/history` before `/clips/[clipId]`); a trailing slash is ignored.
 */
export function matchRoutePattern(pathname: string, patterns: readonly string[]): string | null {
  const segments = toSegments(pathname);
  let best: { pattern: string; dynamic: number } | null = null;
  for (const pattern of patterns) {
    const dynamic = countDynamicSegments(pattern);
    if (best !== null && dynamic >= best.dynamic) continue;
    if (isMatch(segments, toSegments(pattern))) best = { pattern, dynamic };
  }
  return best?.pattern ?? null;
}

function toSegments(path: string): string[] {
  return path.split("/").filter((segment) => segment !== "");
}

function countDynamicSegments(pattern: string): number {
  return toSegments(pattern).filter(isDynamicSegment).length;
}

function isDynamicSegment(segment: string): boolean {
  return segment.startsWith("[") && segment.endsWith("]");
}

function isMatch(path: readonly string[], pattern: readonly string[]): boolean {
  for (const [index, segment] of pattern.entries()) {
    if (segment.startsWith("[...") && segment.endsWith("]")) return index === pattern.length - 1 && path.length > index;
    const part = path[index];
    if (part === undefined) return false;
    if (!isDynamicSegment(segment) && segment !== part) return false;
  }
  return path.length === pattern.length;
}
