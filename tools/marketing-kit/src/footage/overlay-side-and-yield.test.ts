import { describe, expect, it } from "vitest";

import { LAYOUTS } from "../compose/timeline.js";
import { CAPTION_YIELD_FADE_SECONDS, getCaptionYieldTweens, withholdCaptionEvents } from "./captions.js";
import { composeFootage } from "./compose.js";
import { buildFootageDraftCaptions } from "./draft.js";
import { readEdl, type Edl } from "./edl.js";
import { DEFAULT_TRANSITIONS, type FootageFilm } from "./film.js";
import type { EdlOverlay } from "./overlay-schema.js";
import { getCaptionYieldWindows, getOverlayPadding, getSideTextLayout, KEYWORD_EDGE_EM, OVERLAY_LINE_HEIGHT, resolveEdlOverlays, SIDE_COLUMN_SHARE, type ResolvedOverlay } from "./overlays.js";

/**
 * A keyword card beside a face high in the frame (`position: side`) and captions that give way to an overlay
 * (`captions_yield`), RMA-3 of an adopting app: a face in the top 40 % and captions low left a keyword no place.
 */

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
  captions: true,
  captionPreset: "reels",
  endCard: null,
};
const FRAME = LAYOUTS["9:16"].frame;
/** A caption box low in the frame: its foot 420 px above the bottom (the reels safe zone). */
const CAPTION = { top: 1300, bottom: 420, left: 120, right: 120, fontSize: 64 };
const STYLE = { cornerRadius: "m", shadow: "none", border: "none", padding: "m" } as const;
const SEGMENTS: Edl["segments"] = [{ id: "s1", clip: "talk", start: 0, end: 20, transition: "cut", motion: "none" }];
const edlWith = (overlays: EdlOverlay[]): Edl => ({ version: 2, film: "trip", segments: SEGMENTS, overlays });
const WORDS = [
  { text: "We", start: 0.5, end: 0.8 },
  { text: "packed", start: 0.9, end: 1.4 },
  { text: "the", start: 2.2, end: 2.4 },
  { text: "power", start: 2.5, end: 2.9 },
  { text: "bank", start: 3, end: 3.4 },
  { text: "first.", start: 3.5, end: 4 },
  { text: "Then", start: 6, end: 6.3 },
  { text: "socks.", start: 6.4, end: 6.9 },
];

const sideKeyword = (text: string, style: EdlOverlay["style"] = {}): EdlOverlay => ({ kind: "keyword", at: 2, duration: 2, text, style: { position: "side", ...style } });

function resolve(overlays: EdlOverlay[], captions = true) {
  return resolveEdlOverlays({ film: { ...film, captions }, edl: edlWith(overlays), words: WORDS, frame: FRAME, caption: CAPTION, style: STYLE });
}

function placed(overlay: EdlOverlay, captions = true): ResolvedOverlay {
  const result = resolve([overlay], captions);
  if (!result.ok) throw new Error(result.problems.join("; "));
  return result.overlays[0] as ResolvedOverlay;
}

function keyword(overlay: EdlOverlay, captions = true): Extract<ResolvedOverlay, { kind: "keyword" }> {
  const first = placed(overlay, captions);
  if (first.kind !== "keyword") throw new Error("expected a keyword");
  return first;
}

function problems(overlay: EdlOverlay): string[] {
  const result = resolve([overlay]);
  return result.ok ? [] : result.problems;
}

/** The reels zone's room for a card: 1080 - 60 - 120 - 2 × 24 px. */
const ROOM = 852;
const COLUMN = Math.floor(ROOM * SIDE_COLUMN_SHARE);

describe("a keyword at the side in the schema", () => {
  it("takes position side on a keyword", () => {
    expect(readEdl(edlWith([sideKeyword("3 days")])).ok).toBe(true);
  });

  it("refuses position side on every other kind", () => {
    const lower = readEdl(edlWith([{ kind: "lower_third", at: 2, duration: 2, text: "Hanoi", style: { position: "side" } }]));
    expect(lower.ok ? "" : lower.error).toBe("overlays.0.style.position: a lower_third sits at top, bottom");
  });

  it("refuses align center on a keyword at the side, and takes align left", () => {
    const centred = readEdl(edlWith([sideKeyword("3 days", { align: "center" })]));
    expect(centred.ok ? "" : centred.error).toBe("overlays.0.style.align: a keyword at the side sits on its side (left or right); leave align center out");
    expect(readEdl(edlWith([sideKeyword("3 days", { align: "left" })])).ok).toBe(true);
  });
});

