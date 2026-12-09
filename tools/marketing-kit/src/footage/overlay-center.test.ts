import { describe, expect, it } from "vitest";

import { LAYOUTS } from "../compose/timeline.js";
import { buildFootageDraftCaptions } from "./draft.js";
import { readEdl, type Edl } from "./edl.js";
import { DEFAULT_TRANSITIONS, type FootageFilm } from "./film.js";
import { getOverlayMarkup } from "./overlay-html.js";
import { OVERLAY_CENTERED_KINDS, OVERLAY_KINDS, type EdlOverlay, type OverlayKind } from "./overlay-schema.js";
import { getDrawnOverlayCard, getOverlaySafeZone, moveOverlayTo, resolveEdlOverlays, type OverlayBox, type ResolvedOverlay } from "./overlays.js";

/** Every drawn overlay and a shrink's window centred on a point of the frame the editor chooses (`style.center`). */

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
const ZONE = getOverlaySafeZone(film, FRAME);
const CAPTION = { top: 1290, bottom: 420, left: 120, right: 120, fontSize: 64 };
const COLORS = { background: "#1d1a2b", foreground: "#fdf7f2", accent: "#e8336b" };
const STYLE = { cornerRadius: "m", shadow: "none", border: "none", padding: "m" } as const;
const SEGMENTS: Edl["segments"] = [{ id: "s1", clip: "talk", start: 0, end: 20, transition: "cut", motion: "none" }];
const edlWith = (overlays: EdlOverlay[]): Edl => ({ version: 2, film: "trip", segments: SEGMENTS, overlays });

/** One overlay of every kind that takes a center, as the kind needs it. */
const SAMPLES: Record<Exclude<OverlayKind, "punch_in" | "arrow" | "highlight" | "sticker" | "object_box">, EdlOverlay> = {
  keyword: { kind: "keyword", at: 2, duration: 2, text: "3 days" },
  lower_third: { kind: "lower_third", at: 2, duration: 2, text: "Hanoi, Vietnam" },
  list: { kind: "list", at: 2, duration: 3, items: ["Passport", "Visa"] },
  hook_title: { kind: "hook_title", at: 0, duration: 3, text: "Visa run in a day" },
  search_bar: { kind: "search_bar", at: 2, duration: 3, text: "cheap flights" },
  place_card: { kind: "place_card", at: 2, duration: 3, text: "Hanoi", subtitle: "Old Quarter" },
  counter: { kind: "counter", at: 2, duration: 3, value: 120, unit: "km" },
  date_stamp: { kind: "date_stamp", at: 2, duration: 3, text: "Day 3" },
  note: { kind: "note", at: 2, duration: 3, text: "pack light" },
  end_word: { kind: "end_word", at: 18, duration: 2, text: "Go" },
  progress: { kind: "progress", at: 2, duration: 3, value: 2, total: 5 },
  shrink: { kind: "shrink", at: 2, duration: 3 },
};
const centred = (overlay: EdlOverlay, x: number, y: number): EdlOverlay => ({ ...overlay, style: { ...overlay.style, center: { x, y } } });

function resolve(overlays: EdlOverlay[], hasCaptions = false) {
  return resolveEdlOverlays({ film: { ...film, captions: hasCaptions }, edl: edlWith(overlays), words: [], frame: FRAME, caption: CAPTION, style: STYLE });
}

function resolveOne(overlay: EdlOverlay, hasCaptions = false): ResolvedOverlay {
  const result = resolve([overlay], hasCaptions);
  if (!result.ok) throw new Error(result.problems.join("; "));
  return result.overlays[0] as ResolvedOverlay;
}

/** The box that `center` moves: a drawn overlay's card, a shrink's window. */
function getMovedBox(overlay: ResolvedOverlay): OverlayBox {
  return overlay.kind === "shrink" ? overlay.rect : (getDrawnOverlayCard(overlay) as OverlayBox);
}

const middle = (box: OverlayBox) => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 });

