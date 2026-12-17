import { describe, expect, it } from "vitest";

import type { TimedWord } from "../voice/voiceover.js";
import { buildEdl, diffEdl, findCaptionRangeAt, findEdlProblems, findSegmentAt, getEdlDuration, getEdlJsonSchema, getSegmentStarts, isFiller, normalizeWord, readEdl, remapWords, validateEdl, type Edl, type EdlClip, type EdlSegment } from "./edl.js";
import { DEFAULT_FILLERS, DEFAULT_TRANSITIONS, type CutOptions } from "./film.js";

const PL = DEFAULT_FILLERS.pl ?? [];
const OPTIONS: CutOptions = { fillers: PL, pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null };

const w = (text: string, start: number, end: number): TimedWord => ({ text, start, end });

const talk = (words: TimedWord[], duration = 10, id = "talk"): EdlClip => ({ id, role: "talk", duration, words });

describe("isFiller", () => {
  it.each(["yyy", "Yyyy,", "eee", "yhm.", "Hmm", "eeem"])("takes %s for a Polish filler", (text) => {
    expect(isFiller(text, PL)).toBe(true);
  });

  it.each(["tak", "ye", "mam", "", "..."])("keeps %s", (text) => {
    expect(isFiller(text, PL)).toBe(false);
  });

  it("compares without case, punctuation and repeated letters", () => {
    expect(normalizeWord("Yyyy,")).toBe("y");
    expect(normalizeWord("Café!")).toBe("café");
  });
});

describe("buildEdl", () => {
  it("cuts a filler out of a sentence with padding that never reaches into it", () => {
    const edl = buildEdl("film", [talk([w("Hello", 1, 1.4), w("yyy", 1.5, 2.2), w("here", 2.3, 2.5), w("Ola.", 2.6, 3)])], OPTIONS, { jump: "zoom", clip: "fade" });
    expect(edl).toEqual({
      version: 2,
      film: "film",
      segments: [
        { id: "s1", clip: "talk", start: 0.9, end: 1.5, transition: "cut", motion: "none" },
        { id: "s1.2", clip: "talk", start: 2.2, end: 3.1, transition: "zoom", motion: "none" },
      ],
    });
  });

  it("cuts a pause longer than pauseSeconds and keeps a shorter one", () => {
    const words = [w("Raz", 0.5, 0.8), w("dwa", 1.2, 1.5), w("trzy", 3.5, 3.9)];
    const edl = buildEdl("film", [talk(words)], OPTIONS, DEFAULT_TRANSITIONS);
    expect(edl.segments.map((s) => [s.start, s.end])).toEqual([
      [0.4, 1.6],
      [3.4, 4],
    ]);
  });

  it("keeps a short filler cut out even when the padding on both sides would cover it", () => {
    const words = [w("Raz", 1, 1.2), w("eee", 1.2, 1.3), w("dwa", 1.3, 1.6)];
    const edl = buildEdl("film", [talk(words)], OPTIONS, DEFAULT_TRANSITIONS);
    expect(edl.segments.map((s) => [s.start, s.end])).toEqual([
      [0.9, 1.2],
      [1.3, 1.7],
    ]);
  });

  it("joins two runs split by a pause when their padding overlaps", () => {
    const words = [w("Raz", 1, 1.2), w("dwa", 1.9, 2.1)];
    const edl = buildEdl("film", [talk(words)], { ...OPTIONS, padSeconds: 0.4 }, DEFAULT_TRANSITIONS);
    expect(edl.segments.map((s) => [s.start, s.end])).toEqual([[0.6, 2.5]]);
  });

  it("keeps b-roll whole and a talking clip without words whole, with hard cuts and no zoom by default", () => {
    const clips: EdlClip[] = [talk([w("Hej.", 0.5, 0.9)], 3, "a"), { id: "street", role: "broll", duration: 4, words: [] }, talk([], 2, "b")];
    expect(buildEdl("film", clips, OPTIONS, DEFAULT_TRANSITIONS).segments).toEqual([
      { id: "s1", clip: "a", start: 0.4, end: 1, transition: "cut", motion: "none" },
      { id: "r1", clip: "street", start: 0, end: 4, transition: "cut", motion: "none" },
      { id: "w1", clip: "b", start: 0, end: 2, transition: "cut", motion: "none" },
    ]);
    expect(buildEdl("film", clips, OPTIONS, DEFAULT_TRANSITIONS, { isKenBurns: true }).segments[1]?.motion).toBe("kenburns");
  });

  it("keeps only the chosen sentences and drops a clip whose sentences are all gone", () => {
    const words = [w("Raz", 0.5, 0.8), w("dwa.", 0.9, 1.2), w("Raz", 1.4, 1.7), w("dwa", 1.8, 2), w("trzy.", 2.1, 2.5)];
    const clips: EdlClip[] = [talk(words), talk([w("Nie.", 0.5, 0.9)], 3, "other")];
    const edl = buildEdl("film", clips, OPTIONS, DEFAULT_TRANSITIONS, { keepSentences: ["s2"] });
    expect(edl.segments).toEqual([{ id: "s2", clip: "talk", start: 1.3, end: 2.6, transition: "cut", motion: "none" }]);
  });

  it("drops a run shorter than a quarter second", () => {
    const edl = buildEdl("film", [talk([w("a", 1, 1.02), w("Long sentence.", 4, 5)])], { ...OPTIONS, padSeconds: 0 }, DEFAULT_TRANSITIONS);
    expect(edl.segments.map((s) => [s.start, s.end])).toEqual([[4, 5]]);
  });

  it("shortens the segment that crosses maxSeconds and drops the rest", () => {
    const clips: EdlClip[] = [
      { id: "a", role: "broll", duration: 4, words: [] },
      { id: "b", role: "broll", duration: 4, words: [] },
      { id: "c", role: "broll", duration: 4, words: [] },
    ];
    const edl = buildEdl("film", clips, { ...OPTIONS, maxSeconds: 6 }, { jump: "cut", clip: "whoosh" });
    expect(edl.segments.map((s) => [s.clip, s.end, s.transition])).toEqual([
      ["a", 4, "cut"],
      ["b", 2, "whoosh"],
    ]);
    expect(getEdlDuration(edl)).toBe(6);
  });
});

