import { describe, expect, it } from "vitest";

import {
  BROWSER_BAR_HEIGHT,
  LAYOUTS,
  LAYOUT_NAMES,
  VIDEO_FORMATS,
  cameraPose,
  CAPTION_BREAK_SECONDS,
  balanceCaptionGroups,
  captionChunks,
  isCaptionBreak,
  crossfadeArgs,
  fitScale,
  fitsFrame,
  getCaptionPositionCss,
  getGeometry,
  getLayoutName,
  getTransitionSeconds,
  isDesktopViewport,
  resolveLayout,
  rewindFrames,
  transitionFrames,
  unionRect,
  widePose,
} from "./timeline.js";

/** The phone FIRE_TRACKER records: the poses below are pinned on it. */
const PHONE = getGeometry({ width: 390, height: 844 });

/** A page point (CSS px) after passing through the phone and the camera: a path independent of `cameraPose`. */
function project(point: { x: number; y: number }, pose: { scale: number; x: number; y: number }) {
  const inFrameX = PHONE.screen.left + (640 / 390) * point.x;
  const inFrameY = PHONE.screen.top + (640 / 390) * point.y;
  return { x: pose.scale * inFrameX + pose.x, y: pose.scale * inFrameY + pose.y };
}

describe("cameraPose", () => {
  it.each([1, 1.55])("puts the field's centre on the frame's target point at scale %s", (scale) => {
    const rect = { x: 41, y: 327, w: 308, h: 40 };
    const center = project({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }, cameraPose(PHONE, rect, scale));
    expect(center.x).toBeCloseTo(540, 2);
    expect(center.y).toBeCloseTo(900, 2);
  });

  it("leaves the phone where it stands at scale 1 on the whole screen", () => {
    expect(widePose(PHONE, 1)).toEqual({ scale: 1, x: 0, y: 0 });
  });
});

describe("fitScale", () => {
  it("does not zoom a narrow button beyond the recording's sharpness", () => {
    expect(fitScale(PHONE, { x: 0, y: 0, w: 60, h: 40 })).toBe(1.7);
  });

  it("fills 80% of the frame with an element as wide as the phone", () => {
    // Oracle by hand: the screen is 640 px, 80% of the frame is 864 px -> 864 / 640 = 1.35.
    expect(fitScale(PHONE, { x: 0, y: 0, w: 390, h: 40 })).toBe(1.35);
  });
});

describe("resolveLayout", () => {
  it.each(LAYOUT_NAMES)("returns a fresh copy of the %s table without an override", (name) => {
    const layout = resolveLayout(name, {});
    expect(layout).toEqual(LAYOUTS[name]);
    expect(layout).not.toBe(LAYOUTS[name]);
    expect(layout.endCard.phone.center).not.toBe(LAYOUTS[name].endCard.phone.center);
  });

  it("changes only the caption font size it is given", () => {
    const layout = resolveLayout("16:9", { caption: { fontSize: 44 } });
    expect(layout.caption).toEqual({ top: 700, left: 1100, right: 120, fontSize: 44 });
    expect({ ...layout, caption: LAYOUTS["16:9"].caption }).toEqual(LAYOUTS["16:9"]);
  });

  it("anchors the caption box by its foot when the override gives a bottom edge", () => {
    const layout = resolveLayout("9:16", { caption: { bottom: 420 } });
    expect(layout.caption).toEqual({ top: 1470, bottom: 420, left: 60, right: 60, fontSize: 50 });
    expect(resolveLayout("9:16", {}).caption).not.toHaveProperty("bottom");
  });

  it("moves the end-card phone's centre on one axis and keeps the other and the scale", () => {
    const layout = resolveLayout("9:16", { endCard: { phone: { center: { x: 500 } } } });
    expect(layout.endCard.phone).toEqual({ scale: 0.58, center: { x: 500, y: 640 } });
  });

  it("keeps the table's value for a key set to undefined", () => {
    const layout = resolveLayout("1:1", { persona: { top: undefined, left: 40 }, endCard: { headlineSize: undefined } });
    expect(layout.persona).toEqual({ top: 30, left: 40, right: 0 });
    expect(layout.endCard.headlineSize).toBe(72);
  });

  it("leaves the table unchanged", () => {
    const before = structuredClone(LAYOUTS);
    resolveLayout("9:16", { caption: { top: 1400 }, persona: { right: 20 }, endCard: { top: 1100, phone: { scale: 0.5 } } });
    expect(LAYOUTS).toEqual(before);
  });
});

