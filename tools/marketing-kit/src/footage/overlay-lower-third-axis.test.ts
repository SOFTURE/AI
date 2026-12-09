import { describe, expect, it } from "vitest";

import { LAYOUTS } from "../compose/timeline.js";
import { buildFootageDraftCaptions, createOverlayTextMeasure, FOOTAGE_DRAFT_FONT, loadFootageDraftFonts } from "./draft.js";
import { buildDraftOverlayEvents } from "./draft-overlays.js";
import { getSpacingWidth } from "./draft-text-width.js";
import type { Edl } from "./edl.js";
import { DEFAULT_TRANSITIONS, type FootageFilm } from "./film.js";
import { getOverlayMarkup } from "./overlay-html.js";
import type { EdlOverlay, OverlaySide } from "./overlay-schema.js";
import { getDrawnOverlayCard, getOverlayPadding, getSideTextLayout, OVERLAY_DOT_EM, resolveEdlOverlays, type OverlayTextMeasure, type ResolvedOverlay } from "./overlays.js";

/** A place label of an adopting app: a lower third without a side sits on the frame's axis, as the captions do. */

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
const FULL = LAYOUTS["9:16"].frame;
const HALF = { width: FULL.width / 2, height: FULL.height / 2 };
const CAPTION = { top: 1290, bottom: 420, left: 120, right: 120, fontSize: 64 };
const COLORS = { background: "#1d1a2b", foreground: "#fdf7f2", accent: "#e8336b" };
const SEGMENTS: Edl["segments"] = [{ id: "s1", clip: "talk", start: 0, end: 20, transition: "cut", motion: "none" }];
const edlWith = (overlays: EdlOverlay[]): Edl => ({ version: 2, film: "trip", segments: SEGMENTS, overlays });

const PLACE: EdlOverlay = { kind: "lower_third", at: 2, duration: 2.5, text: "Train Street, Hanoi", style: { position: "top" } };
const sided = (side: OverlaySide): EdlOverlay => ({ ...PLACE, style: { ...PLACE.style, side } });

/** Half an em a character, plus the letter spacing: widths easy to check by hand. */
const HALF_EM: OverlayTextMeasure = (_role, text, cssPx, spacingEm) => [...text].length * cssPx * 0.5 + getSpacingWidth(text, spacingEm, cssPx);

function lowerThird(overlay: EdlOverlay, frame = FULL): Extract<ResolvedOverlay, { kind: "lower_third" }> {
  const caption = frame === FULL ? CAPTION : { top: CAPTION.top / 2, bottom: CAPTION.bottom / 2, left: CAPTION.left / 2, right: CAPTION.right / 2, fontSize: CAPTION.fontSize / 2 };
  const result = resolveEdlOverlays({ film, edl: edlWith([overlay]), words: [], frame, caption });
  if (!result.ok) throw new Error(result.problems.join("; "));
  const [first] = result.overlays;
  if (first?.kind !== "lower_third") throw new Error("expected a lower third");
  return first;
}

const middleOf = (box: { left: number; width: number }): number => box.left + box.width / 2;

describe("a lower third without a side", () => {
  it("is centred on the frame's axis at 1080 and at 540 wide", () => {
    for (const frame of [FULL, HALF]) {
      const resolved = lowerThird(PLACE, frame);
      expect(resolved.isCentred).toBe(true);
      expect(middleOf(resolved.box)).toBe(frame.width / 2);
      const card = getDrawnOverlayCard(resolved) as { left: number; width: number };
      expect(Math.abs(middleOf(card) - frame.width / 2)).toBeLessThanOrEqual(0.5);
      const laid = getSideTextLayout(resolved, HALF_EM).card;
      expect(Math.abs(middleOf(laid) - frame.width / 2)).toBeLessThanOrEqual(0.5);
    }
  });

  it("keeps its dot and its text at its card's left, the text after the dot", () => {
    const resolved = lowerThird(PLACE);
    const layout = getSideTextLayout(resolved, HALF_EM);
    const pad = getOverlayPadding(resolved);
    const dotRoom = resolved.fontSize * (OVERLAY_DOT_EM.size + OVERLAY_DOT_EM.gap);
    expect(layout.textX).toBe(layout.card.left + pad.x + dotRoom);
    expect(layout.dot?.centre.x).toBe(layout.card.left + pad.x + (resolved.fontSize * OVERLAY_DOT_EM.size) / 2);
    expect(layout.card.left).toBeGreaterThan(resolved.box.left);
  });

  it("fills its centred box once its text wraps", () => {
    const resolved = lowerThird({ ...PLACE, text: "The old quarter's railway street, Hanoi" });
    const layout = getSideTextLayout(resolved, HALF_EM);
    expect(layout.lines.length).toBeGreaterThan(1);
    expect(layout.card.left).toBe(resolved.box.left);
    expect(layout.card.width).toBe(resolved.box.width);
    expect(middleOf(layout.card)).toBe(FULL.width / 2);
  });

  it("keeps its default place at the bottom of the room above the captions", () => {
    const bottom = lowerThird({ kind: "lower_third", at: 2, duration: 2.5, text: "Hanoi" });
    const top = lowerThird(PLACE);
    expect(bottom.isCentred).toBe(true);
    expect(bottom.box.top).toBeGreaterThan(top.box.top);
  });
});

