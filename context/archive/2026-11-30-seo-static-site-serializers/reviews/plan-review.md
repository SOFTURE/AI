# Plan review: seo-static-site-serializers

Verdict: approve. The plan reuses `buildRobots`, `buildSitemap`, `buildCanonicalUrl` and the option schema, so a
static site and a Next app share one set of rules; the text formats copy Next's literally and the tests assert
literals; escaping is covered for XML, HTML attributes and the JSON-LD script; a hand-built `Robots` cannot inject
lines. No dependency, migration or entry point is added. The patch bump keeps the blog's `^0.2.0` range valid.