describe("getCaptionPositionCss", () => {
  it("places the box by its top edge, or by its foot when it has a bottom edge", () => {
    expect(getCaptionPositionCss({ top: 1470, left: 60, right: 60, fontSize: 50 })).toBe("top:1470px");
    expect(getCaptionPositionCss({ top: 1470, bottom: 420, left: 60, right: 60, fontSize: 50 })).toBe("bottom:420px");
  });
});

describe("getGeometry", () => {
  it("lays out the caption, persona and end card from an override", () => {
    const geometry = getGeometry({ width: 390, height: 844 }, "16:9", {
      caption: { top: 760, fontSize: 40 },
      persona: { left: 1000 },
      endCard: { headlineSize: 64, phone: { scale: 0.8 } },
    });
    expect(geometry.caption).toEqual({ top: 760, left: 1100, right: 120, fontSize: 40 });
    expect(geometry.persona).toEqual({ top: 150, left: 1000, right: 120 });
    expect(geometry.endCard).toEqual({ top: 330, left: 1100, right: 120, headlineSize: 64, phone: { scale: 0.8, center: { x: 600, y: 540 } } });
    // The frame and the phone's place do not depend on the override.
    expect(geometry.screen).toEqual(getGeometry({ width: 390, height: 844 }, "16:9").screen);
  });

  it("puts any device's screen 640 px wide at the same place in the 9:16 frame", () => {
    // Oracle by hand: 640 / 412 = 1.5534; 915 × 1.5534 = 1421.4 -> 1421.
    const geometry = getGeometry({ width: 412, height: 915 });
    expect(geometry.frame).toEqual({ width: 1080, height: 1920 });
    expect(geometry.screen).toEqual({ left: 220, top: 214, width: 640 });
    expect(geometry.screenScale).toBeCloseTo(1.5534, 4);
    expect(geometry.screenHeight).toBe(1421);
    expect(widePose(geometry, 1)).toEqual({ scale: 1, x: 0, y: 0 });
  });

  it("keeps FIRE_TRACKER's phone at 1385 px of screen height", () => {
    expect(PHONE.screenHeight).toBe(1385);
  });

  it("narrows the phone to a 900 px tall box in the middle of the 1:1 frame", () => {
    // Oracle by hand: floor(900 × 390 / 844) = 415; left = round(540 - 207.5) = 333;
    // height = round(844 × 415 / 390) = round(898.1) = 898.
    const geometry = getGeometry({ width: 390, height: 844 }, "1:1");
    expect(geometry.format).toBe("1:1");
    expect(geometry.frame).toEqual({ width: 1080, height: 1080 });
    expect(geometry.screen).toEqual({ left: 333, top: 150, width: 415 });
    expect(geometry.screenHeight).toBe(898);
    expect(geometry.cameraTarget).toEqual({ x: 540, y: 480 });
  });

  it("puts the phone on the left of the 16:9 frame and the copy on the right", () => {
    // Oracle by hand: the same 415 px screen, centred on x 600: left = round(392.5) = 393.
    const geometry = getGeometry({ width: 390, height: 844 }, "16:9");
    expect(geometry.frame).toEqual({ width: 1920, height: 1080 });
    expect(geometry.screen).toEqual({ left: 393, top: 90, width: 415 });
    expect(geometry.caption.left).toBeGreaterThan(geometry.screen.left + geometry.screen.width);
    expect(geometry.persona.left).toBe(geometry.caption.left);
    expect(geometry.endCard.left).toBe(geometry.caption.left);
  });

  it("keeps the screen inside every frame, and the 14 px bezel too outside 9:16, for the tallest device the schema accepts", () => {
    for (const viewport of [{ width: 390, height: 844 }, { width: 100, height: 266 }, { width: 800, height: 600 }]) {
      for (const format of VIDEO_FORMATS) {
        const { frame, screen, screenHeight } = getGeometry(viewport, format);
        // 9:16 keeps MK-1's rule: only the screen must fit, the bezel of the tallest phone may cross the edge.
        const bezel = format === "9:16" ? 0 : 14;
        const label = `${format} ${String(viewport.width)}x${String(viewport.height)}`;
        expect(screen.left - bezel, label).toBeGreaterThanOrEqual(0);
        expect(screen.top - bezel, label).toBeGreaterThanOrEqual(0);
        expect(screen.left + screen.width + bezel, label).toBeLessThanOrEqual(frame.width);
        expect(screen.top + screenHeight + bezel, label).toBeLessThanOrEqual(frame.height);
      }
    }
  });

  it("returns a copy of the layout, so a caller cannot change the table", () => {
    const geometry = getGeometry({ width: 390, height: 844 }, "16:9");
    geometry.endCard.phone.center.x = 0;
    expect(getGeometry({ width: 390, height: 844 }, "16:9").endCard.phone.center.x).toBe(600);
  });
});

