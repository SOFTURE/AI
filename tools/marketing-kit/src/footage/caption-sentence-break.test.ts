import { describe, expect, it } from "vitest";

import { LAYOUTS, balanceCaptionGroups, captionChunks, isCaptionGroupBreak, isSentenceBreak } from "../compose/timeline.js";
import type { TimedWord } from "../voice/voiceover.js";
import { getFootageCaptionChunks, getFootageCaptionLayout, phraseChunks } from "./captions.js";
import { buildFootageDraftCaptions } from "./draft.js";
import { remapWords, type Edl } from "./edl.js";
import { DEFAULT_TRANSITIONS, type FootageFilm } from "./film.js";

/** One word every 0.4 s from `from`, each 0.3 s long: pauses of 0.1 s, never a silence. */
function sentence(id: string | undefined, texts: readonly string[], from: number): TimedWord[] {
  const at = (seconds: number): number => Math.round(seconds * 1000) / 1000;
  return texts.map((text, index) => ({ text, start: at(from + index * 0.4), end: at(from + index * 0.4 + 0.3), ...(id === undefined ? {} : { sentence: id }) }));
}

/** Three sentences of 5, 2 and 7 words, back to back. */
const SENTENCES: TimedWord[] = [
  ...sentence("s1", ["one", "two", "three", "four", "five."], 0),
  ...sentence("s2", ["six", "seven."], 2),
  ...sentence("s3", ["a", "b", "c", "d", "e", "f", "g."], 2.8),
];

const texts = (chunks: readonly { words: readonly TimedWord[] }[]): string[] => chunks.map((chunk) => chunk.words.map((word) => word.text).join(" "));

describe("isSentenceBreak", () => {
  it("breaks after a word ending a sentence, a closing quote or bracket after it allowed", () => {
    for (const text of ["end.", "end?", "end!", "end…", 'end."', "end!)", "end.”", "end?»"]) expect(isSentenceBreak({ text, start: 0, end: 0.3 }, { text: "Next", start: 0.4, end: 0.7 })).toBe(true);
  });

  it("does not break after a comma, a colon or a plain word", () => {
    for (const text of ["end,", "end:", "end;", "end"]) expect(isSentenceBreak({ text, start: 0, end: 0.3 }, { text: "next", start: 0.4, end: 0.7 })).toBe(false);
  });

  it("breaks between two sentence ids and never by an id on one side only", () => {
    const word = (sentenceId?: string): TimedWord => ({ text: "word", start: 0, end: 0.3, ...(sentenceId === undefined ? {} : { sentence: sentenceId }) });
    expect(isSentenceBreak(word("s1"), word("s2"))).toBe(true);
    expect(isSentenceBreak(word("s1"), word("s1"))).toBe(false);
    expect(isSentenceBreak(word("s1"), word())).toBe(false);
    expect(isSentenceBreak(word(), word("s2"))).toBe(false);
  });

  it("joins a silence and a sentence break only when asked", () => {
    const end = { text: "end.", start: 0, end: 0.3 };
    const next = { text: "Next", start: 0.4, end: 0.7 };
    expect(isCaptionGroupBreak(end, next, true)).toBe(true);
    expect(isCaptionGroupBreak(end, next, false)).toBe(false);
    expect(isCaptionGroupBreak({ text: "a", start: 0, end: 0.3 }, { text: "b", start: 1.4, end: 1.7 }, false)).toBe(true);
  });
});

describe("captionChunks with breakOnSentence", () => {
  it("cuts sentences of 5, 2 and 7 words at 4 words a card into 5 | 2 | 4 + 3", () => {
    const chunks = captionChunks(SENTENCES, { maxWords: 4, minWords: 2, breakOnSentence: true });
    expect(texts(chunks)).toEqual(["one two three four five.", "six seven.", "a b c d", "e f g."]);
    expect(chunks.map((chunk) => [chunk.start, chunk.end])).toEqual([
      [0, 1.9],
      [2, 2.7],
      [2.8, 4.3],
      [4.4, 5.5],
    ]);
  });

  it("evens a sentence's lone last word out inside its sentence when the join does not fit", () => {
    expect(texts(captionChunks(SENTENCES, { maxWords: 4, minWords: 2, maxCharacters: 20, breakOnSentence: true }))).toEqual(["one two three", "four five.", "six seven.", "a b c d", "e f g."]);
  });

  it("starts a new card at a new sentence id without a full stop, as a cut between two clips leaves it", () => {
    const words = [...sentence("s1", ["standard", "european"], 0), ...sentence("s9", ["After", "buying", "tickets", "we"], 0.8)];
    expect(texts(captionChunks(words, { maxWords: 4, minWords: 2, breakOnSentence: true }))).toEqual(["standard european", "After buying tickets we"]);
    expect(texts(captionChunks(words, { maxWords: 4, minWords: 2 }))).toEqual(["standard european After buying", "tickets we"]);
  });

  it("keeps a one-word sentence on its own card rather than joining it to another sentence", () => {
    const words = [...sentence("s1", ["one", "two", "three."], 0), ...sentence("s2", ["Yes."], 1.2), ...sentence("s3", ["four", "five."], 1.6)];
    expect(texts(captionChunks(words, { maxWords: 4, minWords: 2, breakOnSentence: true }))).toEqual(["one two three.", "Yes.", "four five."]);
    expect(texts(captionChunks(words, { maxWords: 4, minWords: 2 }))).toEqual(["one two three. Yes.", "four five."]);
  });

  it("cuts full-stopped sentences into the same cards without the option", () => {
    expect(texts(captionChunks(SENTENCES, { maxWords: 4, minWords: 2 }))).toEqual(["one two three four five.", "six seven.", "a b c d", "e f g."]);
  });

  it("handles no words", () => {
    expect(captionChunks([], { maxWords: 4, minWords: 2, breakOnSentence: true })).toEqual([]);
  });
});