describe("remapWords", () => {
  it("shifts every word after a cut and leaves fillers out", () => {
    const words = { talk: [w("Hello", 1, 1.4), w("yyy", 1.5, 2.2), w("here", 2.3, 2.5)], street: [] };
    const edl: Edl = {
      version: 2,
      film: "film",
      segments: [
        { id: "g1", clip: "talk", start: 0.9, end: 1.5, transition: "cut", motion: "none" },
        { id: "g2", clip: "street", start: 0, end: 2, transition: "fade", motion: "kenburns" },
        { id: "g3", clip: "talk", start: 2.2, end: 2.6, transition: "fade", motion: "none" },
      ],
    };
    expect(getSegmentStarts(edl)).toEqual([0, 0.6, 2.6]);
    expect(remapWords(edl, words, PL)).toEqual([w("Hello", 0.1, 0.5), w("here", 2.7, 2.9)]);
  });

  it("clamps a word cut by a segment's edge", () => {
    const edl: Edl = { version: 2, film: "film", segments: [{ id: "g4", clip: "talk", start: 1, end: 2, transition: "cut", motion: "none" }] };
    expect(remapWords(edl, { talk: [w("long", 0.8, 1.6)] }, PL)).toEqual([w("long", 0, 0.6)]);
  });

  it("keeps a word timed through the silence after it when the cut ends in that silence, ending where it can be said", () => {
    // "Niesamowite." (11 letters) can be said in 1.65 s; the transcript held it 3.76 s, so its raw middle (44.88) lay
    // past a cut at 44.7 and the word, with its caption, was dropped.
    const edl: Edl = { version: 2, film: "film", segments: [{ id: "g5", clip: "talk", start: 42.9, end: 44.7, transition: "cut", motion: "none" }] };
    expect(remapWords(edl, { talk: [w("Niesamowite.", 43, 46.76)] }, PL)).toEqual([w("Niesamowite.", 0.1, 1.75)]);
  });

  it("drops a stretched word whose sayable part lies past the cut, and keeps one whose sayable middle is just inside", () => {
    const words = { talk: [w("Niesamowite.", 43, 46.76)] };
    const before = (end: number): Edl => ({ version: 2, film: "film", segments: [{ id: "g6", clip: "talk", start: 42, end, transition: "cut", motion: "none" }] });
    // The sayable part is 43 to 44.65, its middle 43.825.
    expect(remapWords(before(43.825), words, PL)).toEqual([]);
    expect(remapWords(before(43.83), words, PL)).toEqual([w("Niesamowite.", 1, 1.83)]);
  });

  it("leaves a word said at a normal pace as the transcript timed it", () => {
    const edl: Edl = { version: 2, film: "film", segments: [{ id: "g7", clip: "talk", start: 0, end: 5, transition: "cut", motion: "none" }] };
    expect(remapWords(edl, { talk: [w("blisko.", 1, 1.54)] }, PL)).toEqual([w("blisko.", 1, 1.54)]);
  });
});

