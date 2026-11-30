// Settings for a site without softure.config.ts (a static build, a prerender script): the same
// option schema and routes the module uses, so robots, the sitemap and canonical URLs follow the
// same rules as in a Next app.
import { z } from "zod";
import { seoOptionsSchema, type SeoOptionsInput } from "./options.js";
import { resolveSeoSettings, SEO_ROUTES, type SeoSettings } from "./settings.js";

/** The `seo({ ... })` options plus the site's origin, which a Next app takes from `appOrigin`. */
export type StaticSeoOptionsInput = SeoOptionsInput & {
  /** Scheme and host of the public site, e.g. `https://example.com`; the canonical host rule still applies. */
  readonly origin: string;
};

/**
 * Validates the options like `seo()` does and resolves them on `origin`, e.g.
 * `resolveStaticSeoSettings({ origin: "https://example.com", robots: { disallow: ["/account"] } })`.
 * Throws with every invalid option named.
 */
export function resolveStaticSeoSettings(input: StaticSeoOptionsInput): SeoSettings {
  const parsed = seoOptionsSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(`@softure-ai/seo: invalid static site options\n${z.prettifyError(parsed.error)}`);
  }
  return resolveSeoSettings(parsed.data, { appOrigin: input.origin, routes: SEO_ROUTES });
}
