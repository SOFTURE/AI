import { describe, expect, it } from "vitest";

import { LAYOUTS } from "../compose/timeline.js";
import {
  CAPTION_SECONDS_PER_LETTER,
  CAPTION_WORD_MIN_CAP_SECONDS,
  CAPTION_YIELD_MIN_SECONDS,
  getCaptionSpans,
  getFootageCaptionChunks,
  isCaptionLostToYield,
  toSayableWord,
} from "./captions.js";
import { composeFootage } from "./compose.js";
import { buildFootageDraftCaptions } from "./draft.js";
import type { Edl } from "./edl.js";
import { DEFAULT_TRANSITIONS, type FootageFilm } from "./film.js";
import type { EdlOverlay } from "./overlay-schema.js";
import { resolveEdlOverlays } from "./overlays.js";

/**
 * Two caption faults an adopting app's owner saw on real drafts: the first card flashed up for a third of a second as
 * a hook keyword it gave way to left (`captions_yield`), and a word the speech-to-text engine timed through 3.8 s of
 * train noise held its card over the silence and kept it joined with the next words.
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
  captionStyle: "highlight",
  endCard: null,
};
const FRAME = LAYOUTS["9:16"].frame;
const CAPTION = { top: 1300, bottom: 420, left: 120, right: 120, fontSize: 64 };
const STYLE = { cornerRadius: "m", shadow: "none", border: "none", padding: "m" } as const;
const SEGMENTS: Edl["segments"] = [{ id: "s1", clip: "talk", start: 0, end: 20, transition: "cut", motion: "none" }];
const edlWith = (overlays: EdlOverlay[]): Edl => ({ version: 2, film: "trip", segments: SEGMENTS, overlays });

/** Speech from 0.1 s: the first card's words end at 2.48 s, the second card's start at 3.02 s (a hook over the first). */
const WORDS = [
  { text: "Testing", start: 0.12, end: 0.58 },
  { text: "right", start: 0.64, end: 0.94 },
  { text: "now", start: 0.98, end: 1.52 },
  { text: "Vietnam,", start: 1.88, end: 2.48 },
  { text: "egg", start: 3.02, end: 3.28 },
  { text: "coffee", start: 3.32, end: 3.64 },
  { text: "with", start: 4.1, end: 4.14 },
  { text: "foam.", start: 4.18, end: 4.58 },
];
/** A hook keyword over the captions' place that they give way to, as the owner's draft had it: 0.2 s to 2.7 s. */
const HOOK: EdlOverlay = { kind: "keyword", at: 0.2, duration: 2.5, text: "Egg coffee?", style: { position: "bottom" }, captions_yield: true };

function resolved(overlays: EdlOverlay[]) {
  const result = resolveEdlOverlays({ film, edl: edlWith(overlays), words: WORDS, frame: FRAME, caption: CAPTION, style: STYLE });
  if (!result.ok) throw new Error(result.problems.join("; "));
  return result.overlays;
}

function draftCards(overlays: EdlOverlay[]): string[] {
  const ass = buildFootageDraftCaptions({ film, edl: edlWith(overlays), words: WORDS, caption: CAPTION, frame: FRAME, overlays: resolved(overlays), style: STYLE }) ?? "";
  return ass.split("\n").filter((line) => /^Dialogue: \d+,[^,]+,[^,]+,Caption/.test(line));
}

function renderHtml(overlays: EdlOverlay[]): string {
  return composeFootage({
    film,
    edl: edlWith(overlays),
    words: WORDS,
    frame: FRAME,
    caption: LAYOUTS["9:16"].caption,
    headlineSize: 96,
    colors: { background: "#0c0c0d", foreground: "#f2f3f5", muted: "#a3a6ad", accent: "#cff26b", cta: "#2dd4bf", onCta: "#0c0c0d", captionBackground: "#ecf1f7", captionText: "#0c0c0d", captionHighlight: "#059669" },
    fonts: { heading: null, body: null },
    assets: { clips: { talk: "clips/talk.mp4" }, speech: "assets/speech.mp3", music: null, lastFrame: "assets/last.jpg", logo: null, sfx: {} },
    brandName: "Acme",
    locale: "en-US",
    overlays: resolved(overlays),
  });
}