describe("a lower third with a side", () => {
  it("keeps the left side's edge and no centring", () => {
    const resolved = lowerThird(sided("left"));
    expect(resolved.isCentred).toBeUndefined();
    expect(resolved.side).toBe("left");
    const card = getSideTextLayout(resolved, HALF_EM).card;
    expect(card.left).toBe(resolved.box.left);
    expect(getDrawnOverlayCard(resolved)?.left).toBe(resolved.box.left);
    expect(resolved.box.left).toBeLessThan(lowerThird(PLACE).box.left);
  });

  it("keeps the right side's edge", () => {
    const resolved = lowerThird(sided("right"));
    expect(resolved.isCentred).toBeUndefined();
    const card = getSideTextLayout(resolved, HALF_EM).card;
    expect(card.left + card.width).toBe(resolved.box.left + resolved.box.width);
    const drawn = getDrawnOverlayCard(resolved) as { left: number; width: number };
    expect(drawn.left + drawn.width).toBe(resolved.box.left + resolved.box.width);
  });
});

describe("the render and the draft of a centred lower third", () => {
  const markup = (overlay: EdlOverlay): string => getOverlayMarkup([lowerThird(overlay)], { colors: COLORS, headingFont: "Cal", frame: FULL }).html.join("");

  it("gives the render's clip the center class only without a side", () => {
    expect(markup(PLACE)).toContain('ov ov-lower-third center"');
    expect(markup(sided("left"))).toContain('ov ov-lower-third"');
    expect(markup(sided("right"))).toContain('ov ov-lower-third right"');
  });

  it("drafts its text from the centred card's left, against its padding (no font measure)", () => {
    const resolved = lowerThird(PLACE);
    const ass = buildFootageDraftCaptions({ film, edl: edlWith([PLACE]), words: [], caption: CAPTION, frame: FULL, overlays: [resolved], overlayColors: COLORS }) ?? "";
    const text = ass.split("\n").find((line) => line.startsWith("Dialogue: 4,") && line.includes("Train Street")) ?? "";
    const card = getDrawnOverlayCard(resolved) as { left: number; top: number; width: number; height: number };
    const pad = getOverlayPadding(resolved);
    const pos = /\\pos\(([\d.]+),([\d.]+)\)/.exec(text);
    expect(text).toContain("\\an1");
    expect(Number(pos?.[1])).toBe(Math.round(card.left + pad.x));
    expect(card.left).toBeGreaterThan(resolved.box.left);
  });

  it("drafts its dot and text where the render lays them out (with the brand fonts)", () => {
    const set = loadFootageDraftFonts({ body: { family: "DejaVu Sans", fallback: "sans-serif", files: [{ path: FOOTAGE_DRAFT_FONT.file, weight: "700", style: "normal", unicodeRange: null }] } });
    const resolved = lowerThird(PLACE);
    const layout = getSideTextLayout(resolved, createOverlayTextMeasure(set));
    const events = buildDraftOverlayEvents([resolved], COLORS, FULL, { fonts: { heading: set.heading.family }, drawnFonts: set });
    expect(events.join("\n")).toContain(`\\an7`);
    expect(events.join("\n")).toContain(`\\pos(${String(Math.round(layout.textX))},${String(Math.round(layout.textTop))})`);
    expect(Math.abs(middleOf(layout.card) - FULL.width / 2)).toBeLessThanOrEqual(0.5);
  });
});
