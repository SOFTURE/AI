import { describe, expect, it } from "vitest";

import { LAYOUTS } from "../compose/timeline.js";
import { marketingSchema } from "../config/schema.js";
import { composeFootage, getComposedScaleSets, type FootageComposeInput } from "./compose.js";
import { buildFootageDraftArgs, planFootageDraft } from "./draft.js";
import { buildDraftOverlayEvents } from "./draft-overlays.js";
import { readEdl, type Edl, type EdlSegment } from "./edl.js";
import { DEFAULT_TRANSITIONS, type FootageFilm } from "./film.js";
import { getOverlayMarkup } from "./overlay-html.js";
import type { EdlOverlay } from "./overlay-schema.js";
import {
  CHECKLIST_BOX_EM,
  OVERLAY_LIST_LINE_HEIGHT,
  OVERLAY_MARGIN,
  STICKER_ICON_POLYGONS,
  STICKER_TILT,
  getChecklistLayout,
  getDrawnOverlayCard,
  getObjectBoxArm,
  getObjectBoxAt,
  getObjectBoxBrackets,
  getObjectBoxOpacity,
  getOverlayBounds,
  getOverlayPadding,
  getOverlayPairSpacing,
  getOverlaySafeZone,
  getProgressParts,
  getPunchInMaxTilt,
  getSideTextLines,
  getStickerIconPolygons,
  resolveEdlOverlays,
  type ResolveOverlaysInput,
  type ResolvedOverlay,
} from "./overlays.js";
import { planSoundEffects } from "./sound-effects.js";

/** The checklist, the sticker, the progress mark, the object box, the tilted punch-in and the spacing per kind. */

const film: FootageFilm = {
  id: "pack",
  title: "Pack",
  format: "9:16",
  language: "en",
  clips: [],
  isolateVoice: false,
  cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
  transitions: DEFAULT_TRANSITIONS,
  music: { source: { kind: "none" }, volume: 0.35, duckedVolume: 0.1 },
  captions: true,
  captionPreset: "reels",
  endCard: null,
};

const SEGMENTS: Edl["segments"] = [
  { id: "s1", clip: "talk", start: 0, end: 20, transition: "cut", motion: "none" },
  { id: "s2", clip: "talk", start: 30, end: 50, transition: "cut", motion: "none" },
];
const WORDS = [
  { text: "passport", start: 1.2, end: 1.6 },
  { text: "charger", start: 2.4, end: 2.9 },
  { text: "jacket", start: 3.5, end: 3.9 },
];
const FRAME = LAYOUTS["9:16"].frame;
const CAPTION = { top: 1290, bottom: 420, left: 120, right: 120, fontSize: 64 };
const ZONE = getOverlaySafeZone(film, FRAME);

const edlWith = (overlays: EdlOverlay[]): Edl => ({ version: 2, film: "pack", segments: SEGMENTS, overlays });

function resolve(overlays: EdlOverlay[], changes: Partial<ResolveOverlaysInput> = {}) {
  return resolveEdlOverlays({ film, edl: edlWith(overlays), words: WORDS, frame: FRAME, caption: CAPTION, ...changes });
}

function resolved(overlays: EdlOverlay[], changes: Partial<ResolveOverlaysInput> = {}): ResolvedOverlay[] {
  const result = resolve(overlays, changes);
  if (!result.ok) throw new Error(result.problems.join("; "));
  return result.overlays;
}

function problems(overlays: EdlOverlay[], changes: Partial<ResolveOverlaysInput> = {}): string[] {
  const result = resolve(overlays, changes);
  return result.ok ? [] : result.problems;
}

function only<K extends ResolvedOverlay["kind"]>(overlay: EdlOverlay, kind: K): Extract<ResolvedOverlay, { kind: K }> {
  const [first] = resolved([overlay]);
  if (first?.kind !== kind) throw new Error(`expected a ${kind}`);
  return first as Extract<ResolvedOverlay, { kind: K }>;
}

const CHECKLIST: EdlOverlay = { kind: "list", at: 0.5, duration: 4, items: ["Passport", "Charger", "Rain jacket"], style: { list_layout: "checklist" } };
/** A point wider than the span centred on the frame's axis, yet inside the whole safe zone. */
const WIDE_POINT = "Waterproof rain jacket too";
const STICKER: EdlOverlay = { kind: "sticker", at: 1, duration: 2, icon: "star", anchor: { x: 700, y: 640 } };
const PROGRESS: EdlOverlay = { kind: "progress", at: 1, duration: 2, value: 3, total: 15 };
const BOX: EdlOverlay = { kind: "object_box", at: 1, duration: 3, anchor: { x: 200, y: 420, width: 320, height: 300 }, anchor_to: { x: 520, y: 700, width: 260, height: 240 } };

const COLORS = { background: "#1d1a2b", foreground: "#fdf7f2", accent: "#e8336b" };