describe("the desktop layout", () => {
  const DESKTOP = getGeometry({ width: 1280, height: 800 }, "desktop");

  it("puts a 1280×800 page in a browser window across the 16:9 frame", () => {
    // Oracle by hand: min(1600, floor(840 × 1280 / 800)) = 1344; scale 1344 / 1280 = 1.05;
    // left = round(960 - 672) = 288; height = round(800 × 1.05) = 840.
    expect(DESKTOP.layout).toBe("desktop");
    expect(DESKTOP.format).toBe("16:9");
    expect(DESKTOP.window).toBe("browser");
    expect(DESKTOP.frame).toEqual({ width: 1920, height: 1080 });
    expect(DESKTOP.screen).toEqual({ left: 288, top: 180, width: 1344 });
    expect(DESKTOP.screenScale).toBe(1.05);
    expect(DESKTOP.screenHeight).toBe(840);
  });

  it("keeps the window and its bar inside the frame, below the persona card, for any desktop viewport", () => {
    for (const viewport of [{ width: 1280, height: 800 }, { width: 1024, height: 1024 }, { width: 2000, height: 600 }, { width: 1440, height: 900 }]) {
      const { frame, screen, screenHeight, persona } = getGeometry(viewport, "desktop");
      const label = `${String(viewport.width)}x${String(viewport.height)}`;
      expect(screen.left, label).toBeGreaterThanOrEqual(0);
      expect(screen.left + screen.width, label).toBeLessThanOrEqual(frame.width);
      // The persona card is up to about 110 px tall: two lines of text (34 px and 25 px at line-height 1.2-1.3, a 2 px
      // gap), 14 px of padding above and below and a 1 px border.
      expect(screen.top - BROWSER_BAR_HEIGHT, label).toBeGreaterThanOrEqual(persona.top + 110);
      expect(screen.top + screenHeight, label).toBeLessThanOrEqual(frame.height);
    }
  });

  it("zooms a wide desktop element less than the same element on a phone", () => {
    // Oracle by hand: 80% of 1920 = 1536; 1536 / (1.05 × 1000) = 1.463 -> 1.463.
    expect(fitScale(DESKTOP, { x: 0, y: 0, w: 1000, h: 40 })).toBe(1.463);
    expect(fitScale(DESKTOP, { x: 0, y: 0, w: 60, h: 40 })).toBe(1.7);
  });

  it("leaves the window where it stands at scale 1 on the whole screen", () => {
    expect(widePose(DESKTOP, 1)).toEqual({ scale: 1, x: 0, y: 0 });
  });

  it("frames phone layouts with a phone", () => {
    for (const format of VIDEO_FORMATS) expect(getGeometry({ width: 390, height: 844 }, format).window).toBe("phone");
  });
});