describe("balanceCaptionGroups with breakOnSentence", () => {
  const groups = (...parts: TimedWord[][]) => parts;

  it("neither joins nor moves words into a group of another sentence", () => {
    const before = sentence("s1", ["a", "b", "c."], 0);
    const lone = sentence("s2", ["d"], 1.2);
    expect(balanceCaptionGroups(groups(before, lone), { minWords: 2, maxWords: 4, breakOnSentence: true }).map((group) => group.length)).toEqual([3, 1]);
    expect(balanceCaptionGroups(groups(before, lone), { minWords: 2, maxWords: 4, maxCharacters: 4, breakOnSentence: true }).map((group) => group.length)).toEqual([3, 1]);
    expect(balanceCaptionGroups(groups(before, lone), { minWords: 2, maxWords: 4 }).map((group) => group.length)).toEqual([4]);
  });

  it("evens a short first group out only with its own sentence", () => {
    const first = sentence("s1", ["Mate."], 0);
    const rest = sentence("s2", ["to", "is", "to."], 0.4);
    expect(balanceCaptionGroups(groups(first, rest), { minWords: 2, maxWords: 4, breakOnSentence: true }).map((group) => group.length)).toEqual([1, 3]);
    expect(balanceCaptionGroups(groups(first, rest), { minWords: 2, maxWords: 4, maxCharacters: 12, breakOnSentence: true }).map((group) => group.length)).toEqual([1, 3]);
    expect(balanceCaptionGroups(groups(first, rest), { minWords: 2, maxWords: 4 }).map((group) => group.length)).toEqual([4]);
  });
});

describe("phraseChunks with breakOnSentence", () => {
  it("never joins a lone word to the phrase of another sentence", () => {
    const words = [...sentence("s1", ["one", "two", "three."], 0), ...sentence("s2", ["Yes"], 1.2), ...sentence("s3", ["four", "five."], 1.6)];
    expect(texts(phraseChunks(words, { breakOnSentence: true }))).toEqual(["one two three.", "Yes", "four five."]);
    expect(texts(phraseChunks(words))).toEqual(["one two three.", "Yes four five."]);
  });

  it("ends a phrase at a new sentence id and keeps a lone last word of its own sentence", () => {
    const words = [...sentence("s1", ["a", "b", "c", "d", "e"], 0), ...sentence("s2", ["f", "g"], 2)];
    expect(texts(phraseChunks(words, { maxWords: 4, minWords: 2, breakOnSentence: true }))).toEqual(["a b c d e", "f g"]);
    expect(texts(phraseChunks(words, { maxWords: 4, minWords: 2 }))).toEqual(["a b c d", "e f g"]);
  });
});

const film: FootageFilm = {
  id: "street",
  title: "Street",
  format: "9:16",
  language: "en",
  clips: [],
  isolateVoice: false,
  cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
  transitions: DEFAULT_TRANSITIONS,
  music: { source: { kind: "none" }, volume: 0.35, duckedVolume: 0.1 },
  captions: true,
  captionStyle: "highlight",
  captionMaxWords: 4,
  captionMinWords: 2,
  captionKeepWithNext: [],
  endCard: null,
};

/** Two clips cut together: the first clip's sentence loses its full stop, the second clip's sentence follows at once. */
const edl: Edl = {
  version: 2,
  film: "street",
  segments: [
    { id: "g1", clip: "talk", start: 0, end: 2.05, transition: "cut", motion: "none" },
    { id: "g2", clip: "walk", start: 0, end: 1.6, transition: "cut", motion: "none" },
  ],
};
const clipWords: Record<string, TimedWord[]> = {
  talk: sentence("t1", ["I", "would", "say", "quite", "standard", "european."], 0),
  walk: sentence("w1", ["After", "buying", "tickets", "we", "go."], 0),
};

describe("a film with captionBreakOnSentence", () => {
  it("keeps each word's sentence through the cut", () => {
    const words = remapWords(edl, clipWords, []);
    expect(words.map((word) => `${word.text}/${word.sentence ?? "-"}`)).toEqual(["I/t1", "would/t1", "say/t1", "quite/t1", "standard/t1", "After/w1", "buying/w1", "tickets/w1", "we/w1"]);
  });

  it("starts the next clip's sentence on a new card in the render's and the draft's cards", () => {
    const words = remapWords(edl, clipWords, []);
    expect(texts(getFootageCaptionChunks({ ...film, captionBreakOnSentence: true }, words))).toEqual(["I would say quite standard", "After buying tickets we"]);
    expect(texts(getFootageCaptionChunks({ ...film, captionBreakOnSentence: false }, words))).toEqual(texts(getFootageCaptionChunks(film, words)));
    const ass = buildFootageDraftCaptions({ film: { ...film, captionBreakOnSentence: true }, edl, words, caption: getFootageCaptionLayout(film), frame: LAYOUTS["9:16"].frame }) ?? "";
    const cards = ass.split("\n").filter((line) => line.startsWith("Dialogue:")).map((line) => line.replace(/\{[^}]*\}/gu, ""));
    expect(cards.some((line) => line.includes("standard") && line.includes("After"))).toBe(false);
    expect(cards.some((line) => line.includes("standard"))).toBe(true);
  });

  it("glues the two sentences on one card without the option, as 0.80.0 did", () => {
    const words = remapWords(edl, clipWords, []);
    expect(texts(getFootageCaptionChunks(film, words)).some((card) => card.includes("standard") && card.includes("After"))).toBe(true);
  });
});
