# Research: marketing-kit-cover-text-offset

- Same code as 0.78.0's `marketing-kit-cover-text-position` (`src/og/photo-cover.ts`): placements drive the block's
  CSS position (`getBlockPlacement`), the fit check (`layOutText`) and the scrim (`buildScrim`).
- Drawing is shift-invariant on whole rows (Satori absolute `top`, resvg), so a block measured once can be moved
  exactly; `tone: "auto"` reads the box `layOutText` returns, so it reads the moved block.
- Safe zones (2026-12-22): Google Ads Help "Universal safe zones for video ads" 1080×1920 image: 288 top, 672
  bottom; TikTok Creator Academy safe zone on 720×1280: 160 top, 440 bottom (240 and 660 at 1080×1920); Meta: 14 %
  top, 35 % bottom for Reels.
