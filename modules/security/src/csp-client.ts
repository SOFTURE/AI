"use client";

import { config } from "zod";

/**
 * Zod 4 probes `Function("")` on its first object parse to decide whether it can compile parsers. Under a
 * `script-src` without `'unsafe-eval'` the browser reports that probe as a blocked `eval`, although zod catches the
 * throw and falls back to its interpreter. `jitless` skips the probe. Zod keeps this setting on `globalThis`, so it
 * covers every zod copy in the page. On the server nothing changes: no policy applies there and the JIT stays on.
 */
if (typeof window !== "undefined") {
  config({ jitless: true });
}

/**
 * Renders nothing. Render it once in the root layout so this module loads on every page before a form parses
 * input; that keeps zod's JIT probe from reporting a blocked `eval` under the nonce policy of
 * `@softure-ai/security/csp`.
 */
export function CspCompat(): null {
  return null;
}