describe("getLayoutName", () => {
  it("picks the desktop layout for a desktop device", () => {
    expect(getLayoutName("16:9", "desktop")).toBe("desktop");
  });

  it.each(VIDEO_FORMATS)("picks the %s layout for a phone", (format) => {
    expect(getLayoutName(format, "phone")).toBe(format);
  });
});

describe("isDesktopViewport", () => {
  it.each([
    [1280, 800, true],
    [1024, 1024, true],
    [1023, 700, false],
    [1280, 1281, false],
    [800, 1280, false],
  ])("judges %s×%s as desktop: %s", (width, height, expected) => {
    expect(isDesktopViewport({ width, height })).toBe(expected);
  });
});

describe("widePose", () => {
  it("leaves the phone where the 16:9 layout puts it, left of the copy", () => {
    expect(widePose(getGeometry({ width: 390, height: 844 }, "16:9"), 1)).toEqual({ scale: 1, x: 0, y: 0 });
  });
});

describe("fitsFrame", () => {
  it("accepts a phone and refuses a screen taller than the frame below its top edge", () => {
    // Oracle by hand: 214 + 640 × 2.66 = 1916 fits; 214 + 640 × 2.7 = 1942 does not.
    expect(fitsFrame({ width: 100, height: 266 })).toBe(true);
    expect(fitsFrame({ width: 100, height: 270 })).toBe(false);
  });
});

describe("unionRect", () => {
  it("encloses a label and a value in one rectangle", () => {
    expect(unionRect([{ x: 10, y: 20, w: 100, h: 10 }, { x: 5, y: 40, w: 50, h: 30 }])).toEqual({ x: 5, y: 20, w: 105, h: 50 });
  });

  it("refuses an empty list", () => {
    expect(() => unionRect([])).toThrow(/empty list/);
  });
});

