# Changelog

Newest first. Each version lists what changed for an app that uses the theme. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done").

## Unreleased

- Dependencies (#2131): `lucide-react` ^1.96.0.

## 0.6.3

- Dependencies (#1865): `lucide-react` ^1.94.0.

## 0.6.2

- Dependencies (#1774): `lucide-react` ^1.89.0.

## 0.6.1

- Dependencies (#1692): `lucide-react` ^1.87.0.

## 0.6.0

- **`CountryChip` `onClick`:** with a handler the chip is a `<button type="button">` with the stamp-ink focus ring
  and a firmer outline on hover, so keyboard and focus work; without it the chip is the same label as before.
- **`WorldMap` `onCountryClick(id, event)`:** called with the numeric id of the clicked country (the key `countries`
  uses); a click on the sea, a pin or an overlay calls nothing. Countries show a pointer while it is set. An app
  drops its delegated listener that read `data-id`; the `data-*` attributes are documented as styling hooks only.
- **Zoom and pan on the map:** `WorldMap` takes `isZoomable` (wheel and pinch zoom about the pointer, drag to pan,
  `+` / `-` / `0` / arrows on the focused map, clamped to the map, a drag swallows its click), a controlled `view` /
  `onViewChange`, `minZoom` / `maxZoom` / `zoomStep` and a `controls` slot in the map's bottom right corner. Borders
  stay hairline and pins keep their size when zoomed; steps animate unless reduced motion is asked for. The new
  `useMapView()` hook holds the view and hands out the props of `WorldMap` and `MapControls`, which now has behaviour
  behind it; `clampMapView`, `zoomMapViewAt`, `panMapView`, `isStartMapView`, `toMapTransform` and `START_MAP_VIEW`
  compute views. A zoomable map always fits its box (no 720 px phone minimum). Maps that are not zoomable are
  unchanged. An app can drop its own zoom layer and its overrides of the map's internal markup.

## 0.5.0

- **Planned countries are dotted:** `WorldMap` fills a planned country with a grid of passport-blue dots on land
  (an SVG pattern), with the same white border as every other country, instead of a dashed blue outline, which made
  a map with many neighbours hard to read. The `MapLegend` planned swatch shows the same dots. `CountryChip` and
  `PostcardStamp` of a plan stay dashed.
- **`CountryCounter` on a phone:** the unit flag and the total line sit flush with the number's bottom below `md`
  (no bottom padding); from `md` up they keep the lift to the number's baseline.

## 0.4.0

- **White map with stronger land:** the map's sea (`map-ocean`) and the borders between countries (`map-edge`) are
  white on the light scheme, land (`map-land`, `land-paper`) is `#B4BEB6`, so the land stands apart from the sea and
  the painted countries from the land. Pages stay on passport paper.
- **Open Sans replaces Raleway** as the text face (`--font-sans`): an app loads Open Sans 400 to 700 instead of
  Raleway. Headings stay Calistoga, coordinates DM Mono.
- **`CountryChip` `flag`:** an optional flag image (any node, such as an `<img>` of an SVG flag) shown in a 24 × 16
  frame instead of the ISO code. Without it the chip is unchanged.
- **`WorldMap` `countryLabels`:** with a map of numeric country ids to names, a mouse pointer over a country darkens
  it and shows its name in a tag above the pointer. Touch and pen show nothing; without the prop nothing changes.

## 0.3.4

- **Dependencies:** `lucide-react` ^1.70.0 (was ^1.66.0). No visual change.

## 0.3.3

- **Stronger contrast on the light scheme, brand colours unchanged:** muted text is darker (`#4A4446`, 7:1 and more
  on paper and on the map's sea instead of about 6:1), land on the map is darker (`#C3CCC4`) so continents stand
  apart from the sea and the white borders between countries show, outlines of controls (`line-strong` `#6F7871`)
  and hairlines (`border` `#D3DBD4`) are firmer. Stamp, passport blue, marigold and passport paper stay as they were.

## 0.3.2

- **Planned pins are solid passport-blue dots:** the planned dot drops the ink stroke, which next to the blue read as
  one dark ring on a phone; it keeps the white centre and the visited dot's size.
- **`MapPinCluster` `status`:** a cluster of planned places only is passport blue instead of stamp ink.
- **`WorldMap` `fit="cover"`:** a fitted map can fill its box's height too (twice the height wide, scrolling
  sideways), for a phone where the map is the whole screen. `contain` stays the default.

## 0.3.1

- **`ChipRail`:** one row of chips that scrolls sideways without a scrollbar, with a round arrow at each end while
  there is more in that direction, so a long row ends on a clear edge instead of a chip cut in half.
- **Planned countries keep their whole outline:** the map draws them after every other country, so a neighbour no
  longer covers half of the dashed border (China under Mongolia, Russia and India).
- **Planned pins are as easy to see as visited ones:** a passport-blue dot with the same 2 px ink stroke and white
  centre, instead of the dashed outline on the page background.
- **A pin's flag stays above the other pins:** a hovered, focused, selected or always-tagged pin rises over its
  neighbours, so the place's name is never under another dot.

## 0.3.0

- **`WorldMap` `isFitted`:** the map fills a box of a given height instead of setting its own, centred and as large as
  the whole 2:1 map fits (never below the 720 px phone minimum, past which it scrolls), for a map that is the whole
  screen.
- **`MapLegendTooltip`:** the legend folded into one small button over the map; hover or focus shows the key and an
  optional note (the map's source) as a tooltip above it.

## 0.2.0

- **`MapControls`:** the map's zoom controls (plus, minus, an optional reset to the first view) as one flat bar
  on the raised surface, vertical or horizontal, every name from props; the limits disable their buttons.

## 0.1.1

- **French Guiana is its own shape (#1153):** `WORLD_COUNTRY_SHAPES` no longer draws it as part of France (`250`);
  it is `254`, so a visited France leaves it unpainted. The first release through the npm trusted publisher.

## 0.1.0

- First version (#1135): the Flat Atlas design system as a theme package on `@softure-ai/theme-kit`. Tokens (passport
  paper light scheme first, passport cover dark scheme, stamp ink, passport blue and marigold, the map roles),
  `page.css`, and the components `Button`, `IconButton`, `SiteHeader`, `Wordmark`, `CountryCounter`, `CountryChip`,
  `MapPin`, `MapPopover`, `MapLegend`, `Card`, `Postcard`, `PostcardStamp`, `Photo`, the travel icons
  (`ATLAS_ICONS`), and `WorldMap` with Natural Earth 1:110m countries projected at build time
  (`@softure-ai/theme-flat-atlas/world-map`).
