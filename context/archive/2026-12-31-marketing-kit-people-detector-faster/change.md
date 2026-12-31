---
change_id: marketing-kit-people-detector-faster
title: "marketing-kit: the people detector's convolutions in fewer passes, the same values"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-people-detector-faster-1798707255
created: 2026-12-31
updated: 2026-12-31
archived_at: 2026-12-31
---

## Intent
`findPhotoPeople` (`@softure-ai/marketing-kit/og`) takes about a third less processor time on a photo, with exactly
the values it gives today: the same boxes, the same scores, the same covers.

## Context
An adopting app draws a photo cover in a short-lived process on a shared server with two slow cores. Its first cover
of a photo took 7 to 10 s there; measured locally, the detector's network is the largest single part of that (1.3 to
1.8 s of about 3.5 s on a 12-megapixel photo), and a processor profile puts it in `runConv`.

## Constraints
- The outputs stay bit for bit the same (float32), so no cover, golden value or stored box changes. This rules out
  SIMD or fused multiply-add sums, which round differently.
- No new dependency, no native code, the same exported API.
- Tests assert values, never durations.
- Released as a marketing-kit patch.

## Notes
- frame skipped: a measured cost with one place it comes from.
- No issue: the owner's order for this adopting app is to fix package gaps directly.

## Done
- `tools/marketing-kit/src/og/people.ts`: the detector's convolutions walk their maps in fewer passes; every output
  value is the same bit for bit. The whole network takes about a third less time on one core.
- `tools/marketing-kit/tests/og/people-conv.test.ts`: 45 convolution shapes against the tap-by-tap walk and the
  network's outputs against hashes recorded from 0.84.2.
- marketing-kit 0.84.4 (patch), released after the merge.
