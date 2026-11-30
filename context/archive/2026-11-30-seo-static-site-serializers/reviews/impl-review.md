# Implementation review: seo-static-site-serializers

Verdict: approve with one fix (applied). Matches the plan: four pure modules in the root entry, exported with their
types; `SEO_ROUTES` shared by the manifest and the static settings; robots and sitemap text equal to Next's
`resolveRobots` and `resolveSitemap` for the same objects (literal tests), with XML escaping of `<loc>` and a refused
line break; the head escapes text and attributes, keeps the JSON-LD valid JSON with `<` escaped, refuses an empty
title, a path off the site and a non-http(s) image URL (`javascript:` included). No new dependency, nothing
Node-only, so the Workers declaration still holds. README "Static sites" and the CHANGELOG entry describe the API.

## Fix
- `formatRobotsTxt` named a broken field name through a split of the name itself; it now reports a field name and a
  value with a line break separately, and the test asserts the exact message.