describe("the new kinds' schema", () => {
  const error = (overlay: object) => {
    const result = readEdl({ version: 2, film: "pack", segments: SEGMENTS, overlays: [overlay] });
    return result.ok ? "" : result.error;
  };

  it("reads a checklist, a sticker, a progress mark, an object box and a tilted punch-in", () => {
    for (const overlay of [CHECKLIST, STICKER, PROGRESS, BOX, { kind: "punch_in", at: 1, duration: 1, style: { tilt: -2.5 } }, { kind: "object_box", at: 1, duration: 1, anchor: { x: 200, y: 420, width: 320, height: 300 } }]) {
      expect(error(overlay), JSON.stringify(overlay)).toBe("");
    }
  });

  it("refuses what each new kind cannot show, naming the field", () => {
    expect(error({ ...STICKER, icon: undefined })).toContain("a sticker needs its icon (star, heart, check, sparkle, bolt, exclamation)");
    expect(error({ ...STICKER, icon: "rocket" })).toContain("icon");
    expect(error({ ...STICKER, anchor: undefined })).toContain("anchor");
    expect(error({ ...STICKER, text: "Wow" })).toContain("text");
    expect(error({ ...PROGRESS, total: undefined })).toContain("a progress mark needs its total (2-99)");
    expect(error({ ...PROGRESS, value: undefined })).toContain("a progress mark needs its value (the step it shows)");
    expect(error({ ...PROGRESS, value: 16 })).toContain("a progress mark's value is a whole step from 1 to its total (15)");
    expect(error({ ...PROGRESS, value: 0 })).toContain("a progress mark's value is a whole step from 1 to its total (15)");
    expect(error({ ...PROGRESS, value: 2.5 })).toContain("a progress mark's value is a whole step from 1 to its total (15)");
    expect(error({ ...PROGRESS, total: 100 })).toContain("total");
    expect(error({ ...PROGRESS, total: 1, value: 1 })).toContain("total");
    expect(error({ ...PROGRESS, unit: "km" })).toContain("a progress mark shows value/total; leave unit out");
    expect(error({ ...PROGRESS, from: 1 })).toContain("a progress mark shows value/total; leave from out");
    expect(error({ ...BOX, anchor: { x: 200, y: 420 } })).toContain("anchor");
    expect(error({ ...BOX, anchor_to: { x: 520, y: 700 } })).toContain("an object_box needs the anchor_to's width and height");
  });

  it("refuses the new fields on any other kind", () => {
    expect(error({ kind: "keyword", at: 1, duration: 1, text: "Go", total: 5 })).toContain("total");
    expect(error({ kind: "keyword", at: 1, duration: 1, text: "Go", icon: "star" })).toContain("icon");
    expect(error({ kind: "highlight", at: 1, duration: 1, anchor: { x: 200, y: 420, width: 320, height: 300 }, anchor_to: { x: 200, y: 420, width: 320, height: 300 } })).toContain("anchor_to");
  });

  it("keeps the style knobs to the kinds that draw them", () => {
    expect(error({ kind: "keyword", at: 1, duration: 1, text: "Go", style: { tilt: 2 } })).toContain("only a punch_in or a shrink turns the picture; leave tilt out");
    expect(error({ kind: "punch_in", at: 1, duration: 1, style: { tilt: 5 } })).toContain("tilt");
    expect(error({ ...CHECKLIST, style: { list_layout: "checklist", stagger: true } })).toContain("a checklist shows every point from its start and ticks each in turn; leave stagger out");
    expect(error({ ...BOX, style: { colors: { card: "#ffffff" } } })).toContain("colors");
    expect(error({ ...STICKER, style: { colors: { text: "#ffffff" } } })).toContain("a sticker draws its badge in the accent and its icon in the card colour; leave text out");
    expect(error({ ...STICKER, style: { corner_radius: "m" } })).toContain("draws no card; leave corner_radius out");
    expect(error({ ...BOX, style: { corner_radius: "m" } })).toContain("draws no card; leave corner_radius out");
    expect(error({ ...STICKER, style: { entrance: "slide" } })).toContain("entrance");
    expect(error({ ...BOX, style: { entrance: "pop" } })).toContain("entrance");
    expect(error({ ...PROGRESS, style: { position: "middle" } })).toContain("position");
    expect(error({ ...STICKER, style: { colors: { accent: "#ffcc00", card: "#111111" } } })).toBe("");
  });

  it("reads overlaySpacingByKind from a project's footage film, 0 to 60 s per kind", () => {
    const footage = { id: "pack", title: "Pack", clips: [{ id: "talk", source: "talk.mp4" }] };
    const spacingIssues = (spacing: object): string[] => {
      const result = marketingSchema.safeParse({
        brand: { name: "Acme", locale: "en-US", timezone: "UTC" },
        app: { baseUrl: "http://localhost:3000", port: 3100, startCommand: ["serve"], device: { viewport: [390, 844], scale: 3 } },
        voice: { voiceId: "v", language: "en" },
        videos: [],
        footage: [{ ...footage, overlaySpacingByKind: spacing }],
      });
      return result.success ? [] : result.error.issues.filter((issue) => issue.path.includes("overlaySpacingByKind")).map((issue) => issue.path.join("."));
    };
    expect(spacingIssues({ punch_in: 0, sticker: 2 })).toEqual([]);
    expect(spacingIssues({ punch_in: 61 })).toEqual(["footage.0.overlaySpacingByKind.punch_in"]);
    expect(spacingIssues({ wobble: 1 })).toHaveLength(1);
  });
});