describe("captionChunks", () => {
  const word = (text: string, start: number) => ({ text, start, end: start + 0.3 });

  it("breaks after four words", () => {
    const words = ["a", "b", "c", "d", "e"].map((t, i) => word(t, i));
    expect(captionChunks(words).map((c) => c.words.map((w) => w.text).join(" "))).toEqual(["a b c d", "e"]);
  });

  it("breaks after a comma and a full stop before reaching the limit", () => {
    const words = [word("March,", 0), word("year.", 1), word("Next", 2)];
    expect(captionChunks(words).map((c) => c.words.length)).toEqual([1, 1, 1]);
  });

  it("lasts from the first to the last word of the chunk", () => {
    const [chunk] = captionChunks([word("One", 1), word("two", 2)]);
    expect([chunk?.start, chunk?.end]).toEqual([1, 2.3]);
  });

  it("returns no chunk for no words", () => {
    expect(captionChunks([])).toEqual([]);
  });

  it("joins a sentence's one-word tail to the card before it when minWords is 2", () => {
    const words = [word("Travelling", 0), word("there", 1), word("and", 2), word("so", 3), word("on.", 4)];
    const texts = (chunks: { words: { text: string }[] }[]) => chunks.map((c) => c.words.map((w) => w.text).join(" "));
    expect(texts(captionChunks(words))).toEqual(["Travelling there and so", "on."]);
    expect(texts(captionChunks(words, { minWords: 2 }))).toEqual(["Travelling there and so on."]);
  });

  it("moves a word over from the card before when the join would not fit the width", () => {
    const words = [word("Travelling", 0), word("there", 1), word("and", 2), word("so", 3), word("on.", 4)];
    const chunks = captionChunks(words, { minWords: 2, maxCharacters: 20 });
    expect(chunks.map((c) => c.words.map((w) => w.text).join(" "))).toEqual(["Travelling there and", "so on."]);
    expect([chunks[1]?.start, chunks[1]?.end]).toEqual([3, 4.3]);
  });

  const texts = (chunks: { words: { text: string }[] }[]) => chunks.map((c) => c.words.map((w) => w.text).join(" "));
  const keeps = (word: { text: string }) => ["a", "the", "w", "z"].includes(word.text) || /^\d+$/.test(word.text);

  it("takes a number as the word limit, as before", () => {
    const words = ["a", "b", "c"].map((t, i) => word(t, i));
    expect(texts(captionChunks(words, 2))).toEqual(["a b", "c"]);
    expect(texts(captionChunks(words, { maxWords: 2 }))).toEqual(["a b", "c"]);
  });

  it("hands a kept word at the limit to the next chunk", () => {
    const words = ["We", "sat", "by", "a", "big", "fire"].map((t, i) => word(t, i));
    expect(texts(captionChunks(words, { keepsWithNext: keeps }))).toEqual(["We sat by", "a big fire"]);
    expect(texts(captionChunks(words))).toEqual(["We sat by a", "big fire"]);
  });

  it("keeps a number with its unit and a chain of kept words with the word after them", () => {
    expect(texts(captionChunks(["It", "costs", "50", "PLN"].map((t, i) => word(t, i)), { maxWords: 3, keepsWithNext: keeps }))).toEqual(["It costs", "50 PLN"]);
    expect(texts(captionChunks(["a", "b", "w", "z", "c"].map((t, i) => word(t, i)), { keepsWithNext: keeps }))).toEqual(["a b", "w z c"]);
  });

  it("ends a chunk at a silence over a second, even after a kept word, and not at one of exactly a second", () => {
    // Each word lasts 0.3 s: "to" ends at 1.3 s.
    expect(texts(captionChunks([word("go", 0), word("to", 1), word("Hanoi", 2.31)], { keepsWithNext: keeps }))).toEqual(["go to", "Hanoi"]);
    expect(texts(captionChunks([word("go", 0), word("the", 1), word("Hanoi", 2.3)], { keepsWithNext: keeps }))).toEqual(["go the Hanoi"]);
    expect(texts(captionChunks([word("go", 0), word("to", 1), word("Hanoi", 15)]))).toEqual(["go to", "Hanoi"]);
  });

  it("never evens out a short chunk across a silence over a second", () => {
    expect(texts(captionChunks([word("We", 0), word("went", 1), word("there", 2), word("yes", 4)], { minWords: 2 }))).toEqual(["We went there", "yes"]);
    expect(texts(captionChunks([word("yes", 0), word("we", 1.4), word("went", 2), word("there", 3)], { minWords: 2 }))).toEqual(["yes", "we went there"]);
    expect(texts(captionChunks([word("yes", 0), word("we", 1.3), word("went", 2), word("there", 3)], { minWords: 2 }))).toEqual(["yes we went there"]);
  });

  it("ends a chunk of kept words only, and a kept word with punctuation, where they would end", () => {
    expect(texts(captionChunks(["w", "z", "a", "the", "b"].map((t, i) => word(t, i)), { keepsWithNext: keeps }))).toEqual(["w z a the", "b"]);
    expect(texts(captionChunks([word("a", 0), word("o,", 1), word("b", 2)], { keepsWithNext: (w) => w.text.startsWith("o") }))).toEqual(["a o,", "b"]);
  });
});

describe("rewindFrames", () => {
  it("gives 24 frames from the opening frame back to the scene's start, both ends included", () => {
    const frames = rewindFrames(6, 582);
    expect(frames).toHaveLength(24);
    expect([frames[0], frames[23]]).toEqual([582, 6]);
    // Step by hand: (582 - 6) / 23 ≈ 25.04.
    expect(frames[1]).toBe(557);
  });

  it("repeats frames on a short span but keeps the clip at 24 frames", () => {
    const frames = rewindFrames(10, 15);
    expect(frames).toHaveLength(24);
    expect(new Set(frames)).toEqual(new Set([15, 14, 13, 12, 11, 10]));
  });

  it("refuses an opening frame before the start of the scene", () => {
    expect(() => rewindFrames(100, 50)).toThrow(/before the start/);
  });
});

