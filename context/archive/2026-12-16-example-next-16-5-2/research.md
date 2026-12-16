# Research: example-next-16-5-2

## Findings

- Failing job: https://github.com/SOFTURE/AI/actions/runs/49810105416/job/153464735483 —
  `peer next@">=15.5.31 <16 || >=16.5.2" from @opennextjs/cloudflare@1.21.1`, found `next@16.4.5`.
- `tools/deploy/scripts/init-image.mjs` leaves the example's `package-lock.json` out of the staged app and writes a
  fresh one, so the job always takes the newest `@opennextjs/cloudflare` within `^1.20.17`.
- `@opennextjs/cloudflare` 1.21.0 asks `next` `>=16.4.5`; 1.21.1 raised the floor to `>=16.5.2`.
- `next` 16.5.2 is the newest 16.x; its peers (react `^19`) match the example. The root workspace asks `^16.5.1`.

## Options

1. Bump the example's `next` to 16.5.2 and `@opennextjs/cloudflare` to `^1.21.1` (chosen).
2. Pin `@opennextjs/cloudflare` `~1.21.0`: keeps an older Next than the adapter supports and fails again on the
   next adapter release that raises the floor in a minor.