describe("style.center in the schema", () => {
  it("is taken by every drawn card and a shrink, and by nothing else", () => {
    expect([...OVERLAY_CENTERED_KINDS].sort()).toEqual(Object.keys(SAMPLES).sort());
    for (const overlay of Object.values(SAMPLES)) expect(readEdl(edlWith([centred(overlay, 540, 600)])).ok, overlay.kind).toBe(true);
  });

  it("refuses a center on a punch_in and on the kinds that sit on their anchor", () => {
    const refusals = {
      punch_in: { kind: "punch_in", at: 2, duration: 2 },
      arrow: { kind: "arrow", at: 2, duration: 2, anchor: { x: 500, y: 600 } },
      highlight: { kind: "highlight", at: 2, duration: 2, anchor: { x: 400, y: 500, width: 200, height: 100 } },
      sticker: { kind: "sticker", at: 2, duration: 2, icon: "star", anchor: { x: 500, y: 600 } },
      object_box: { kind: "object_box", at: 2, duration: 2, anchor: { x: 400, y: 500, width: 200, height: 100 } },
    } satisfies Partial<Record<OverlayKind, EdlOverlay>>;
    const messages = Object.values(refusals).map((overlay) => {
      const read = readEdl(edlWith([centred(overlay, 540, 600)]));
      return read.ok ? "" : read.error;
    });
    expect(messages).toEqual([
      "overlays.0.style.center: a punch_in zooms the picture itself; leave center out",
      "overlays.0.style.center: an arrow sits on its anchor; leave center out",
      "overlays.0.style.center: a highlight sits on its anchor; leave center out",
      "overlays.0.style.center: a sticker sits on its anchor; leave center out",
      "overlays.0.style.center: an object_box sits on its anchor; leave center out",
    ]);
    expect(OVERLAY_KINDS.length).toBe(OVERLAY_CENTERED_KINDS.length + Object.keys(refusals).length);
  });

  it("refuses a center together with a position", () => {
    const read = readEdl(edlWith([{ ...SAMPLES.keyword, style: { position: "top", center: { x: 540, y: 600 } } }]));
    expect(read.ok ? "" : read.error).toBe("overlays.0.style.center: give position or center, not both");
  });

  it("refuses a negative coordinate and an unknown key", () => {
    const negative = readEdl(edlWith([centred(SAMPLES.keyword, -1, 600)]));
    expect(negative.ok).toBe(false);
    const extra = readEdl(edlWith([{ ...SAMPLES.keyword, style: { center: { x: 540, y: 600, z: 1 } as { x: number; y: number } } }]));
    expect(extra.ok).toBe(false);
  });
});

describe("an overlay centred on its point", () => {
  it("centres every kind's card (a shrink's window) on the point, its size unchanged", () => {
    for (const overlay of Object.values(SAMPLES)) {
      const before = getMovedBox(resolveOne(overlay));
      const after = getMovedBox(resolveOne(centred(overlay, 540, 700)));
      expect({ width: after.width, height: after.height }, overlay.kind).toEqual({ width: before.width, height: before.height });
      const centre = middle(after);
      expect(Math.abs(centre.x - 540), overlay.kind).toBeLessThanOrEqual(1);
      expect(Math.abs(centre.y - 700), overlay.kind).toBeLessThanOrEqual(1);
    }
  });

  it("leaves an overlay without a center exactly where its kind puts it", () => {
    for (const overlay of Object.values(SAMPLES)) {
      const placed = resolveOne(overlay);
      const box = getMovedBox(placed);
      expect(resolveOne(centred(overlay, middle(box).x, middle(box).y)), overlay.kind).toEqual(placed);
    }
  });

  it("moves every part of a card by the same step: its room, a list's chips and their axis", () => {
    const chips: EdlOverlay = { kind: "list", at: 2, duration: 3, items: ["Go", "Eat"], style: { list_layout: "chips" } };
    const before = resolveOne(chips);
    const after = resolveOne(centred(chips, 400, 500));
    if (before.kind !== "list" || after.kind !== "list") throw new Error("expected a list");
    const dx = after.box.left - before.box.left;
    const dy = after.box.top - before.box.top;
    expect(after.chips).toEqual(before.chips?.map((chip) => ({ ...chip, left: chip.left + dx, top: chip.top + dy })));
    expect(after.chipAxis).toBe((before.chipAxis as number) + dx);
  });

  it("keeps a card pushed past an edge inside the safe zone", () => {
    const near = getMovedBox(resolveOne(centred(SAMPLES.keyword, 0, 0)));
    expect({ left: near.left, top: near.top }).toEqual({ left: ZONE.left, top: ZONE.top });
    const far = getMovedBox(resolveOne({ ...centred(SAMPLES.keyword, FRAME.width, FRAME.height), captions_yield: true }));
    expect({ right: far.left + far.width, bottom: far.top + far.height }).toEqual({ right: FRAME.width - ZONE.right, bottom: FRAME.height - ZONE.bottom });
  });

  it("refuses a card on the caption rows, and places it there when the captions give way", () => {
    const onCaptions = resolve([centred(SAMPLES.keyword, 540, 1400)], true);
    expect(onCaptions.ok ? [] : onCaptions.problems).toHaveLength(1);
    expect(onCaptions.ok ? "" : onCaptions.problems[0]).toMatch(/^overlays\[0\]: its card centred on \(540, 1400\) would sit on the captions \(rows \d+-\d+ px, captions \d+-\d+ px\); move it above or below them, or set captions_yield$/);
    const yielded = getMovedBox(resolveOne({ ...centred(SAMPLES.keyword, 540, 1400), captions_yield: true }, true));
    expect(Math.abs(middle(yielded).y - 1400)).toBeLessThanOrEqual(1);
  });

  it("keeps a shrink's window inside the frame on even px", () => {
    const corner = resolveOne(centred(SAMPLES.shrink, 0, FRAME.height));
    if (corner.kind !== "shrink") throw new Error("expected a shrink");
    expect({ left: corner.rect.left, bottom: corner.rect.top + corner.rect.height }).toEqual({ left: 0, bottom: FRAME.height });
    const odd = resolveOne(centred(SAMPLES.shrink, 541, 901));
    if (odd.kind !== "shrink") throw new Error("expected a shrink");
    expect([odd.rect.left % 2, odd.rect.top % 2]).toEqual([0, 0]);
  });

  it("answers the overlay as it is when it has no card to move", () => {
    const punch = resolveOne({ kind: "punch_in", at: 2, duration: 2 });
    expect(moveOverlayTo(punch, { x: 10, y: 10 }, { zone: ZONE, frame: FRAME, band: null })).toEqual({ ok: true, overlay: punch });
  });
});

