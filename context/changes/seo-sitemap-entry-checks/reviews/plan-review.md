# Plan review: seo-sitemap-entry-checks

Verdict: approve. Valid entries come out exactly as before, which the existing sitemap tests keep; only malformed
contributor fields change, from a thrown sitemap or unescaped XML to a logged, dropped field. The rules equal the
options schema's, so an app entry that passed startup passes here. No API change, no new dependency.