describe("a checklist", () => {
  it("shows every point from its start in one card on its side, without bullets, ticking each on its own second", () => {
    const list = only({ ...CHECKLIST, item_at: [1, 2, 3.2] }, "list");
    expect(list.ticks).toEqual([1, 2, 3.2]);
    expect(list.chips).toBeUndefined();
    expect(getSideTextLines(list)).toEqual(["Passport", "Charger", "Rain jacket"]);
    const { card, rows } = getChecklistLayout(list);
    expect(card.left).toBe(list.box.left);
    expect(card.top).toBe(list.box.top);
    expect(getDrawnOverlayCard(list)).toEqual(card);
    // Each box sits in its line's middle, one line apart, and each text starts the box and its gap after it.
    const size = Math.round(list.fontSize * CHECKLIST_BOX_EM.size);
    const gap = Math.round(list.fontSize * CHECKLIST_BOX_EM.gap);
    expect(rows.map((row) => row.box.width)).toEqual([size, size, size]);
    expect(rows.map((row) => row.textX - row.box.left)).toEqual([size + gap, size + gap, size + gap]);
    const step = (rows[1]?.lineTop ?? 0) - (rows[0]?.lineTop ?? 0);
    expect(Math.round(step * 10) / 10).toBe(Math.round(list.fontSize * OVERLAY_LIST_LINE_HEIGHT * 10) / 10);
  });

  it("puts a right-side checklist's card on the right of its room", () => {
    const list = only({ ...CHECKLIST, style: { list_layout: "checklist", side: "right" } }, "list");
    const { card } = getChecklistLayout(list);
    expect(card.left + card.width).toBe(list.box.left + list.box.width);
    expect(card.left + card.width).toBe(FRAME.width - ZONE.right - OVERLAY_MARGIN);
    expect(list.isCentred).toBeUndefined();
  });

  it("centres a checklist without a side on the frame's axis, as the captions are, not on the safe zone's middle", () => {
    const list = only(CHECKLIST, "list");
    const { card, rows } = getChecklistLayout(list);
    expect(list.isCentred).toBe(true);
    expect(card).toEqual(list.box);
    expect(Math.abs(card.left + card.width / 2 - FRAME.width / 2)).toBeLessThanOrEqual(0.5);
    // The zone's sides differ, so the axis is not the zone's middle: the card is not where a left-side one stands.
    expect(ZONE.left).not.toBe(ZONE.right);
    expect(card.left).toBeGreaterThan(ZONE.left + OVERLAY_MARGIN);
    // Its points stay aligned on the left inside the card.
    expect(new Set(rows.map((row) => row.box.left))).toEqual(new Set([card.left + getOverlayPadding(list).x]));
  });

  it("centres it at the draft's half size too, on the 540 px frame's axis", () => {
    const list = resolved([CHECKLIST], { frame: { width: 540, height: 960 }, caption: { top: 645, bottom: 210, left: 60, right: 60, fontSize: 32 } })[0] as Extract<ResolvedOverlay, { kind: "list" }>;
    const { card } = getChecklistLayout(list);
    expect(Math.abs(card.left + card.width / 2 - 270)).toBeLessThanOrEqual(0.5);
  });

  it("keeps a left-side checklist on the safe zone's left edge", () => {
    const list = only({ ...CHECKLIST, style: { list_layout: "checklist", side: "left" } }, "list");
    const { card } = getChecklistLayout(list);
    expect(card.left).toBe(ZONE.left + OVERLAY_MARGIN);
    expect(list.box.width).toBe(FRAME.width - ZONE.left - ZONE.right - 2 * OVERLAY_MARGIN);
    expect(list.isCentred).toBeUndefined();
  });

  it("pushes a centred checklist wider than the centred span inwards only as far as the safe zone needs", () => {
    const list = only({ ...CHECKLIST, items: ["Passport", WIDE_POINT], style: { list_layout: "checklist" } }, "list");
    const { card } = getChecklistLayout(list);
    const span = FRAME.width - 2 * (Math.max(ZONE.left, ZONE.right) + OVERLAY_MARGIN);
    expect(card.width).toBeGreaterThan(span);
    expect(card.left).toBeGreaterThanOrEqual(ZONE.left + OVERLAY_MARGIN);
    expect(card.left + card.width).toBe(FRAME.width - ZONE.right - OVERLAY_MARGIN);
  });

  it("ticks on the points' words when it has them", () => {
    expect(only({ ...CHECKLIST, item_words: [{ text: "passport" }, { text: "charger" }, { text: "jacket" }] }, "list").ticks).toEqual([1.2, 2.4, 3.5]);
    expect(problems([{ ...CHECKLIST, item_words: [{ text: "passport" }, { text: "toothbrush" }, { text: "jacket" }] }])[0]).toContain("item_words[1]");
  });

  it("spreads its ticks over its stay when it has neither words nor seconds", () => {
    expect(only(CHECKLIST, "list").ticks).toEqual([1, 2.35, 3.7]);
    expect(only({ ...CHECKLIST, items: ["Passport"] }, "list").ticks).toEqual([1]);
  });

  it("refuses a checklist that stays long after its last tick, and one too wide for its room", () => {
    expect(problems([{ ...CHECKLIST, duration: 15, item_at: [1, 2, 3] }])).toEqual(["overlays[0]: a checklist stays at most 8 s after its last tick (at 3 s); it ends at 15.5 s, 12.5 s after it"]);
    expect(problems([{ ...CHECKLIST, items: ["Passport", "W".repeat(40)], style: { list_layout: "checklist", size: "l" } }])[0]).toMatch(/^overlays\[0\]: /);
  });

  it("plays the list's sound as it enters and the tick's on each tick", () => {
    const list = only({ ...CHECKLIST, item_at: [1, 2, 3.2] }, "list");
    const plan = planSoundEffects({
      edl: edlWith([{ ...CHECKLIST, item_at: [1, 2, 3.2] }]),
      overlays: [list],
      words: [],
      seconds: 40,
      soundEffects: { volume: 1, underSpeech: 0.5, moments: { list: "pop", list_tick: "ding" }, files: { pop: { path: "pop.wav", seconds: 0.4 }, ding: { path: "ding.wav", seconds: 0.6 } } },
    });
    expect(plan.cues.map((cue) => [cue.moment, cue.t, cue.name])).toEqual([
      ["list", 0.5, "pop"],
      ["list_tick", 1, "ding"],
      ["list_tick", 2, "ding"],
      ["list_tick", 3.2, "ding"],
    ]);
  });
});