describe("transitionFrames", () => {
  it("fades from the opening frame straight to the scene's first frame", () => {
    expect(transitionFrames("fade", 6, 582)).toEqual([582, 6]);
  });

  it("rewinds through five key frames, not one screen per video frame", () => {
    // Step by hand: (582 - 6) / 4 = 144.
    expect(transitionFrames("rewind", 6, 582)).toEqual([582, 438, 294, 150, 6]);
  });

  it("has no frames for a cut", () => {
    expect(transitionFrames("cut", 6, 582)).toEqual([]);
  });

  it("refuses an opening frame before the start of the scene", () => {
    expect(() => transitionFrames("fade", 100, 50)).toThrow(/before the start/);
  });
});

describe("getTransitionSeconds", () => {
  it("lasts 0.8 s for a fade or a rewind and nothing for a cut", () => {
    expect([getTransitionSeconds("fade"), getTransitionSeconds("rewind"), getTransitionSeconds("cut")]).toEqual([0.8, 0.8, 0]);
  });
});

describe("crossfadeArgs", () => {
  it("cross-fades two stills over the whole clip", () => {
    const args = crossfadeArgs({ inputs: ["a.jpg", "b.jpg"], fps: 30, seconds: 0.8, output: "t.mp4" });
    expect(args).toEqual([
      "-loop", "1", "-framerate", "30", "-t", "0.8", "-i", "a.jpg",
      "-loop", "1", "-framerate", "30", "-t", "0.8", "-i", "b.jpg",
      "-filter_complex", "[0:v][1:v]xfade=transition=fade:duration=0.8:offset=0,format=yuv420p[v1]",
      "-map", "[v1]", "-t", "0.8", "-r", "30", "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", "t.mp4",
    ]);
  });

  it("chains five stills with 0.2 s dissolves into 0.8 s", () => {
    // Each still 0.32 s: 5 × 0.32 - 4 × 0.2 = 0.8; the k-th dissolve starts at (k + 1) × 0.12.
    const args = crossfadeArgs({ inputs: ["0", "1", "2", "3", "4"], fps: 30, seconds: 0.8, output: "t.mp4" });
    expect(args.filter((arg) => arg === "0.32")).toHaveLength(5);
    expect(args[args.indexOf("-filter_complex") + 1]).toBe(
      "[0:v][1:v]xfade=transition=fade:duration=0.2:offset=0.12[v1];" +
        "[v1][2:v]xfade=transition=fade:duration=0.2:offset=0.24[v2];" +
        "[v2][3:v]xfade=transition=fade:duration=0.2:offset=0.36[v3];" +
        "[v3][4:v]xfade=transition=fade:duration=0.2:offset=0.48,format=yuv420p[v4]",
    );
  });

  it("refuses fewer than two stills", () => {
    expect(() => crossfadeArgs({ inputs: ["a.jpg"], fps: 30, seconds: 0.8, output: "t.mp4" })).toThrow(/two stills/);
  });
});

