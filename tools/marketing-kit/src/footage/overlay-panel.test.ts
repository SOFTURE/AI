import { describe, expect, it } from "vitest";

import { LAYOUTS } from "../compose/timeline.js";
import { readEdl, type Edl } from "./edl.js";
import { DEFAULT_TRANSITIONS, type FootageFilm } from "./film.js";
import { OVERLAY_PANEL_KINDS, type EdlOverlay } from "./overlay-schema.js";
import { getPanelBoxes, type EdlPanels } from "./panels.js";
import {
  estimateTextWidth,
  findOverlayPanelBox,
  getDrawnOverlayCard,
  getFittedFontSize,
  getOverlayPadding,
  OVERLAY_FONT_SIZES,
  resolveEdlOverlays,
  type OverlayBox,
  type ResolvedOverlay,
} from "./overlays.js";

/** Overlays on a panel (`EdlOverlay.panel`) and one line across their room (`style.fit` width). */

const film: FootageFilm = {
  id: "trip",
  title: "Trip",
  format: "9:16",
  language: "en",
  clips: [],
  isolateVoice: false,
  cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
  transitions: DEFAULT_TRANSITIONS,
  music: { source: { kind: "none" }, volume: 0.35, duckedVolume: 0.1 },
  captions: false,
  captionPreset: "reels",
  endCard: null,
};
const FRAME = LAYOUTS["9:16"].frame;
const CAPTION = { top: 1290, bottom: 420, left: 120, right: 120, fontSize: 64 };
const STYLE = { cornerRadius: "m", shadow: "none", border: "none", padding: "m" } as const;
const STACK: EdlPanels = { layout: "stack", panels: [{ clip: "walk", start: 0 }, { clip: "street", start: 0 }] };
/** One panel at first, the second revealed under it at 2 s: the stepped reveal. */
const REVEAL: EdlPanels = { layout: "single", panels: [{ clip: "walk", start: 0 }, { clip: "street", start: 0 }], steps: [{ at: 2, layout: "stack", follow: [{ motion: "move" }, { motion: "reveal", edge: "top" }] }] };

function edlWith(panels: EdlPanels | undefined, overlays: EdlOverlay[]): Edl {
  return {
    version: 2,
    film: "trip",
    segments: [
      { id: "seg_01", clip: "walk", start: 0, end: 6, transition: "cut", motion: "none", ...(panels === undefined ? {} : { panels }) },
      { id: "seg_02", clip: "talk", start: 0, end: 6, transition: "cut", motion: "none" },
    ],
    overlays,
  };
}

function resolve(panels: EdlPanels | undefined, overlays: EdlOverlay[], hasCaptions = false) {
  return resolveEdlOverlays({ film: { ...film, captions: hasCaptions }, edl: edlWith(panels, overlays), words: [], frame: FRAME, caption: CAPTION, style: STYLE });
}

function resolveOne(panels: EdlPanels | undefined, overlay: EdlOverlay, hasCaptions = false): ResolvedOverlay {
  const result = resolve(panels, [overlay], hasCaptions);
  if (!result.ok) throw new Error(result.problems.join("; "));
  return result.overlays[0] as ResolvedOverlay;
}

function isInside(inner: OverlayBox, outer: OverlayBox): boolean {
  return inner.left >= outer.left && inner.top >= outer.top && inner.left + inner.width <= outer.left + outer.width && inner.top + inner.height <= outer.top + outer.height;
}

const asBox = (box: { x: number; y: number; width: number; height: number }): OverlayBox => ({ left: box.x, top: box.y, width: box.width, height: box.height });
const [TOP, BOTTOM] = getPanelBoxes(STACK, FRAME).map(asBox) as [OverlayBox, OverlayBox];