describe("readEdl and findEdlProblems", () => {
  const edl = { version: 1, film: "film", segments: [{ clip: "talk", start: 0, end: 2, transition: "zoom", motion: "none" }] };

  it("reads a valid file and finds nothing wrong with matching clips", () => {
    const read = readEdl(edl);
    expect(read.ok).toBe(true);
    if (read.ok) expect(findEdlProblems(read.edl, [{ id: "talk", duration: 5 }], "film")).toEqual([]);
  });

  it("names the field of a broken file", () => {
    expect(readEdl({ ...edl, segments: [{ ...edl.segments[0], transition: "wobble" }] })).toEqual({
      ok: false,
      error: 'segments.0.transition: Invalid option: expected one of "cut"|"fade"|"zoom"|"whoosh"|"whip"|"card"|"paper"|"stutter"|"zoom_blur"|"slide"|"push"|"glitch"|"light_leak"|"spin"|"match_cut"',
    });
  });

  it("finds an unknown clip, a segment past the clip's end, a too short segment and another film", () => {
    const read = readEdl({
      version: 1,
      film: "other",
      segments: [
        { clip: "ghost", start: 0, end: 1, transition: "cut", motion: "none" },
        { clip: "talk", start: 3, end: 9, transition: "cut", motion: "none" },
        { clip: "talk", start: 1, end: 1.1, transition: "cut", motion: "none" },
      ],
    });
    if (!read.ok) throw new Error(read.error);
    expect(findEdlProblems(read.edl, [{ id: "talk", duration: 5 }], "film")).toEqual([
      'it belongs to film "other", not "film"',
      'segments[0].clip: no clip "ghost" in the film',
      "segments[1].end: 9 s is past the clip's end (5.00 s)",
      "segments[2]: shorter than 0.25 s (start 1, end 1.1)",
    ]);
  });
});

