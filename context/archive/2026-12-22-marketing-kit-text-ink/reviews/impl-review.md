# Implementation review: marketing-kit-text-ink

Verdict: approve. The code follows the plan: one measurement after `resolveEdlOverlays` in both `renderFootage` and
`renderFootageDraft`, the same inks drawn by the render's HTML and CSS and by the draft's ASS. Light ink output is
byte for byte as before (the dark caption rule is written only when a chunk is dark; the compose test proves the
unchanged page). A failed crop keeps light and logs, never fails the film; split and panel segments are skipped.

- Fixed during review: the padded crop box rounded up float noise (55.0000001 to 56 px); now rounded. The local
  `getContrastRatio` clashed with the colour helper of the same name in the index; renamed `getLuminanceContrast`.
- Measured threshold changed from the plan's 3:1 on the 75th percentile to 2.2:1 on the median (change.md,
  Decisions): the 75th percentile flipped texts over a mostly dark picture with a bright corner.
- Evidence: the reported case (white place row over a white sky) drawn by the draft before and after:
  /mnt/project-files/marketing-kit-text-ink/01-place-row-draft-before-after-1080-light.webp.