describe("a sticker", () => {
  it("centres its round badge on its anchor, leaning a little to the left, its size by step", () => {
    const sticker = only(STICKER, "sticker");
    expect(sticker.box).toEqual({ left: 640, top: 580, width: 120, height: 120 });
    expect(sticker.tilt).toBe(STICKER_TILT);
    expect(only({ ...STICKER, style: { size: "s" } }, "sticker").box.width).toBe(96);
    expect(only({ ...STICKER, style: { size: "l" } }, "sticker").box.width).toBe(150);
    expect(getOverlayBounds(sticker)).toEqual(sticker.box);
  });

  it("draws each icon in its badge's middle, at three fifths of it", () => {
    const sticker = only({ ...STICKER, icon: "check" }, "sticker");
    const [polygon] = getStickerIconPolygons(sticker);
    expect(polygon?.[0]).toEqual({ x: 640 + 24 + 2.5 * 3, y: 580 + 24 + 12.5 * 3 });
    for (const [icon, polygons] of Object.entries(STICKER_ICON_POLYGONS)) {
      for (const point of polygons.flat()) {
        expect(point.x, icon).toBeGreaterThanOrEqual(0);
        expect(point.x, icon).toBeLessThanOrEqual(24);
        expect(point.y, icon).toBeGreaterThanOrEqual(0);
        expect(point.y, icon).toBeLessThanOrEqual(24);
      }
    }
  });

  it("refuses a badge outside the safe zone or on the captions", () => {
    expect(problems([{ ...STICKER, anchor: { x: ZONE.left + 10, y: 640 } }])[0]).toContain("reaches outside the platform safe zone");
    expect(problems([{ ...STICKER, anchor: { x: 540, y: 1300 } }])[0]).toContain("sits on the captions");
  });
});

describe("a progress mark", () => {
  it("sits in the top right corner of the room above the captions by default, on its side and position when set", () => {
    const mark = only(PROGRESS, "progress");
    expect(mark.side).toBe("right");
    expect(mark.box.left + mark.box.width).toBe(FRAME.width - ZONE.right - 24);
    const left = only({ ...PROGRESS, style: { side: "left", position: "bottom" } }, "progress");
    expect(left.box.left).toBe(ZONE.left + 24);
    expect(left.box.top).toBeGreaterThan(mark.box.top);
  });

  it("shows value/total over a bar that fills from the step before to this one", () => {
    const mark = only(PROGRESS, "progress");
    const parts = getProgressParts(mark);
    expect(parts.text).toBe("3/15");
    expect([parts.from, parts.to]).toEqual([0.133, 0.2]);
    expect(parts.textCentre.x).toBe(mark.box.left + mark.box.width / 2);
    expect(parts.track.top + parts.track.height).toBeLessThanOrEqual(mark.box.top + mark.box.height);
    expect(getProgressParts({ ...mark, value: 1 }).from).toBe(0);
  });

  it("is not counted in the overlays' spacing: it may show beside the next overlay, off its card", () => {
    const keyword: EdlOverlay = { kind: "keyword", at: 2, duration: 2, text: "Light", style: { position: "middle" } };
    expect(problems([PROGRESS, keyword], { film: { ...film, overlayMinSpacing: 8 } })).toEqual([]);
  });

  it("refuses to sit on what shows with it, and two progress marks at once", () => {
    const keyword: EdlOverlay = { kind: "keyword", at: 2, duration: 2, text: "W".repeat(14), style: { position: "top", side: "right" } };
    expect(problems([PROGRESS, keyword])).toEqual([
      "overlays[0]: the progress mark would sit on the keyword overlays[1] (on screen 2-4 s); move it to the other side or position, or start it later",
    ]);
    expect(problems([PROGRESS, { ...PROGRESS, at: 2, value: 4 }])).toEqual(["overlays[1]: starts at 2 s while the progress mark overlays[0] is on screen (until 3 s); one progress mark at a time"]);
    expect(problems([PROGRESS, { ...PROGRESS, value: 4 }])).toEqual(["overlays[1]: starts at 1 s while the progress mark overlays[0] is on screen (until 3 s); one progress mark at a time"]);
  });

  it("may stay across a cut, as it marks the reel's progress, not a shot's", () => {
    expect(problems([{ ...PROGRESS, at: 18, duration: 14 }])).toEqual([]);
  });
});

