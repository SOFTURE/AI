import { describe, expect, it } from "vitest";

import { findVoiceBreaks, planVoicePictures, VOICE_PICTURE_PACE, type VoiceBreak, type VoicePictureShot, type VoiceWord } from "./voice-pictures.js";

/** Words of `seconds` each from `start`, a 0.1 s gap between them, a longer one after a word ending in `|`. */
function speak(text: string, start = 0, seconds = 0.4): VoiceWord[] {
  const words: VoiceWord[] = [];
  let at = start;
  for (const raw of text.split(" ")) {
    const isPause = raw.endsWith("|");
    words.push({ text: raw.replaceAll("|", ""), start: at, end: at + seconds });
    at += seconds + (isPause ? 0.5 : 0.1);
  }
  return words;
}

const strengthsAt = (breaks: readonly VoiceBreak[]): string[] => breaks.map((point) => `${point.at.toFixed(2)}:${point.strength}`);

describe("findVoiceBreaks", () => {
  it("reads a sentence end, a comma, a pause and a plain word edge", () => {
    const words = speak("We landed. At four, the airport| slept quietly");
    expect(strengthsAt(findVoiceBreaks(words))).toEqual(["0.45:word", "0.95:sentence", "1.45:word", "1.95:phrase", "2.45:word", "3.15:phrase", "3.85:word"]);
  });

  it("takes a closing quote or bracket after the mark, and a dash as a phrase end", () => {
    const words = [
      { text: "said,”", start: 0, end: 0.3 },
      { text: "then—", start: 0.4, end: 0.7 },
      { text: "go!)", start: 0.8, end: 1.1 },
      { text: "now", start: 1.2, end: 1.5 },
    ];
    expect(findVoiceBreaks(words).map((point) => point.strength)).toEqual(["phrase", "phrase", "sentence"]);
  });

  it("puts a break between touching words on their edge and honours another pause length", () => {
    expect(findVoiceBreaks([{ text: "a", start: 0, end: 0.5 }, { text: "b", start: 0.4, end: 0.8 }])).toEqual([{ at: 0.5, strength: "word" }]);
    expect(findVoiceBreaks(speak("a b"), { minGapSeconds: 0.1 })).toEqual([{ at: 0.45, strength: "phrase" }]);
    expect(findVoiceBreaks([])).toEqual([]);
  });
});

const clip = (id: string, seconds = 20) => ({ id, seconds });

function expectWholeStretch(shots: readonly VoicePictureShot[], from: number, to: number): void {
  expect(shots[0]?.from).toBe(from);
  expect(shots.at(-1)?.to).toBe(to);
  shots.slice(1).forEach((shot, index) => {
    expect(shot.from).toBe(shots[index]?.to);
  });
}