describe("EDL v2", () => {
  const seg = (id: string, clip: string, start: number, end: number, extra: Partial<EdlSegment> = {}): EdlSegment => ({ id, clip, start, end, transition: "cut", motion: "none", ...extra });
  const edl = (...segments: EdlSegment[]): Edl => ({ version: 2, film: "film", segments });

  it("upgrades a version 1 file with generated ids and reports a broken one in its own terms", () => {
    const read = readEdl({ version: 1, film: "film", segments: [{ clip: "talk", start: 0, end: 2, transition: "cut", motion: "none" }] });
    expect(read).toEqual({ ok: true, edl: edl(seg("seg1", "talk", 0, 2)) });
    expect(readEdl({ version: 1, film: "film", segments: [] })).toEqual({ ok: false, error: "segments: the cut needs at least one segment" });
  });

  it("reads a segment's sound from another clip, muted under it unless ownVolume says otherwise", () => {
    const read = readEdl({ ...edl(seg("r1", "street", 0, 2)), segments: [{ ...seg("r1", "street", 0, 2), audio: { clip: "talk", start: 3, end: 5 } }] });
    expect(read.ok && read.edl.segments[0]?.audio).toEqual({ clip: "talk", start: 3, end: 5, ownVolume: 0 });
  });

  it("finds a repeated id, a sound span past its clip and sound of another length than the picture", () => {
    const cut = edl(seg("s1", "talk", 0, 2), seg("s1", "street", 0, 2, { audio: { clip: "talk", start: 4.5, end: 6, ownVolume: 0 } }));
    expect(validateEdl(cut, [{ id: "talk", duration: 5 }, { id: "street", duration: 3 }], "film")).toEqual([
      'segments[1].id: "s1" appears twice',
      "segments[1].audio.end: 6 s is past the clip's end (5.00 s)",
      "segments[1].audio: 1.5 s of sound for 2 s of picture (end - start must match)",
    ]);
    expect(findEdlProblems).toBe(validateEdl);
  });

  it("puts the borrowed sound's words in the film: b-roll over speech carries the talk's captions", () => {
    const words = { talk: [w("Hello", 3.2, 3.6)], street: [w("noise", 0.5, 0.8)] };
    const cut = edl(seg("s1", "talk", 0, 2), seg("r1", "street", 0, 2, { audio: { clip: "talk", start: 3, end: 5, ownVolume: 0.2 } }));
    expect(remapWords(cut, words, PL)).toEqual([w("Hello", 2.2, 2.6)]);
  });

  it("reads a sound under a segment, checks its clip and length, and keeps its words out of the film", () => {
    const bed = { clip: "snd", start: 2, end: 3.5, volume: 0.3 };
    const read = readEdl({ ...edl(seg("v1", "talk", 4, 5.5)), segments: [{ ...seg("v1", "talk", 4, 5.5), bed }] });
    expect(read.ok && read.edl.segments[0]?.bed).toEqual(bed);
    expect(readEdl({ ...edl(seg("v1", "talk", 4, 5.5)), segments: [{ ...seg("v1", "talk", 4, 5.5), bed: { ...bed, volume: 1.5 } }] }).ok).toBe(false);
    const clips = [{ id: "talk", duration: 6 }, { id: "snd", duration: 5 }];
    expect(validateEdl(edl(seg("v1", "talk", 4, 5.5, { bed })), clips, "film")).toEqual([]);
    expect(validateEdl(edl(seg("v1", "talk", 4, 5.5, { bed: { ...bed, start: 4, end: 5.5 } }), seg("v2", "talk", 0, 1, { bed: { ...bed, clip: "none", end: 3 } })), clips, "film")).toEqual([
      "segments[0].bed.end: 5.5 s is past the clip's end (5.00 s)",
      'segments[1].bed.clip: no clip "none" in the film',
    ]);
    const words = { talk: [w("trzysta", 4.2, 4.8)], snd: [w("la", 2.5, 2.8)] };
    expect(remapWords(edl(seg("v1", "talk", 4, 5.5, { bed })), words, PL)).toEqual([w("trzysta", 0.2, 0.8)]);
  });

  it("reports a sound laid under a segment and taken away", () => {
    const before = edl(seg("v1", "talk", 4, 5.5));
    const after = edl(seg("v1", "talk", 4, 5.5, { bed: { clip: "snd", start: 2, end: 3.5, volume: 0.3 } }));
    expect(diffEdl(before, after)).toEqual(["v1: snd 2–3.5 s under it at 30 %"]);
    expect(diffEdl(after, before)).toEqual(["v1: no sound under it"]);
  });

  it("reports what an edit changed in short lines", () => {
    const before = edl(seg("s1", "talk", 0, 2), seg("s2", "talk", 2, 4), seg("r1", "street", 0, 2), seg("s3", "talk", 4, 6), seg("s4", "talk", 6, 8));
    const after = edl(
      seg("s3", "talk", 4.2, 6),
      seg("s1", "talk", 0, 2, { transition: "fade" }),
      seg("r1", "street", 0, 2, { audio: { clip: "talk", start: 6, end: 8, ownVolume: 0 } }),
      seg("s4", "talk", 6, 8),
      seg("x1", "street", 2, 3),
    );
    expect(diffEdl(before, after)).toEqual([
      "dropped s2",
      "added x1 (street 2–3 s)",
      "moved s3 to the start",
      "s3: talk 4–6 s → talk 4.2–6 s",
      "s1: cut → fade",
      "r1 over s4",
    ]);
    expect(diffEdl(after, before)).toContain("r1 plays its own sound again");
    expect(diffEdl(before, before)).toEqual([]);
  });

  it("publishes a JSON Schema of the file an agent edits", () => {
    const schema = getEdlJsonSchema() as { properties: { version: { const: number } }; title: string };
    expect(schema.properties.version.const).toBe(2);
    expect(schema.title).toContain("edl.json");
  });
});

