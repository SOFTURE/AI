// The `User-Agent` every outbound call of this module sends. GitHub refuses a request without one (403), and so do
// other APIs; Node's `fetch` adds its own, but a runtime such as Cloudflare Workers sends none.

/** The `User-Agent` the module sends unless its options name another. */
export const DEFAULT_USER_AGENT = "softure-ai-connections";

/** The value to send: the option when it names one, else the default. */
export function resolveUserAgent(userAgent: string | undefined): string {
  const trimmed = userAgent?.trim() ?? "";
  return trimmed === "" ? DEFAULT_USER_AGENT : trimmed;
}