describe("planVoicePictures", () => {
  it("changes the shot of a two-clip sentence on its comma, not at the even share", () => {
    const words = speak("We left early in the morning, and the bus was late again");
    const breaks = findVoiceBreaks(words);
    const end = words.at(-1)?.end ?? 0;
    const shots = planVoicePictures({ stretches: [{ from: 0, to: end, clips: ["c1", "c2"] }], breaks, clips: [clip("c1"), clip("c2")] });
    expect(shots.map((shot) => [shot.clip, shot.from, shot.to, shot.startsOn])).toEqual([
      ["c1", 0, 2.95, "stretch"],
      ["c2", 2.95, end, "phrase"],
    ]);
  });

  it("shows three clips over a long sentence only on phrase breaks, each at least the shortest shot", () => {
    const words = speak("First the market, then the temple on the hill| and at last the beach, where we stayed until dark");
    const breaks = findVoiceBreaks(words);
    const end = words.at(-1)?.end ?? 0;
    const strong = new Set(breaks.filter((point) => point.strength !== "word").map((point) => point.at));
    const shots = planVoicePictures({ stretches: [{ from: 0, to: end, clips: ["c1", "c2", "c3"] }], breaks, clips: [clip("c1"), clip("c2"), clip("c3")] });
    expect(shots.map((shot) => shot.clip)).toEqual(["c1", "c2", "c3"]);
    expectWholeStretch(shots, 0, end);
    for (const shot of shots.slice(1)) expect(strong.has(shot.from)).toBe(true);
    for (const shot of shots) expect(shot.to - shot.from).toBeGreaterThanOrEqual(VOICE_PICTURE_PACE.minShotSeconds);
  });

  it("falls back to a word's edge when no phrase break fits the footage", () => {
    const words = speak("one two three four five six seven eight");
    const breaks = findVoiceBreaks(words);
    const shots = planVoicePictures({ stretches: [{ from: 0, to: 3.9, clips: ["c1", "c2"] }], breaks, clips: [clip("c1"), clip("c2")] });
    expect(shots.map((shot) => [shot.from, shot.to, shot.startsOn])).toEqual([
      [0, 1.95, "stretch"],
      [1.95, 3.9, "word"],
    ]);
  });

  it("keeps a shot within its clip's footage, less the margin", () => {
    const words = speak("a b c d e f g h, i j k l m n o p");
    const breaks = findVoiceBreaks(words);
    const end = words.at(-1)?.end ?? 0;
    const shots = planVoicePictures({ stretches: [{ from: 0, to: end, clips: ["c1", "c2"] }], breaks, clips: [clip("c1", 2.2), clip("c2")], marginSeconds: 0.05 });
    expect(shots[0]?.to).toBeLessThanOrEqual(2.15);
    expect(shots[0]?.start).toBe(0);
    expectWholeStretch(shots, 0, end);
  });

  it("holds one clip over a whole long sentence", () => {
    const shots = planVoicePictures({ stretches: [{ from: 1, to: 9, clips: ["c1"] }], breaks: [{ at: 5, strength: "phrase" }], clips: [clip("c1", 12)] });
    expect(shots).toEqual([{ clip: "c1", start: 2, from: 1, to: 9, startsOn: "stretch" }]);
  });

  it("shows fewer clips than a short sentence names, and one shot under the shortest when the stretch is shorter", () => {
    const short = planVoicePictures({ stretches: [{ from: 0, to: 2.4, clips: ["c1", "c2", "c3"] }], breaks: [{ at: 1.2, strength: "phrase" }], clips: [clip("c1"), clip("c2"), clip("c3")] });
    expect(short.map((shot) => [shot.clip, shot.from, shot.to])).toEqual([["c1", 0, 2.4]]);
    const tiny = planVoicePictures({ stretches: [{ from: 0, to: 0.8, clips: ["c1"] }], breaks: [], clips: [clip("c1")] });
    expect(tiny.map((shot) => [shot.from, shot.to])).toEqual([[0, 0.8]]);
  });

  it("drops a clip whose footage cannot fit a phrase-cut plan and keeps the rest", () => {
    // Two clips of 1.6 s and a 5 s stretch with a break at 2.5 s: both together hold 3.2 s, so they play in turn.
    const shots = planVoicePictures({ stretches: [{ from: 0, to: 5, clips: ["c1", "c2"] }], breaks: [{ at: 1.5, strength: "phrase" }, { at: 3, strength: "phrase" }, { at: 4.5, strength: "phrase" }], clips: [clip("c1", 1.6), clip("c2", 1.6)] });
    expect(shots.map((shot) => [shot.clip, shot.from, shot.to, shot.startsOn])).toEqual([
      ["c1", 0, 1.5, "stretch"],
      ["c2", 1.5, 3, "phrase"],
      ["c1", 3, 4.5, "phrase"],
      ["c2", 4.5, 5, "phrase"],
    ]);
  });

  it("cuts where the footage ends when no break is near, and leaves the last shot long enough to keep", () => {
    const shots = planVoicePictures({ stretches: [{ from: 0, to: 3, clips: ["c1", "c2"] }], breaks: [], clips: [clip("c1", 1), clip("c2", 2.8)] });
    expect(shots.map((shot) => [shot.clip, shot.from, shot.to, shot.startsOn])).toEqual([
      ["c1", 0, 1, "stretch"],
      ["c2", 1, 3, "none"],
    ]);
    const tail = planVoicePictures({ stretches: [{ from: 0, to: 2, clips: ["c1"] }], breaks: [], clips: [clip("c1", 1.8)] });
    expect(tail.map((shot) => [shot.from, shot.to, shot.startsOn])).toEqual([
      [0, 1.7, "stretch"],
      [1.7, 2, "none"],
    ]);
  });

  it("takes each shot from its clip's steadiest window, clear of an earlier shot of the clip", () => {
    const motion = { stepSeconds: 0.5, values: [9, 9, 9, 9, 1, 1, 1, 1, 1, 1, 9, 9] };
    const shots = planVoicePictures({
      stretches: [
        { from: 0, to: 2, clips: ["c1"] },
        { from: 2, to: 4, clips: ["c1"] },
      ],
      breaks: [],
      clips: [{ id: "c1", seconds: 6, motion }],
    });
    expect(shots.map((shot) => shot.start)).toEqual([2, 4]);
  });

  it("skips a clip too short for any shot and refuses a stretch without one", () => {
    const shots = planVoicePictures({ stretches: [{ from: 0, to: 2, clips: ["c9", "c1"] }], breaks: [], clips: [clip("c9", 0.2), clip("c1")] });
    expect(shots.map((shot) => shot.clip)).toEqual(["c1"]);
    expect(() => planVoicePictures({ stretches: [{ from: 0, to: 2, clips: ["c9", "cx"] }], breaks: [], clips: [clip("c9", 0.2)] })).toThrow("no clip of the stretch 0-2 s holds a shot (c9, cx)");
  });

  it("follows another pace", () => {
    const breaks = [1, 2, 3, 4, 5].map((at) => ({ at, strength: "phrase" as const }));
    const shots = planVoicePictures({ stretches: [{ from: 0, to: 6, clips: ["c1", "c2", "c3", "c4", "c5", "c6"] }], breaks, clips: ["c1", "c2", "c3", "c4", "c5", "c6"].map((id) => clip(id)), pace: { minShotSeconds: 1, shotSeconds: 1, maxShotSeconds: 2 } });
    expect(shots).toHaveLength(6);
  });
});