describe("balanceCaptionGroups", () => {
  const word = (text: string, start: number) => ({ text, start, end: start + 0.3 });
  // One word a second, the groups one after another: pauses of 0.7 s, never a silence (`isCaptionBreak`).
  const groupsOf = (...texts: string[][]) => {
    let at = 0;
    return texts.map((group) => group.map((text) => word(text, at++)));
  };
  const texts = (groups: { text: string }[][]) => groups.map((group) => group.map((w) => w.text).join(" "));

  it("leaves the groups as they are with minWords 1", () => {
    const groups = groupsOf(["mate,"], ["ten,"]);
    const balanced = balanceCaptionGroups(groups, { minWords: 1, maxWords: 4 });
    expect(texts(balanced)).toEqual(["mate,", "ten,"]);
    expect(balanced[0]).not.toBe(groups[0]);
  });

  it("joins a one-word group to the group before it up to maxWords plus one", () => {
    expect(texts(balanceCaptionGroups(groupsOf(["a", "b", "c", "d"], ["e."]), { minWords: 2, maxWords: 4 }))).toEqual(["a b c d e."]);
    expect(texts(balanceCaptionGroups(groupsOf(["a", "b", "c", "d", "e"], ["f."]), { minWords: 2, maxWords: 4 }))).toEqual(["a b c d", "e f."]);
  });

  it("moves words over only while the group before keeps minWords", () => {
    expect(texts(balanceCaptionGroups(groupsOf(["one", "two"], ["three."]), { minWords: 2, maxWords: 4, maxCharacters: 8 }))).toEqual(["one two", "three."]);
    expect(texts(balanceCaptionGroups(groupsOf(["one", "two", "four"], ["five."]), { minWords: 2, maxWords: 4, maxCharacters: 12 }))).toEqual(["one two", "four five."]);
  });

  it("evens out a short first group with the group after it", () => {
    expect(texts(balanceCaptionGroups(groupsOf(["Mate,"], ["to", "is", "to."]), { minWords: 2, maxWords: 4 }))).toEqual(["Mate, to is to."]);
    expect(texts(balanceCaptionGroups(groupsOf(["Mate,"], ["to", "is", "to."]), { minWords: 2, maxWords: 4, maxCharacters: 12 }))).toEqual(["Mate, to", "is to."]);
    expect(texts(balanceCaptionGroups(groupsOf(["Mate,"], ["to", "to."]), { minWords: 2, maxWords: 4, maxCharacters: 10 }))).toEqual(["Mate,", "to to."]);
  });

  it("neither joins nor moves words across a silence over a second", () => {
    const [first, second] = groupsOf(["a", "b", "c"], ["d."]);
    const late = (group: { text: string; start: number; end: number }[]) => group.map((w) => ({ ...w, start: w.start + 10, end: w.end + 10 }));
    expect(texts(balanceCaptionGroups([first ?? [], late(second ?? [])], { minWords: 2, maxWords: 4 }))).toEqual(["a b c", "d."]);
    expect(texts(balanceCaptionGroups([first ?? [], late(second ?? [])], { minWords: 2, maxWords: 4, maxCharacters: 4 }))).toEqual(["a b c", "d."]);
    const [lone, rest] = groupsOf(["Mate,"], ["to", "is", "to."]);
    expect(texts(balanceCaptionGroups([lone ?? [], late(rest ?? [])], { minWords: 2, maxWords: 4 }))).toEqual(["Mate,", "to is to."]);
    expect(texts(balanceCaptionGroups([lone ?? [], late(rest ?? [])], { minWords: 2, maxWords: 4, maxCharacters: 12 }))).toEqual(["Mate,", "to is to."]);
  });

  it("knows a silence from a pause by the gap between the words", () => {
    expect(isCaptionBreak(word("a", 0), word("b", 1.31))).toBe(true);
    expect(isCaptionBreak(word("a", 0), word("b", 1.3))).toBe(false);
    expect(CAPTION_BREAK_SECONDS).toBe(1);
  });

  it("keeps a text shorter than minWords and handles no groups", () => {
    expect(texts(balanceCaptionGroups(groupsOf(["Yes."]), { minWords: 2, maxWords: 4 }))).toEqual(["Yes."]);
    expect(balanceCaptionGroups([], { minWords: 2, maxWords: 4 })).toEqual([]);
    expect(texts(balanceCaptionGroups(groupsOf(["a", "b"], ["c", "d"]), { minWords: 2, maxWords: 4 }))).toEqual(["a b", "c d"]);
  });
});