describe("an overlay on a panel", () => {
  it("is placed inside that panel's rectangle, every kind that takes a panel", () => {
    const samples: EdlOverlay[] = [
      { kind: "keyword", at: 1, duration: 2, text: "3 days", panel: 1 },
      { kind: "lower_third", at: 1, duration: 2, text: "Old Quarter", panel: 1 },
      { kind: "list", at: 1, duration: 2, items: ["Passport", "Visa"], panel: 1, style: { size: "s" } },
      { kind: "place_card", at: 1, duration: 2, text: "Hanoi", panel: 1 },
      { kind: "counter", at: 1, duration: 2, value: 12, unit: "km", panel: 1 },
      { kind: "note", at: 1, duration: 2, text: "pack light", panel: 1 },
    ];
    expect(samples.map((sample) => sample.kind).sort()).toEqual([...OVERLAY_PANEL_KINDS].sort());
    for (const sample of samples) {
      const card = getDrawnOverlayCard(resolveOne(STACK, sample)) as OverlayBox;
      expect(isInside(card, BOTTOM), `${sample.kind} ${JSON.stringify(card)}`).toBe(true);
    }
  });

  it("puts the same card on the top panel or the bottom one, each inside its own rectangle", () => {
    const top = getDrawnOverlayCard(resolveOne(STACK, { kind: "place_card", at: 1, duration: 2, text: "Hanoi", panel: 0 })) as OverlayBox;
    const bottom = getDrawnOverlayCard(resolveOne(STACK, { kind: "place_card", at: 1, duration: 2, text: "Hanoi", panel: 1 })) as OverlayBox;
    expect(isInside(top, TOP)).toBe(true);
    expect(isInside(bottom, BOTTOM)).toBe(true);
    expect(bottom.left).toBe(top.left);
    expect(bottom.width).toBe(top.width);
  });

  it("reads its center inside the panel's rectangle", () => {
    const card = getDrawnOverlayCard(resolveOne(STACK, { kind: "keyword", at: 1, duration: 2, text: "Go", panel: 1, style: { center: { x: 540, y: 300 } } })) as OverlayBox;
    expect(Math.abs(card.left + card.width / 2 - 540)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(card.top + card.height / 2 - (BOTTOM.top + 300))).toBeLessThanOrEqual(0.5);
  });

  it("keeps the type size of the film's frame, not the panel's", () => {
    const keyword = resolveOne(STACK, { kind: "keyword", at: 1, duration: 2, text: "3 days", panel: 1 });
    expect(keyword.kind === "keyword" && keyword.fontSize).toBe(OVERLAY_FONT_SIZES.keyword.m);
  });

  it("sits on a panel once a step has revealed it, and is refused while it is hidden", () => {
    const shown = getDrawnOverlayCard(resolveOne(REVEAL, { kind: "keyword", at: 3, duration: 2, text: "Go", panel: 1 })) as OverlayBox;
    expect(isInside(shown, BOTTOM)).toBe(true);
    expect(resolve(REVEAL, [{ kind: "keyword", at: 0.5, duration: 1, text: "Go", panel: 1 }])).toEqual({ ok: false, problems: ['overlays[0]: panel 1 of segment "seg_01" is hidden at 0.5 s; start it once a step shows the panel'] });
  });

  it("is refused when its panel moves while it shows", () => {
    expect(resolve(REVEAL, [{ kind: "keyword", at: 1, duration: 2, text: "Go", panel: 0 }])).toEqual({
      ok: false,
      problems: ['overlays[0]: panel 0 of segment "seg_01" moves or leaves at 2.033 s, while it shows; start it after the step or end it before'],
    });
  });

  it("is refused when its panel leaves while it shows", () => {
    const leaving: EdlPanels = { ...STACK, exit: { panel: 1, at: 3, kind: "cut" } };
    const result = resolve(leaving, [{ kind: "keyword", at: 2, duration: 2, text: "Go", panel: 1 }]);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.problems[0]).toMatch(/^overlays\[0\]: panel 1 of segment "seg_01" moves or leaves at 3(\.0+\d*)? s, while it shows/);
  });

  it("is refused when its panel grows into the full frame while it shows, and sits on it before the grow", () => {
    const growing: EdlPanels = { ...STACK, exit: { panel: 1, at: 3, kind: "slide", edge: "bottom", others: "grow", frames: 6 } };
    const result = resolve(growing, [{ kind: "keyword", at: 2, duration: 2, text: "Go", panel: 0 }]);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.problems[0]).toMatch(/^overlays\[0\]: panel 0 of segment "seg_01" moves or leaves at 3\.033 s, while it shows/);
    expect(resolve(growing, [{ kind: "keyword", at: 1, duration: 1.5, text: "Go", panel: 0 }]).ok).toBe(true);
  });

  it("is refused outside a panels segment, past the span's panels and past its segment's end", () => {
    expect(resolve(undefined, [{ kind: "keyword", at: 1, duration: 2, text: "Go", panel: 0 }])).toEqual({
      ok: false,
      problems: ['overlays[0]: segment "seg_01" it starts in has no panels; leave panel out, or start it in a panels segment'],
    });
    expect(resolve(STACK, [{ kind: "keyword", at: 1, duration: 2, text: "Go", panel: 2 }])).toEqual({ ok: false, problems: ['overlays[0]: segment "seg_01" has 2 panels (0 to 1), not panel 2'] });
    expect(findOverlayPanelBox({ edl: edlWith(STACK, []), segment: 0, segmentStart: 0, start: 5, end: 7, panel: 0, frame: FRAME })).toEqual({
      ok: false,
      error: 'a panel\'s overlay stays inside its segment "seg_01" (0-6 s); it ends at 7 s',
    });
  });

  it("names the panel when its card does not fit the panel", () => {
    const small: EdlPanels = { layout: "stack", panels: [{ clip: "walk", start: 0 }, { clip: "street", start: 0, box: { x: 700, y: 1300, width: 240, height: 120 } }] };
    const result = resolve(small, [{ kind: "keyword", at: 1, duration: 2, text: "3 days", panel: 1 }]);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.problems[0]).toMatch(/^overlays\[0\]: .*\(on panel 1, \d+ x \d+ px\)$/);
  });

  it("keeps clear of the captions that cross its panel", () => {
    const card = getDrawnOverlayCard(resolveOne(STACK, { kind: "keyword", at: 1, duration: 2, text: "Go", panel: 1, style: { position: "bottom" } }, true)) as OverlayBox;
    const captionTop = FRAME.height - CAPTION.bottom - Math.ceil(2 * 64 * 1.25 + 2 * 14);
    expect(card.top + card.height).toBeLessThanOrEqual(Math.max(captionTop, BOTTOM.top + BOTTOM.height));
    expect(isInside(card, BOTTOM)).toBe(true);
  });
});

