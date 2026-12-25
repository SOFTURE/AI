// One store per server render (issue #2049). Its own entry, `@softure-ai/db/request-scope`, so the rest of the
// package never loads React.
import { cache } from "react";

/**
 * React's `cache` is the scope: inside a render (a page with its layouts and metadata) every caller gets the same
 * map, and the next render gets a new one. `@softure-ai/auth` keeps the request's user the same way.
 *
 * Outside a render there is no scope, and that is relied on: a server action, a route handler, a script and a test run
 * no render, and React calls straight through there, handing out a new map on every call. So nothing read before a
 * write can be served to the render after it, and a long-lived process retains nothing.
 */
const getRenderStore: () => Map<string, unknown> = cache(() => new Map<string, unknown>());

/** This render's store, or null when no render is in progress. */
export function findRequestScope(): Map<string, unknown> | null {
  const store = getRenderStore();
  // Without a render `cache` memoizes nothing: asking twice gives two maps.
  return store === getRenderStore() ? store : null;
}