describe("isCaptionLostToYield", () => {
  const span = { start: 1, end: 3 };

  it("never drops a card no window touches, however short", () => {
    expect(isCaptionLostToYield(span, [])).toBe(false);
    expect(isCaptionLostToYield({ start: 1, end: 1.1 }, [{ start: 2, end: 4 }])).toBe(false);
    expect(isCaptionLostToYield(span, [{ start: 3, end: 5 }])).toBe(false);
  });

  it("drops a card a window hides whole or leaves less than the minimum of", () => {
    expect(isCaptionLostToYield(span, [{ start: 0, end: 4 }])).toBe(true);
    expect(isCaptionLostToYield(span, [{ start: 0.5, end: 2.5 }])).toBe(true);
    expect(isCaptionLostToYield(span, [{ start: 1.5, end: 2.95 }])).toBe(true);
  });

  it("keeps a card that still shows the minimum, and counts overlapping windows once", () => {
    expect(CAPTION_YIELD_MIN_SECONDS).toBe(0.6);
    expect(isCaptionLostToYield(span, [{ start: 0, end: 2.4 }])).toBe(false);
    expect(isCaptionLostToYield(span, [{ start: 0, end: 2.41 }])).toBe(true);
    expect(isCaptionLostToYield(span, [{ start: 1, end: 2 }, { start: 1.5, end: 2.3 }])).toBe(false);
    expect(isCaptionLostToYield(span, [{ start: 1, end: 2 }, { start: 1.5, end: 2.5 }])).toBe(true);
  });
});

describe("a card a hook keyword leaves only a moment of", () => {
  it("is cut out of the draft and the render alike, the next card drawn as before", () => {
    const spans = getCaptionSpans(getFootageCaptionChunks(film, WORDS), 20);
    // The first card's own span runs past the hook by under the minimum: the fault the owner saw.
    expect(spans[0]?.end).toBeGreaterThan(2.7);
    expect((spans[0]?.end ?? 0) - 2.7).toBeLessThan(CAPTION_YIELD_MIN_SECONDS);

    const withHook = draftCards([HOOK]);
    expect(withHook.some((line) => line.includes("Testing"))).toBe(false);
    expect(withHook.some((line) => line.includes("coffee"))).toBe(true);
    expect(draftCards([]).some((line) => line.includes("Testing"))).toBe(true);

    const html = renderHtml([HOOK]);
    expect(html).not.toContain('id="cap0"');
    expect(html).toContain('id="cap1"');
    expect(html).toContain("if (words.length === 0) return;");
    expect(renderHtml([]).includes('id="cap0"')).toBe(true);
  });

  it("keeps a card the hook leaves the minimum of", () => {
    const short: EdlOverlay = { ...HOOK, duration: 1.5 };
    expect(draftCards([short]).some((line) => line.includes("Testing"))).toBe(true);
    expect(renderHtml([short])).toContain('id="cap0"');
  });
});

describe("toSayableWord", () => {
  it("leaves a word that can be said in its time as it is", () => {
    const word = { text: "Niesamowite.", start: 43, end: 43.9 };
    expect(toSayableWord(word)).toBe(word);
  });

  it("shortens a word timed through a silence to its letters' longest, keeping its start", () => {
    expect(CAPTION_SECONDS_PER_LETTER).toBe(0.15);
    expect(toSayableWord({ text: "Niesamowite.", start: 43, end: 46.76 })).toEqual({ text: "Niesamowite.", start: 43, end: 44.65 });
  });

  it("never cuts a short word below the floor, and counts digits but not punctuation", () => {
    expect(CAPTION_WORD_MIN_CAP_SECONDS).toBe(1);
    expect(toSayableWord({ text: "O,", start: 2, end: 5 })).toEqual({ text: "O,", start: 2, end: 3 });
    expect(toSayableWord({ text: "2026!", start: 0, end: 4 })).toEqual({ text: "2026!", start: 0, end: 1 });
    expect(toSayableWord({ text: "Wow…", start: 1, end: 2 })).toEqual({ text: "Wow…", start: 1, end: 2 });
  });
});

describe("a word the transcript stretched over a silence", () => {
  // A spoken train clip as the owner's draft had it: "Niesamowite." timed 43.0 to 46.76 s through the train's noise.
  const said = [
    { text: "Niesamowite.", start: 43, end: 46.76 },
    { text: "Ale", start: 46.78, end: 47 },
    { text: "blisko.", start: 47.04, end: 47.58 },
  ];

  it.each([{}, { captionStyle: "ribbon" as const }, { captionStyle: undefined }, { captionMinWords: 3 }])("ends its card soon after it and breaks before the next words (%o)", (style) => {
    const chunks = getFootageCaptionChunks({ ...film, ...style }, said);
    expect(chunks.map((chunk) => chunk.words.map((word) => word.text).join(" "))).toEqual(["Niesamowite.", "Ale blisko."]);
    const [first] = getCaptionSpans(chunks, 50);
    expect(first?.end).toBe(45);
  });

  it("keeps the words' text and starts, so a card still lights each word as it is said", () => {
    const chunks = getFootageCaptionChunks(film, said);
    expect(chunks.flatMap((chunk) => chunk.words.map((word) => [word.text, word.start]))).toEqual([
      ["Niesamowite.", 43],
      ["Ale", 46.78],
      ["blisko.", 47.04],
    ]);
  });
});
