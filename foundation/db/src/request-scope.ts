// One store per server render (issue #2049). Its own entry, `@softure-ai/db/request-scope`, so the rest of the
// package never loads React.
import * as React from "react";

/** React's `cache`, as far as the scope uses it. */
export type RenderCache = (create: () => Map<string, unknown>) => () => Map<string, unknown>;

/** Answers this render's store, or null when no render is in progress. */
export type RequestScopeFinder = () => Map<string, unknown> | null;

/**
 * A finder built on the `cache` the caller hands in. React's `cache` is the scope: inside a render (a page with its
 * layouts and metadata) every caller gets the same map, and the next render gets a new one.
 *
 * Outside a render there is no scope, and that is relied on: a server action, a route handler, a script and a test run
 * no render, and React calls straight through there, handing out a new map on every call. So nothing read before a
 * write can be served to the render after it, and a long-lived process retains nothing.
 *
 * An app whose build loads `@softure-ai/db` as a server external package (`withDatabaseBuild` with `host: "vps"`)
 * calls this from its own server code with the `cache` it imports there (issue #2083): Node loads an external package
 * outside the React Server Components layer, where `react` is the client build and its `cache` keeps nothing.
 */
export function createRequestScope(cache: RenderCache): RequestScopeFinder {
  const getRenderStore = cache(() => new Map<string, unknown>());
  return () => {
    const store = getRenderStore();
    // Without a render `cache` memoizes nothing: asking twice gives two maps.
    return store === getRenderStore() ? store : null;
  };
}

// Only React's client build carries this key; the server build (the `react-server` condition) does not.
const CLIENT_BUILD_KEY = "__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE";

const findWithPackageCache = createRequestScope(React.cache);
let hasWarnedClientBuild = false;

function warnOnClientBuildInNext(): void {
  if (hasWarnedClientBuild || !globalThis.process?.env.NEXT_RUNTIME || !(CLIENT_BUILD_KEY in React)) return;
  hasWarnedClientBuild = true;
  console.warn(
    "@softure-ai/db/request-scope: findRequestScope() runs on React's client build in a Next.js server, so it is " +
      "always null (the package is a server external package, as on the vps build). Make the finder in app code: " +
      'createRequestScope(cache) with `cache` from "react" (db README, "One store per server render").',
  );
}

/**
 * This render's store, or null when no render is in progress. Built on the `cache` this package imports, so it works
 * where the package is bundled; on a build that keeps the package external use {@link createRequestScope}.
 */
export function findRequestScope(): Map<string, unknown> | null {
  warnOnClientBuildInNext();
  return findWithPackageCache();
}