describe("a keyword at the side, placed", () => {
  it("sits in a column of the safe width's share on the right by default, at the middle row", () => {
    const card = keyword(sideKeyword("3 days"));
    const pad = getOverlayPadding(card);
    const height = Math.ceil(84 * OVERLAY_LINE_HEIGHT + 2 * pad.y + Math.round(84 * KEYWORD_EDGE_EM));
    expect(COLUMN).toBe(383);
    expect(card.fontSize).toBe(84);
    expect(card.side).toBe("right");
    expect(card.box.left).toBe(1080 - 120 - 24 - COLUMN);
    expect(card.box.width).toBe(COLUMN);
    expect(card.box.height).toBe(height);
    // Centred on the middle row of the room above the captions, as a keyword at the middle (whose box leaves out its edge).
    const middle = keyword({ kind: "keyword", at: 2, duration: 2, text: "3 days", style: { position: "middle" } });
    expect(card.box.top).toBe(middle.box.top - Math.round(84 * KEYWORD_EDGE_EM) / 2);
  });

  it("sits on the left with side left or align left", () => {
    expect(keyword(sideKeyword("3 days", { side: "left" })).box.left).toBe(60 + 24);
    expect(keyword(sideKeyword("3 days", { align: "left" })).box.left).toBe(60 + 24);
  });

  it("wraps a two-word keyword onto two lines at its own size", () => {
    const card = keyword(sideKeyword("Power bank"));
    expect(card.fontSize).toBe(84);
    const layout = getSideTextLayout(card, (_role, line, size) => line.length * size * 0.56);
    expect(layout.lines).toEqual(["Power", "bank"]);
    expect(layout.card.left + layout.card.width).toBe(card.box.left + card.box.width);
  });

  it("shrinks a word too wide for the column", () => {
    expect(keyword(sideKeyword("Headphones")).fontSize).toBe(55);
  });

  it("refuses a keyword that never fits two lines of the column", () => {
    expect(problems(sideKeyword("Travel adapter & cables"))).toEqual([
      `overlays[0]: the keyword does not fit a column at the side (${String(COLUMN)} px, two lines) even at a smaller size; shorten it or use another position`,
    ]);
  });

  it("keeps a highlighted or underlined keyword's look at the side", () => {
    const marked = keyword(sideKeyword("3 days", { backdrop: "highlight" }));
    expect(marked.backdrop).toBe("highlight");
    expect(keyword(sideKeyword("3 days", { underline: true })).underline).toBe(true);
  });

  it("is refused when the room above the captions is too low for it", () => {
    const tall: EdlOverlay = { ...sideKeyword("3 days", { size: "l" }) };
    // Twelve caption lines leave 230 px above them.
    const result = resolveEdlOverlays({ film: { ...film, captionMaxLines: 12 }, edl: edlWith([tall]), words: WORDS, frame: FRAME, caption: CAPTION, style: STYLE });
    expect(result.ok ? [] : result.problems).toEqual([expect.stringMatching(/^overlays\[0\]: the keyword \(\d+ px tall\) does not fit between the platform safe zone and the captions/)]);
  });
});

