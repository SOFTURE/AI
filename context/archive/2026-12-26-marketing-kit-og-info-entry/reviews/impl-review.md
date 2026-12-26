# Implementation review: marketing-kit-og-info-entry

Verdict: approve.

- Nothing breaks for `/og`: the moved names are re-exported from `photo-cover.ts`, the equality test checks every
  `/og/info` name against `/og` by identity, and the removed lines of `photo-cover.ts` are exactly the moved blocks
  (one signature changed from `Pick<PhotoCover, "textBox">` to the same shape spelled out).
- The guard is a run-time probe in a fresh process plus a static walk; the probe checks itself on `/og`.
- The light graph is 9 kit modules (`photo`, `font-file`, `font-tables`, `character-map`, `fonts`, `glyphs`,
  `cover-geometry`, `result`, `config/issues`) and Node built-ins; no zod, no third-party package.
- Types of the drawing (`PhotoCover`, `PhotoCoverInput`, `CoverPeople`) are `export type`, erased in `dist/og/info.js`.