describe("an object box", () => {
  it("moves at an even pace from its start's rectangle to its end's, and stays without anchor_to", () => {
    const box = only(BOX, "object_box");
    expect(box.from).toEqual({ left: 200, top: 420, width: 320, height: 300 });
    expect(box.to).toEqual({ left: 520, top: 700, width: 260, height: 240 });
    expect(getObjectBoxAt(box, 0)).toEqual(box.from);
    expect(getObjectBoxAt(box, 2.5)).toEqual({ left: 360, top: 560, width: 290, height: 270 });
    expect(getObjectBoxAt(box, 9)).toEqual(box.to);
    expect(getOverlayBounds(box)).toEqual({ left: 200, top: 420, width: 580, height: 520 });
    const still = only({ ...BOX, anchor_to: undefined }, "object_box");
    expect(still.to).toEqual(still.from);
  });

  it("brackets each corner with two arms on its edges, sized by its smaller side within bounds", () => {
    const box = only(BOX, "object_box");
    expect(getObjectBoxArm(box, 1)).toBe(67);
    expect(getObjectBoxArm({ from: { left: 0, top: 0, width: 40, height: 40 }, to: { left: 0, top: 0, width: 40, height: 40 } }, 1)).toBe(16);
    expect(getObjectBoxArm({ from: { left: 0, top: 0, width: 900, height: 900 }, to: { left: 0, top: 0, width: 900, height: 900 } }, 1)).toBe(80);
    expect(getObjectBoxBrackets({ left: 10, top: 20, width: 100, height: 50 }, 8)).toEqual([
      [{ x: 10, y: 28 }, { x: 10, y: 20 }, { x: 18, y: 20 }],
      [{ x: 102, y: 20 }, { x: 110, y: 20 }, { x: 110, y: 28 }],
      [{ x: 110, y: 62 }, { x: 110, y: 70 }, { x: 102, y: 70 }],
      [{ x: 18, y: 70 }, { x: 10, y: 70 }, { x: 10, y: 62 }],
    ]);
  });

  it("fades in and out unless it enters or leaves with none", () => {
    const box = only(BOX, "object_box");
    expect([1, 1.1, 1.2, 3, 3.85, 4].map((t) => getObjectBoxOpacity(box, t))).toEqual([0, 0.5, 1, 1, 0.5, 0]);
    expect(getObjectBoxOpacity({ ...box, entrance: "none", exit: "none" }, 1)).toBe(1);
    expect(getObjectBoxOpacity({ ...box, entrance: "none", exit: "none" }, 4)).toBe(1);
  });

  it("refuses a box too small, outside the safe zone, or crossing the captions on its way", () => {
    expect(problems([{ ...BOX, anchor_to: { x: 520, y: 700, width: 20, height: 240 } }])[0]).toContain("the object box's anchor_to is smaller than");
    expect(problems([{ ...BOX, anchor: { x: 10, y: 420, width: 320, height: 300 } }])[0]).toContain("the object box's anchor reaches outside the platform safe zone");
    expect(problems([{ ...BOX, anchor_to: { x: 520, y: 1100, width: 260, height: 240 } }])[0]).toContain("the object box overlaps the captions on its way");
  });
});

describe("a tilted punch-in", () => {
  it("turns at most what its zoom covers about its origin, in either direction", () => {
    const frame = { width: 1080, height: 1920 };
    expect(getPunchInMaxTilt({ scale: 1.12, origin: { x: 0.5, y: 0.42 }, frame, direction: 1 })).toBe(3.3);
    expect(getPunchInMaxTilt({ scale: 1.12, origin: { x: 0.5, y: 0.42 }, frame, direction: -1 })).toBe(3.3);
    expect(getPunchInMaxTilt({ scale: 1.25, origin: { x: 0.5, y: 0.42 }, frame, direction: 1 })).toBe(4);
    expect(getPunchInMaxTilt({ scale: 1, origin: { x: 0.5, y: 0.42 }, frame, direction: 1 })).toBe(0);
  });

  it("keeps a tilt the zoom covers, lowers one it does not, and drops one it cannot turn at all", () => {
    expect(only({ kind: "punch_in", at: 1, duration: 1, style: { tilt: -2 } }, "punch_in").tilt).toBe(-2);
    expect(only({ kind: "punch_in", at: 1, duration: 1, style: { tilt: 4 } }, "punch_in").tilt).toBe(3.3);
    expect(only({ kind: "punch_in", at: 1, duration: 1, style: { tilt: -4, size: "s" } }, "punch_in").tilt).toBe(-2.2);
    expect(only({ kind: "punch_in", at: 1, duration: 1 }, "punch_in").tilt).toBeUndefined();
    expect(only({ kind: "punch_in", at: 1, duration: 1, style: { tilt: 0 } }, "punch_in").tilt).toBeUndefined();
  });
});