describe("style.fit width", () => {
  it("sets a place card's title on one line across the panel's room", () => {
    const card = resolveOne(STACK, { kind: "place_card", at: 1, duration: 2, text: "Hanoi Old Town", panel: 0, style: { fit: "width", entrance: "none" } });
    if (card.kind !== "place_card") throw new Error("not a place card");
    expect(card.lines).toEqual(["Hanoi Old Town"]);
    expect(card.fontSize).toBeGreaterThan(OVERLAY_FONT_SIZES.place_card.m);
    expect(isInside(card.box, TOP)).toBe(true);
    expect(card.box.width).toBeGreaterThan(TOP.width * 0.75);
  });

  it("sets a keyword on one line across the frame's safe zone without a panel", () => {
    const keyword = resolveOne(undefined, { kind: "keyword", at: 1, duration: 2, text: "Old Quarter", style: { fit: "width" } });
    if (keyword.kind !== "keyword") throw new Error("not a keyword");
    const pad = getOverlayPadding({ fontSize: keyword.fontSize });
    expect(estimateTextWidth("Old Quarter", keyword.fontSize) + 2 * pad.x).toBeLessThanOrEqual(keyword.box.width);
    expect(estimateTextWidth("Old Quarter", keyword.fontSize + 2) + 2 * getOverlayPadding({ fontSize: keyword.fontSize + 2 }).x).toBeGreaterThan(keyword.box.width);
  });

  it("caps a short word at one and a half of its kind's largest size", () => {
    expect(getFittedFontSize({ kind: "place_card", text: "Go", room: 1000, padScale: 1, typeScale: 1 })).toBe(Math.round(OVERLAY_FONT_SIZES.place_card.l * 1.5));
  });

  it("fills the room exactly at the largest size that fits", () => {
    const size = getFittedFontSize({ kind: "keyword", text: "Hanoi at night", room: 900, padScale: 1, typeScale: 1 }) as number;
    expect(estimateTextWidth("Hanoi at night", size) + 2 * getOverlayPadding({ fontSize: size }).x).toBeLessThanOrEqual(900);
    expect(estimateTextWidth("Hanoi at night", size + 1) + 2 * getOverlayPadding({ fontSize: size + 1 }).x).toBeGreaterThan(900);
  });

  it("refuses a text too long for one readable line", () => {
    expect(getFittedFontSize({ kind: "keyword", text: "a long line of words that never fits", room: 300, padScale: 1, typeScale: 1 })).toBeNull();
    expect(resolve(STACK, [{ kind: "keyword", at: 1, duration: 2, text: "twenty four letters here", panel: 1, style: { fit: "width" } }]).ok).toBe(true);
    const pip: EdlPanels = { layout: "pip", panels: [{ clip: "walk", start: 0 }, { clip: "street", start: 0 }] };
    const refused = resolve(pip, [{ kind: "place_card", at: 1, duration: 2, text: "A very long place name", panel: 1, style: { fit: "width" } }]);
    expect(!refused.ok && refused.problems[0]).toMatch(/^overlays\[0\]: the place card's title is too long for one readable line across its room \(\d+ px\); shorten it or leave fit out/);
  });
});

describe("panel and fit in the schema", () => {
  const read = (overlay: Record<string, unknown>) => readEdl(edlWith(STACK, [overlay as unknown as EdlOverlay]));

  it("takes panel on the room kinds only", () => {
    expect(read({ kind: "keyword", at: 1, duration: 2, text: "Go", panel: 1 }).ok).toBe(true);
    const arrow = read({ kind: "arrow", at: 1, duration: 2, anchor: { x: 10, y: 10 }, panel: 1 });
    expect(arrow.ok).toBe(false);
    expect(JSON.stringify(arrow)).toContain("an arrow does not sit on a panel; leave panel out");
    expect(read({ kind: "keyword", at: 1, duration: 2, text: "Go", panel: 3 }).ok).toBe(false);
    expect(read({ kind: "keyword", at: 1, duration: 2, text: "Go", panel: -1 }).ok).toBe(false);
  });

  it("takes fit on a keyword or a place card, never with a size or at the side", () => {
    expect(read({ kind: "place_card", at: 1, duration: 2, text: "Go", style: { fit: "width" } }).ok).toBe(true);
    expect(JSON.stringify(read({ kind: "lower_third", at: 1, duration: 2, text: "Go", style: { fit: "width" } }))).toContain("only a keyword or a place_card fits its room; leave fit out");
    expect(JSON.stringify(read({ kind: "keyword", at: 1, duration: 2, text: "Go", style: { fit: "width", size: "l" } }))).toContain("give size or fit, not both: fit sets the size");
    expect(JSON.stringify(read({ kind: "keyword", at: 1, duration: 2, text: "Go", style: { fit: "width", position: "side" } }))).toContain("a keyword at the side wraps in a narrow column");
    expect(read({ kind: "keyword", at: 1, duration: 2, text: "Go", style: { fit: "height" } }).ok).toBe(false);
  });
});