describe("captions that give way to an overlay", () => {
  const bottom: EdlOverlay = { kind: "keyword", at: 2, duration: 2, text: "3 days", style: { position: "bottom" } };

  it("refuses captions_yield on a punch_in", () => {
    const punch = readEdl(edlWith([{ kind: "punch_in", at: 2, duration: 2, captions_yield: true }]));
    expect(punch.ok ? "" : punch.error).toBe("overlays.0.captions_yield: a punch_in draws nothing on the captions; leave captions_yield out");
  });

  it("places a yielding overlay on the caption rows, and an ordinary one above them", () => {
    const above = keyword(bottom);
    const yielding = keyword({ ...bottom, captions_yield: true });
    expect(above.captionsYield).toBeUndefined();
    expect(yielding.captionsYield).toBe(true);
    expect(yielding.box.top + yielding.box.height).toBe(1920 - 420);
    expect(above.box.top + above.box.height).toBeLessThan(1920 - 420 - 2 * 64);
  });

  it("lists the windows of the yielding overlays only", () => {
    const result = resolve([{ ...bottom, captions_yield: true }, { kind: "keyword", at: 12, duration: 2, text: "socks" }]);
    expect(result.ok ? getCaptionYieldWindows(result.overlays) : null).toEqual([{ start: 2, end: 4 }]);
    expect(getCaptionYieldWindows([])).toEqual([]);
  });

  it("fades the render's captions out at the window's start and back by its end", () => {
    expect(getCaptionYieldTweens([{ start: 2, end: 4 }])).toEqual([
      `tl.fromTo(".caption", { opacity: 1 }, { opacity: 0, duration: ${String(CAPTION_YIELD_FADE_SECONDS)}, ease: "power1.out", immediateRender: false }, 2);`,
      `tl.fromTo(".caption", { opacity: 0 }, { opacity: 1, duration: ${String(CAPTION_YIELD_FADE_SECONDS)}, ease: "power1.in", immediateRender: false }, 3.85);`,
    ]);
    // A window shorter than two fades fades for half of it each way.
    expect(getCaptionYieldTweens([{ start: 1, end: 1.2 }])[1]).toBe(`tl.fromTo(".caption", { opacity: 0 }, { opacity: 1, duration: 0.1, ease: "power1.in", immediateRender: false }, 1.1);`);
    expect(getCaptionYieldTweens([])).toEqual([]);
  });

  it("cuts the draft's caption events out of the windows: split, trimmed, dropped or kept", () => {
    const events = [
      "Dialogue: 0,0:00:01.00,0:00:05.00,Caption,,0,0,0,,split",
      "Dialogue: 0,0:00:01.00,0:00:03.00,Caption,,0,0,0,,trimmed end",
      "Dialogue: 2,0:00:03.50,0:00:04.50,Caption,,0,0,0,,trimmed start, with a comma",
      "Dialogue: 1,0:00:02.50,0:00:03.50,Caption,,0,0,0,,dropped",
      "Dialogue: 0,0:00:06.00,0:00:07.00,Caption,,0,0,0,,kept",
      "Comment: not an event",
    ];
    expect(withholdCaptionEvents(events, [{ start: 2, end: 4 }])).toEqual([
      "Dialogue: 0,0:00:01.00,0:00:02.00,Caption,,0,0,0,,split",
      "Dialogue: 0,0:00:04.00,0:00:05.00,Caption,,0,0,0,,split",
      "Dialogue: 0,0:00:01.00,0:00:02.00,Caption,,0,0,0,,trimmed end",
      "Dialogue: 2,0:00:04.00,0:00:04.50,Caption,,0,0,0,,trimmed start, with a comma",
      "Dialogue: 0,0:00:06.00,0:00:07.00,Caption,,0,0,0,,kept",
      "Comment: not an event",
    ]);
    expect(withholdCaptionEvents(events, [])).toEqual(events);
    expect(withholdCaptionEvents(["Dialogue: 0,1:02:03.45,1:02:09.00,Caption,,0,0,0,,long"], [{ start: 3725, end: 3727 }])).toEqual([
      "Dialogue: 0,1:02:03.45,1:02:05.00,Caption,,0,0,0,,long",
      "Dialogue: 0,1:02:07.00,1:02:09.00,Caption,,0,0,0,,long",
    ]);
  });

  it("shows no caption in the draft while a yielding overlay is on screen, and the same captions without one", () => {
    const yielding = { ...bottom, captions_yield: true };
    const draft = (overlay: EdlOverlay) => {
      const result = resolve([overlay]);
      if (!result.ok) throw new Error(result.problems.join("; "));
      const ass = buildFootageDraftCaptions({ film, edl: edlWith([overlay]), words: WORDS, caption: { ...CAPTION, top: 1300 }, frame: FRAME, overlays: result.overlays, style: STYLE }) ?? "";
      return ass.split("\n").filter((line) => /^Dialogue: \d+,[^,]+,[^,]+,Caption/.test(line));
    };
    const toSpan = (line: string): [string, string] => { const [, start = "", end = ""] = line.split(","); return [start, end]; };
    const plain = draft(bottom);
    const cut = draft(yielding);
    expect(plain.some((line) => toSpan(line)[0] < "0:00:04.00" && toSpan(line)[1] > "0:00:02.00")).toBe(true);
    expect(cut.every((line) => toSpan(line)[1] <= "0:00:02.00" || toSpan(line)[0] >= "0:00:04.00")).toBe(true);
    expect(cut.length).toBeGreaterThan(0);
  });

  it("fades the render's captions round a yielding overlay and adds nothing without one", () => {
    const compose = (overlay: EdlOverlay, captions = true) => {
      const result = resolve([overlay], captions);
      if (!result.ok) throw new Error(result.problems.join("; "));
      return composeFootage({
        film: { ...film, captions },
        edl: edlWith([overlay]),
        words: WORDS,
        frame: FRAME,
        caption: LAYOUTS["9:16"].caption,
        headlineSize: 96,
        colors: { background: "#0c0c0d", foreground: "#f2f3f5", muted: "#a3a6ad", accent: "#cff26b", cta: "#2dd4bf", onCta: "#0c0c0d", captionBackground: "#ecf1f7", captionText: "#0c0c0d", captionHighlight: "#059669" },
        fonts: { heading: null, body: null },
        assets: { clips: { talk: "clips/talk.mp4" }, speech: "assets/speech.mp3", music: null, lastFrame: "assets/last.jpg", logo: null, sfx: {} },
        brandName: "Acme",
        locale: "en-US",
        overlays: result.overlays,
      });
    };
    const [hide, show] = getCaptionYieldTweens([{ start: 2, end: 4 }]);
    const html = compose({ ...bottom, captions_yield: true });
    expect(html).toContain(hide);
    expect(html).toContain(show);
    expect(compose(bottom)).not.toContain('tl.fromTo(".caption"');
    // Without captions there is nothing to hide.
    expect(compose({ ...bottom, captions_yield: true }, false)).not.toContain('tl.fromTo(".caption"');
  });
});