describe("the spacing per kind", () => {
  const KEYWORD: EdlOverlay = { kind: "keyword", at: 1, duration: 1, text: "Light" };

  it("keeps the smaller of two neighbours' spacings, naming where it comes from", () => {
    const rule = { spacing: 8, byKind: { punch_in: 0, sticker: 3 } };
    expect(getOverlayPairSpacing("keyword", "punch_in", rule)).toEqual({ seconds: 0, source: "overlaySpacingByKind.punch_in" });
    expect(getOverlayPairSpacing("sticker", "keyword", rule)).toEqual({ seconds: 3, source: "overlaySpacingByKind.sticker" });
    expect(getOverlayPairSpacing("keyword", "list", rule)).toEqual({ seconds: 8, source: "overlayMinSpacing" });
    expect(getOverlayPairSpacing("keyword", "list", { spacing: 8, byKind: { list: 12 } })).toEqual({ seconds: 8, source: "overlayMinSpacing" });
  });

  it("lets a punch-in sit right after a keyword when its kind's spacing is 0, and keeps the film's for the rest", () => {
    const tight = { ...film, overlayMinSpacing: 8, overlaySpacingByKind: { punch_in: 0 } };
    expect(problems([KEYWORD, { kind: "punch_in", at: 2.5, duration: 1 }], { film: tight })).toEqual([]);
    expect(problems([KEYWORD, { kind: "list", at: 3, duration: 1, items: ["a", "b"] }], { film: tight })).toEqual(["overlays[1]: starts 2 s after overlays[0]; the film keeps overlays 8 s apart (overlayMinSpacing)"]);
    expect(problems([KEYWORD, { ...STICKER, at: 3 }], { film: { ...film, overlayMinSpacing: 8, overlaySpacingByKind: { sticker: 4 } } })).toEqual([
      "overlays[1]: starts 2 s after overlays[0]; the film keeps overlays 4 s apart (overlaySpacingByKind.sticker)",
    ]);
  });

  it("keeps two keywords the film's spacing apart though a punch-in with none of its own sits between them", () => {
    const tight = { ...film, overlayMinSpacing: 8, overlaySpacingByKind: { punch_in: 0 } };
    const second: EdlOverlay = { ...KEYWORD, at: 6 };
    expect(problems([KEYWORD, { kind: "punch_in", at: 2.5, duration: 1 }, second], { film: tight })).toEqual(["overlays[2]: starts 5 s after overlays[0]; the film keeps overlays 8 s apart (overlayMinSpacing)"]);
    expect(problems([KEYWORD, { kind: "punch_in", at: 2.5, duration: 1 }, { ...KEYWORD, at: 9 }], { film: tight })).toEqual([]);
  });

  it("keeps the film's spacing for every kind when no kind has its own", () => {
    expect(problems([KEYWORD, { kind: "punch_in", at: 2.5, duration: 1 }], { film: { ...film, overlayMinSpacing: 8 } })).toEqual(["overlays[1]: starts 1.5 s after overlays[0]; the film keeps overlays 8 s apart (overlayMinSpacing)"]);
  });
});