describe("a centred overlay in the render and the draft", () => {
  /** Every coordinate of the draft's overlay lines: the text's `\pos` and `\move`, `\clip` rectangles, and each drawing's points. */
  function getDraftCoordinates(ass: string): number[][] {
    return ass
      .split("\n")
      .filter((line) => line.startsWith("Dialogue: ") && !line.includes(",Default,"))
      .map((line) => {
        const drawing = /\\p1\}([^{]*)\{\\p0\}/.exec(line);
        const numbers = (text: string) => [...text.matchAll(/-?\d+(?:\.\d+)?/g)].map((match) => Number(match[0]));
        if (drawing !== null) return numbers(drawing[1] as string);
        const place = /\\(?:pos|move)\(([^)]*)\)/.exec(line);
        const clip = /\\i?clip\(([\d.,\s-]+)\)/.exec(line);
        const [x1, y1, x2, y2] = place === null ? [] : numbers(place[1] as string);
        return [x1, y1, x2, y2, ...(clip === null ? [] : numbers(clip[1] as string))].filter((value): value is number => value !== undefined);
      });
  }

  function render(overlay: EdlOverlay): { html: number[][]; draft: number[][] } {
    const result = resolve([overlay]);
    if (!result.ok) throw new Error(result.problems.join("; "));
    const html = getOverlayMarkup(result.overlays, { colors: COLORS, headingFont: "Cal", frame: FRAME, style: STYLE }).html.join("");
    const ass = buildFootageDraftCaptions({ film, edl: edlWith([overlay]), words: [], caption: CAPTION, frame: FRAME, overlays: result.overlays, overlayColors: COLORS, style: STYLE }) ?? "";
    return {
      html: [...html.matchAll(/class="clip ov[^"]*" data-start="[^"]*" data-duration="[^"]*" style="left:(-?[\d.]+)px;top:(-?[\d.]+)px/g)].map((match) => [Number(match[1]), Number(match[2])]),
      draft: getDraftCoordinates(ass),
    };
  }

  it("moves the render's card and every point the draft draws by the same step, for every drawn kind", () => {
    for (const kind of ["keyword", "lower_third", "list", "hook_title", "place_card", "counter", "date_stamp", "end_word", "search_bar", "note", "progress"] as const) {
      const overlay = SAMPLES[kind];
      const before = getMovedBox(resolveOne(overlay));
      const after = getMovedBox(resolveOne(centred(overlay, 600, 650)));
      const [dx, dy] = [after.left - before.left, after.top - before.top];
      expect(dx !== 0 && dy !== 0, kind).toBe(true);
      const was = render(overlay);
      const now = render(centred(overlay, 600, 650));
      expect(was.html.length, kind).toBeGreaterThan(0);
      expect(now.html, kind).toEqual(was.html.map(([x, y]) => [(x as number) + dx, (y as number) + dy]));
      expect(was.draft.flat().length, kind).toBeGreaterThan(0);
      expect(now.draft.map((line) => line.length), kind).toEqual(was.draft.map((line) => line.length));
      now.draft.forEach((line, at) => {
        line.forEach((value, i) => {
          const old = was.draft[at]?.[i] as number;
          // A drawing's or a text's origin at 0 (a shape drawn from the frame's corner, a relative \move) stays.
          const moved = old === 0 && value === 0 ? 0 : old + (i % 2 === 0 ? dx : dy);
          expect(Math.abs(value - moved), `${kind} line ${at} value ${i}`).toBeLessThanOrEqual(1);
        });
      });
    }
  });
});