describe("a segment's caption box", () => {
  const base: Edl = {
    version: 2,
    film: "f",
    segments: [
      { id: "s1", clip: "talk", start: 0, end: 2, transition: "cut", motion: "none" },
      { id: "s4", clip: "talk", start: 3, end: 5, transition: "cut", motion: "none" },
    ],
  };
  const withCaption = (caption: EdlSegment["caption"]): Edl => ({ ...base, segments: [base.segments[0] as EdlSegment, { ...(base.segments[1] as EdlSegment), caption }] });
  const bounds = { frameHeight: 1920, cardHeight: 108 };

  it("is read from the file, and an EDL without it reads as before", () => {
    const read = readEdl(withCaption({ bottom: 1150 }));
    expect(read).toEqual({ ok: true, edl: withCaption({ bottom: 1150 }) });
    expect(readEdl(base)).toEqual({ ok: true, edl: base });
    expect(readEdl(withCaption({ left: 3 } as never))).toMatchObject({ ok: false });
    expect(readEdl(withCaption({ bottom: -1 }))).toMatchObject({ ok: false, error: expect.stringContaining("segments.1.caption.bottom") as unknown });
  });

  it("is described in the EDL's JSON Schema", () => {
    expect(JSON.stringify(getEdlJsonSchema())).toContain("Moves the caption box for the captions that start in this segment");
  });

  it("is refused when it leaves no room for a card in the frame", () => {
    const clips = [{ id: "talk", duration: 10 }];
    expect(validateEdl(withCaption({ bottom: 1812, top: 0 }), clips, "f", bounds)).toEqual([]);
    expect(validateEdl(withCaption({ bottom: 1813 }), clips, "f", bounds)).toEqual(["segments[1].caption.bottom: 1813 px leaves no room for a caption card (at most 1812 px in a 1920 px frame)"]);
    expect(validateEdl(withCaption({ top: 1900 }), clips, "f", bounds)).toEqual(["segments[1].caption.top: 1900 px leaves no room for a caption card (at most 1812 px in a 1920 px frame)"]);
    expect(validateEdl(withCaption({ top: 1900 }), clips, "f")).toEqual([]);
  });

  it("is named by the diff, so a move of captions alone is a change", () => {
    expect(diffEdl(base, withCaption({ bottom: 1150 }))).toEqual(["s4 captions moved"]);
    expect(diffEdl(withCaption({ bottom: 1150 }), withCaption({ bottom: 900 }))).toEqual(["s4 captions moved"]);
    expect(diffEdl(withCaption({ bottom: 1150 }), base)).toEqual(["s4 captions back in the film's box"]);
    expect(diffEdl(base, withCaption({}))).toEqual([]);
  });

  it("reads caption ranges, finds the one at a film time and describes them in the JSON Schema", () => {
    const ranged: Edl = { ...base, captionRanges: [{ from: 1, to: 1.5, bottom: 900 }] };
    expect(readEdl(ranged)).toEqual({ ok: true, edl: ranged });
    expect(readEdl({ ...base, captionRanges: [{ from: 1, to: 2, left: 3 }] })).toMatchObject({ ok: false });
    expect([0.99, 1, 1.49, 1.5].map((time) => findCaptionRangeAt(ranged, time)?.bottom ?? null)).toEqual([null, 900, 900, null]);
    expect(findCaptionRangeAt(base, 1)).toBeUndefined();
    expect(JSON.stringify(getEdlJsonSchema())).toContain("Moves the caption box for the captions said in a stretch of film time");
  });

  it("refuses an empty, overlapping, too long or off-frame caption range", () => {
    const clips = [{ id: "talk", duration: 10 }];
    const ranges = (captionRanges: NonNullable<Edl["captionRanges"]>): Edl => ({ ...base, captionRanges });
    expect(validateEdl(ranges([{ from: 0, to: 1, bottom: 900 }, { from: 1, to: 4, bottom: 900 }]), clips, "f", bounds)).toEqual([]);
    expect(validateEdl(ranges([{ from: 2, to: 2 }]), clips, "f")).toEqual(["captionRanges[0]: to (2 s) must come after from (2 s)"]);
    expect(validateEdl(ranges([{ from: 3, to: 4.1 }]), clips, "f")).toEqual(["captionRanges[0].to: 4.1 s is past the cut's end (4 s)"]);
    expect(validateEdl(ranges([{ from: 0, to: 2 }, { from: 1, to: 3 }]), clips, "f")).toEqual(["captionRanges[1]: overlaps captionRanges[0] (1–3 s)"]);
    expect(validateEdl(ranges([{ from: 0, to: 1, bottom: 1813 }]), clips, "f", bounds)).toEqual(["captionRanges[0].bottom: 1813 px leaves no room for a caption card (at most 1812 px in a 1920 px frame)"]);
  });

  it("names a change of caption ranges in the diff", () => {
    const ranged: Edl = { ...base, captionRanges: [{ from: 1, to: 1.5, bottom: 900 }] };
    expect(diffEdl(base, ranged)).toEqual(["captions moved in 1–1.5 s"]);
    expect(diffEdl(ranged, { ...base, captionRanges: [] })).toEqual(["captions back in the segments' boxes"]);
    expect(diffEdl(base, { ...base, captionRanges: [] })).toEqual([]);
  });

  it("finds the segment playing at a film time", () => {
    expect([-1, 0, 1.99, 2, 3.5, 9].map((time) => findSegmentAt(base, time))).toEqual([0, 0, 0, 1, 1, 1]);
  });
});