describe("the render's markup of the new kinds", () => {
  const markup = (overlays: ResolvedOverlay[]) => getOverlayMarkup(overlays, { colors: COLORS, headingFont: "Head", frame: FRAME });

  it("draws a checklist's boxes outlined in the accent, filling and ticking on each tick", () => {
    const out = markup([only({ ...CHECKLIST, item_at: [1, 2, 3.2] }, "list")]);
    expect(out.html[0]).toContain('class="ov-card ck"');
    expect(out.html[0]?.match(/class="ck-b"/g)).toHaveLength(3);
    expect(out.html[0]).toContain("border-color:#e8336b");
    expect(out.html[0]).toContain('stroke="#1d1a2b"');
    expect(out.tweens).toContain('tl.fromTo("#ov0f1", { opacity: 0 }, { opacity: 1, duration: 0.15, ease: "none", immediateRender: false }, 2);');
    expect(out.tweens).toContain('tl.fromTo("#ov0k1", { attr: { "stroke-dashoffset": 1 } }, { attr: { "stroke-dashoffset": 0 }, duration: 0.3, ease: "power2.out", immediateRender: false }, 2.08);');
  });

  it("marks a checklist without a side as centred in the render, its card at the box's own left, and a sided one by its side", () => {
    const list = only(CHECKLIST, "list");
    const centred = markup([list]).html[0] ?? "";
    expect(centred).toContain('class="clip ov ov-list center"');
    expect(centred).toContain(`left:${String(list.box.left)}px;top:${String(list.box.top)}px;width:${String(list.box.width)}px`);
    expect(centred).toContain(`<div class="ov-card ck" style="left:0px;top:0px;width:${String(list.box.width)}px`);
    expect(markup([only({ ...CHECKLIST, style: { list_layout: "checklist", side: "right" } }, "list")]).html[0]).toContain('class="clip ov ov-list right"');
    const left = markup([only({ ...CHECKLIST, style: { list_layout: "checklist", side: "left" } }, "list")]).html[0] ?? "";
    expect(left).toContain('class="clip ov ov-list"');
  });

  it("leaves out a tick that falls after the checklist leaves, and wipes a checklist in when asked", () => {
    const list = only({ ...CHECKLIST, style: { list_layout: "checklist", entrance: "wipe" } }, "list");
    const out = markup([{ ...list, ticks: [1, 9, 9] }]);
    expect(out.tweens.filter((tween) => tween.includes('"#ov0f'))).toHaveLength(1);
    expect(out.html[0]).toContain('<i class="ov-wipe" id="ov0w"></i>');
  });

  it("draws a sticker's ringed badge turned by its tilt, popping in about its middle", () => {
    const out = markup([only(STICKER, "sticker")]);
    expect(out.html[0]).toContain("transform:rotate(-8deg)");
    expect(out.html[0]).toContain('style="background:#e8336b;border:6px solid #1d1a2b"');
    expect(out.html[0]).toContain('<polygon points="60,27.9 68.5,50.8 ');
    expect(out.tweens[0]).toContain('tl.fromTo("#ov0 .sb", { opacity: 0, scale: ');
    expect(out.tweens.at(-1)).toBe('tl.to("#ov0 .sb", { opacity: 0, duration: 0.3, ease: "power2.in" }, 2.7);');
    expect(markup([only({ ...STICKER, style: { entrance: "none", exit: "none" } }, "sticker")]).tweens).toEqual([]);
  });

  it("draws a progress mark's count over its bar, the fill growing from the step before", () => {
    const out = markup([only(PROGRESS, "progress")]);
    expect(out.html[0]).toContain(">3/15</span>");
    expect(out.html[0]).toContain("clip-path:inset(0% 86.7% 0% 0%)");
    expect(out.tweens).toContain('tl.fromTo("#ov0b", { clipPath: "inset(0% 86.7% 0% 0%)" }, { clipPath: "inset(0% 80% 0% 0%)", duration: 0.6, ease: "power2.out", immediateRender: false }, 1.2);');
    const own = markup([only({ ...PROGRESS, style: { colors: { card: "#ffffff" } } }, "progress")]);
    expect(own.html[0]).toContain('<div class="ov-card" style="background:#ffffff;padding:0">');
    expect(markup([only({ ...PROGRESS, style: { side: "left" } }, "progress")]).html[0]).toContain('class="clip ov ov-progress"');
  });

  it("moves an object box's brackets linearly over its stay, fading it in and out", () => {
    const out = markup([only(BOX, "object_box")]);
    expect(out.html[0]).toContain('<div class="ob" style="left:200px;top:420px;width:320px;height:300px;opacity:0">');
    expect(out.html[0]?.match(/border-color:#e8336b/g)).toHaveLength(4);
    expect(out.tweens).toEqual([
      'tl.fromTo("#ov0 .ob", { opacity: 0 }, { opacity: 1, duration: 0.2, ease: "none", immediateRender: false }, 1);',
      'tl.fromTo("#ov0 .ob", { left: 200, top: 420, width: 320, height: 300 }, { left: 520, top: 700, width: 260, height: 240, duration: 3, ease: "none", immediateRender: false }, 1);',
      'tl.to("#ov0 .ob", { opacity: 0, duration: 0.3, ease: "none" }, 3.7);',
    ]);
    const still = markup([only({ ...BOX, anchor_to: undefined, style: { entrance: "none", exit: "none" } }, "object_box")]);
    expect(still.tweens).toEqual([]);
    expect(still.html[0]).toContain('<div class="ob" style="left:200px;top:420px;width:320px;height:300px">');
  });
});

describe("the draft's events of the new kinds", () => {
  const events = (overlays: ResolvedOverlay[]) => buildDraftOverlayEvents(overlays, COLORS, FRAME);

  it("draws a checklist's card, outlines and lines, and from each tick its filled box and drawn tick", () => {
    const all = events([only({ ...CHECKLIST, item_at: [1, 2, 3.2] }, "list")]);
    expect(all.filter((event) => event.includes("\\bord"))).toHaveLength(3);
    expect(all.filter((event) => event.startsWith("Dialogue: 4,") && event.includes("OverlayPlain")).map((event) => event.split("}").at(-1))).toEqual(["Passport", "Charger", "Rain jacket"]);
    const fills = all.filter((event) => event.startsWith("Dialogue: 5,"));
    expect(fills.map((event) => event.slice(12, 33))).toEqual(["0:00:01.00,0:00:04.50", "0:00:02.00,0:00:04.50", "0:00:03.20,0:00:04.50"]);
    expect(fills[0]).toContain("\\fad(150,250)\\1c&H6B33E8&");
    const ticks = all.filter((event) => event.startsWith("Dialogue: 6,"));
    expect(ticks.map((event) => event.slice(12, 22))).toEqual(["0:00:01.08", "0:00:02.08", "0:00:03.28"]);
    expect(ticks[0]).toContain("\\t(0,300,\\clip(");
    expect(ticks[0]).toContain("\\1c&H2B1A1D&");
  });

  it("draws a filled box with no tick when the tick would start after the checklist leaves, and none after it", () => {
    const list = only(CHECKLIST, "list");
    const all = events([{ ...list, ticks: [4.45, 9, 9] }]);
    expect(all.filter((event) => event.startsWith("Dialogue: 5,"))).toHaveLength(1);
    expect(all.filter((event) => event.startsWith("Dialogue: 6,"))).toHaveLength(0);
    const quiet = events([{ ...list, exit: "none", ticks: [1, 2, 3] }]);
    expect(quiet.filter((event) => event.startsWith("Dialogue: 5,"))[0]).toContain("\\fad(150,0)");
    expect(quiet.filter((event) => event.startsWith("Dialogue: 6,"))[0]).not.toContain("\\fad");
  });

  it("draws a sticker's ring, badge and icon turned by its tilt about its middle", () => {
    const all = events([only(STICKER, "sticker")]);
    expect(all).toHaveLength(3);
    for (const event of all) expect(event).toContain("\\org(700,640)\\frz8");
    expect(all[0]).toContain("\\1c&H2B1A1D&\\p1}m 700 580 ");
    expect(all[1]).toContain("\\1c&H6B33E8&\\p1}m 700 586 ");
    expect(all[2]).toContain("\\p1}m 700 608 l ");
  });

  it("draws a progress mark's card, track, eased fill and count", () => {
    const mark = only(PROGRESS, "progress");
    const all = events([mark]);
    const track = all.find((event) => event.startsWith("Dialogue: 4,") && event.includes("OverlayShape")) ?? "";
    expect(track).toContain("\\1c&HF2F7FD&\\1a&HBF&");
    const fill = all.find((event) => event.startsWith("Dialogue: 5,")) ?? "";
    const parts = getProgressParts(mark);
    expect(fill).toContain(`\\clip(${parts.track.left},${parts.track.top},${Math.round(parts.track.left + parts.track.width * 0.133)},${parts.track.top + parts.track.height})`);
    expect(fill).toContain(`,${Math.round(parts.track.left + parts.track.width * 0.2)},${parts.track.top + parts.track.height}))`);
    expect(fill.match(/\\t\(/g)).toHaveLength(18);
    expect(all.at(-1)).toContain("}3/15");
    expect(all.at(-1)).toContain("\\an5");
  });

  it("draws an object box frame by frame where the render's tween puts it, clear frames left out", () => {
    const all = events([only(BOX, "object_box")]);
    expect(all.length).toBeGreaterThan(80);
    expect(all[0]).toMatch(/^Dialogue: 3,0:00:01\.0\d,/);
    expect(all.every((event) => !event.includes("\\1a&HFF&"))).toBe(true);
    expect(all.at(-1)).toMatch(/^Dialogue: 3,0:00:03\.9\d,0:00:04\.00,/);
    // Mid-way, the brackets stand at the rectangle half way between: its top-left arm starts at (360, 560 + arm).
    const middle = all.find((event) => event.startsWith("Dialogue: 3,0:00:02.48")) ?? "";
    expect(middle).toContain("\\1a&H00&");
  });
});

describe("a tilted punch-in in the render and the draft", () => {
  const COMPOSE_COLORS = { background: "#0c0c0d", foreground: "#f2f3f5", muted: "#a3a6ad", accent: "#cff26b", cta: "#2dd4bf", onCta: "#0c0c0d", captionBackground: "#ecf1f7", captionText: "#0c0c0d", captionHighlight: "#059669" };
  const compose = (overlays: ResolvedOverlay[], edl: Edl = edlWith([])): string =>
    composeFootage({
      film,
      edl,
      words: [],
      frame: FRAME,
      caption: CAPTION,
      headlineSize: 96,
      colors: COMPOSE_COLORS,
      fonts: { heading: null, body: null },
      assets: { clips: { talk: "clips/talk.mp4" }, picture: "assets/picture.mp4", speech: "assets/speech.mp3", music: null, lastFrame: "assets/last.jpg", logo: null, sfx: {} },
      brandName: "Acme",
      locale: "en-US",
      overlays,
    } satisfies FootageComposeInput);

  it("turns the picture with its zoom, along the same ease, and opens each segment upright", () => {
    const punch = only({ kind: "punch_in", at: 1, duration: 1, style: { tilt: -2 } }, "punch_in");
    const html = compose([punch]);
    expect(html).toContain('tl.fromTo("#picture", { scale: 1, rotation: 0 }, { scale: 1.12, rotation: -2, duration: 0.35, ease: "sine.inOut", immediateRender: false }, 1);');
    expect(html).toContain('tl.fromTo("#picture", { scale: 1.12, rotation: -2 }, { scale: 1, rotation: 0, duration: 0.35, ease: "sine.inOut", immediateRender: false }, 1.65);');
    expect(html).toContain('tl.set("#picture", { scale: 1, rotation: 0 }, 20);');
    const plain = compose([only({ kind: "punch_in", at: 1, duration: 1 }, "punch_in")]);
    expect(plain).not.toContain("rotation");
  });

  it("sets the turn with the scale every frame over a moving zoom", () => {
    const kenBurns: EdlSegment = { id: "b", clip: "talk", start: 0, end: 2, transition: "cut", motion: "kenburns" };
    const punch = { index: 0, start: 0.5, end: 1.5, segment: 0, kind: "punch_in" as const, scale: 1.12, ease: 0.35, tilt: 2 };
    const sets = getComposedScaleSets({ segment: kenBurns, start: 0, scale: 1, kenBurnsFactor: 1.04, punches: [punch] });
    expect(sets[0]).toEqual({ t: 0, scale: 1, rotation: 0 });
    expect(sets.find((set) => set.t === 1)?.rotation).toBe(2);
    expect(getComposedScaleSets({ segment: kenBurns, start: 0, scale: 1, kenBurnsFactor: 1.04, punches: [{ ...punch, tilt: undefined }] })[0]).toEqual({ t: 0, scale: 1 });
  });

  it("turns the draft's source about its middle before the zoom and moves the zoom's window to keep the origin", () => {
    const overlays = resolved([{ kind: "punch_in", at: 4.5, duration: 1.2, style: { tilt: 3 } }]);
    const plans = planFootageDraft(film, edlWith([]), overlays);
    expect(plans[0]?.punches).toEqual([{ from: 135, frames: 36, ease: 11, scale: 1.12, tilt: 3 }]);
    const args = buildFootageDraftArgs({ film, edl: edlWith([]), clips: { talk: "/clips/talk.mp4" }, speech: "/draft/speech.mp3", frame: FRAME, captions: null, fontsDir: null, output: "/out/draft.mp4", overlays });
    const graph = args[args.indexOf("-filter_complex") + 1] ?? "";
    expect(graph).toContain("rotate=a='(0.0524*max(0,min(min(1,(n-135)/11),(171-n)/11)))',zoompan=z='(1)*(1+0.12*max(0,min(min(1,(on-135)/11),(171-on)/11)))'");
    expect(graph).toContain(":x='(iw-iw/zoom)*0.5-((1-cos((0.0524*max(0,min(min(1,(on-135)/11),(171-on)/11)))))*(0*iw)+sin((0.0524*max(0,min(min(1,(on-135)/11),(171-on)/11))))*(-0.08*ih))'");
  });
});
