---
change_id: marketing-kit-photo-cover-memory
title: "marketing-kit: renderPhotoCover frees its drawings and draws less (issue #2099)"
status: archived
roadmap_item: null
issue: 2099
branch: claude/project-thread-3ra7qj
created: 2026-12-26
updated: 2026-12-26
archived_at: 2026-12-26
---

## Intent
`renderPhotoCover` (`@softure-ai/marketing-kit/og`) gives back the native memory of each drawing when the drawing is
done instead of at the next garbage collection, draws the cover's text in a window around the text instead of the
full frame, draws nothing twice, runs its independent drawings off the main thread, and lets an app pass a faster JPEG
encoder. Every cover keeps its bytes. Closes #2099.

## Context
- Issue #2099 (`enhancement`, `pkg: marketing-kit`), measured in an adopting app: about 130 MB of native memory kept
  per cover, 1.1 to 1.2 s per redraw, 340 to 940 MB peak per cover by photo size.
- `@resvg/resvg-js@2.6.2` has no `free()`; its `renderAsync` builds and drops the parsed tree inside the native task.

## Constraints
- Covers keep their bytes (same JPEG for the same input with the default encoder).
- No new runtime dependency; a patch release (0.83.2), since `@softure-ai/deploy` accepts marketing-kit up to `^0.83.0`.

## Notes
- `frame` skipped: the problem and its measurements are in the issue and reproduced in research.

## Roadmap handoff
- **Status:** done
- **Done:** marketing-kit 0.83.2: `renderPhotoCover` frees each drawing's native memory, draws the text in a window
  and each layout once, and takes `encodeJpeg` (issue #2099).
