---
change_id: example-domutils-4-1-2
title: "Move the example app's domutils out of the advisories' range (issues #1984 to #1989)"
status: archived
roadmap_item: null
issue: 1984
branch: claude/project-thread-j1huh6
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
The example app's lockfile (`examples/next-app/package-lock.json`) no longer resolves `domutils` 4.0.2 or older, so
the Dependabot alerts on it (GHSA-67qx-9g9r-35qr, GHSA-42h4-gpjh-8xhf, GHSA-qx47-vpjg-465w, GHSA-f3vc-4w2g-4762,
GHSA-5pwf-qwq7-cwxj, GHSA-pvqx-4ghw-x6gp; fixed in 4.1.0) close and the security-alerts workflow closes issues #1984
to #1989.

## Context
Issues #1984 to #1989 (label `security`) were opened by `.github/workflows/security-alerts.yml`. The root lockfile
already resolves `domutils` 4.1.2; only the example app's lockfile still holds 3.2.2.

## Constraints
- Only the example app's lockfile changes; no package manifest and no published package moves.
- No release: the example app is not published.

## Notes
- frame skipped: no product question; the advisories name the outcome.

## Done
- `examples/next-app/package-lock.json`: the packed workspace packages' entries re-read from their manifests; `domutils`
  resolves only to 4.1.2, outside the advisories' range, and the old `node-html-parser` / `css-select` 5 chain is gone.
- No release: the example app is not published and no package manifest changed.
