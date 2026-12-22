import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { diffEdl, edlSchema, validateEdl, type Edl, type EdlSegment } from "./edl.js";
import { buildSpeechArgs } from "./render.js";
import { describeLevelGate, describeLevelMatch, findGateThreshold, getLevelFilter, isNeutralLevel, measureSoundLoudness, measureSoundWindows, readSoundLoudness, readSoundWindows, resolveSegmentLevels } from "./segment-level.js";

const segment = (fields: Partial<EdlSegment> = {}): EdlSegment => ({ id: "seg_01", clip: "jump", start: 0, end: 6, transition: "cut", motion: "none", ...fields });

describe("getLevelFilter", () => {
  it("is empty for no level and for a level of 0 dB without a limiter", () => {
    expect(getLevelFilter(undefined, "seg_01")).toBe("");
    expect(getLevelFilter({ gainDb: 0 }, "seg_01")).toBe("");
    expect(isNeutralLevel(undefined)).toBe(true);
    expect(isNeutralLevel({ gainDb: 0 })).toBe(true);
    expect(isNeutralLevel({ gainDb: -6 })).toBe(false);
  });

  it("applies the gain, then a 4x oversampled limiter aimed 0.3 dB under the ceiling, without auto level", () => {
    expect(getLevelFilter({ gainDb: -6 }, "seg_01")).toBe("volume=-6dB");
    expect(getLevelFilter({ gainDb: 2.345, peakCeilingDb: -3 }, "seg_01")).toBe("volume=2.35dB,aresample=192000,alimiter=limit=0.68391:level=false:latency=true,aresample=48000");
    expect(getLevelFilter({ gainDb: 0, peakCeilingDb: -24 }, "seg_01")).toBe("aresample=192000,alimiter=limit=0.0631:level=false:latency=true,aresample=48000");
  });

  it("refuses a match that was not resolved, naming the segment", () => {
    expect(() => getLevelFilter({ gainDb: 0, match: { clip: "snd", start: 0, end: 4 } }, "seg_01")).toThrow("Segment seg_01: its level's match is not resolved; run resolveSegmentLevels before building the speech track.");
  });
});

describe("a level's gate", () => {
  it("puts a soft peak gate before the gain and the limiter, lowering by at most its reduction", () => {
    expect(isNeutralLevel({ gainDb: 0, gate: { reductionDb: 15, thresholdDb: -20 } })).toBe(false);
    expect(getLevelFilter({ gainDb: 0, gate: { reductionDb: 15, thresholdDb: -20 } }, "seg_01")).toBe("agate=mode=downward:detection=peak:link=maximum:threshold=0.1:range=0.177828:ratio=4:attack=3:release=300");
    expect(getLevelFilter({ gainDb: -6, peakCeilingDb: -3, gate: { reductionDb: 40, thresholdDb: -6 } }, "seg_01")).toBe(
      "agate=mode=downward:detection=peak:link=maximum:threshold=0.501187:range=0.01:ratio=4:attack=3:release=300,volume=-6dB,aresample=192000,alimiter=limit=0.68391:level=false:latency=true,aresample=48000",
    );
  });

  it("refuses a gate whose threshold was not resolved, naming the segment", () => {
    expect(() => getLevelFilter({ gainDb: 0, gate: { reductionDb: 15 } }, "seg_03")).toThrow("Segment seg_03: its level's gate has no threshold; run resolveSegmentLevels before building the speech track.");
  });

  it("reads the windows' peaks, a silent window as -120 dBFS", () => {
    const log = ["[Parsed_ametadata_3 @ 0x1] frame:0    pts:0       pts_time:0", "[Parsed_ametadata_3 @ 0x1] lavfi.astats.Overall.Peak_level=-34.512", "[Parsed_ametadata_3 @ 0x1] lavfi.astats.Overall.Peak_level=-inf", "[Parsed_ametadata_3 @ 0x1] lavfi.astats.Overall.Peak_level=-0.4"].join("\n");
    expect(readSoundWindows(log)).toEqual([-34.512, -120, -0.4]);
    expect(readSoundWindows("nothing")).toEqual([]);
  });

  it("sets the threshold halfway from the median window up to the loudest, in dB", () => {
    expect(findGateThreshold([-40, -38, -41, -39, -2, -40, -40, -120])).toEqual({ floorDb: -40, peakDb: -2, thresholdDb: -21 });
    expect(findGateThreshold([-40, -38])).toEqual({ floorDb: -39, peakDb: -38, thresholdDb: null });
  });

  it("leaves the gate off for silence and for a sound whose loudest moment rises less than 9 dB over its floor", () => {
    expect(findGateThreshold([])).toEqual({ floorDb: -120, peakDb: -120, thresholdDb: null });
    expect(findGateThreshold([-120, -120])).toEqual({ floorDb: -120, peakDb: -120, thresholdDb: null });
    expect(findGateThreshold([-30, -30, -21.1])).toEqual({ floorDb: -30, peakDb: -21.1, thresholdDb: null });
    expect(findGateThreshold([-30, -30, -21])).toEqual({ floorDb: -30, peakDb: -21, thresholdDb: -25.5 });
  });

  it("finds a threshold for a very quiet room and none for a sound loud all through", () => {
    expect(findGateThreshold([-110, -110, -110, 0]).thresholdDb).toBe(-55);
    expect(findGateThreshold([-1, -1, -1, 0, 0]).thresholdDb).toBeNull();
    expect(findGateThreshold([-119, -119, -100]).thresholdDb).toBe(-70);
  });

  it("describes a gate for the build log, kept or left off", () => {
    expect(describeLevelGate({ segment: "seg_01", floorDb: -40.1, peakDb: -0.4, thresholdDb: -20.3, reductionDb: 15, afterDb: -55 })).toBe(
      "level: seg_01 gate: the sound between the hits -40.1 → -55 dBFS (lowered by up to 15 dB), hits above -20.3 dBFS kept (loudest -0.4 dBFS).",
    );
    expect(describeLevelGate({ segment: "seg_02", floorDb: -30, peakDb: -25, thresholdDb: null, reductionDb: 15, afterDb: null })).toBe(
      "level: seg_02 gate left off: no hit stands out of its sound (loudest -25 dBFS over a floor of -30 dBFS).",
    );
  });
});

describe("readSoundLoudness", () => {
  const log = [
    "[Parsed_ebur128_0 @ 0x1] t: 0.1  TARGET:-23 LUFS    M:-120.7 S:-120.7     I: -70.0 LUFS       LRA:   0.0 LU  FTPK: -18.1 dBFS  TPK: -18.1 dBFS",
    "[Parsed_ebur128_0 @ 0x1] t: 2.9  TARGET:-23 LUFS    M: -12.0 S: -14.5     I: -20.0 LUFS       LRA:   0.0 LU  FTPK: -2.0 dBFS  TPK: -1.5 dBFS",
    "[Parsed_ebur128_0 @ 0x1] t: 3.9  TARGET:-23 LUFS    M: -30.0 S: -18.2     I: -21.0 LUFS       LRA:   0.0 LU  FTPK: -9.0 dBFS  TPK: -1.5 dBFS",
    "[Parsed_ebur128_0 @ 0x1] Summary:",
    "  Integrated loudness:",
    "    I:         -21.8 LUFS",
    "  True peak:",
    "    Peak:      -1.5 dBFS",
  ].join("\n");

  it("reads the loudest short-term value, the integrated loudness and the true peak", () => {
    expect(readSoundLoudness(log)).toEqual({ shortTermMax: -14.5, integrated: -21.8, truePeak: -1.5 });
  });

  it("takes the integrated loudness when no short-term value rises above silence", () => {
    expect(readSoundLoudness(log.replace("S: -14.5", "S:-120.0").replace("S: -18.2", "S:-inf"))).toEqual({ shortTermMax: -21.8, integrated: -21.8, truePeak: -1.5 });
  });

  it("is null for silence and for a log without a summary", () => {
    expect(readSoundLoudness(log.replace("-21.8 LUFS", "-70.0 LUFS"))).toBeNull();
    expect(readSoundLoudness("nothing")).toBeNull();
  });
});

describe("the EDL's level", () => {
  const edl: Edl = { version: 2, film: "film", segments: [segment({ level: { gainDb: -6, peakCeilingDb: -3 } }), segment({ id: "seg_02", clip: "snd", start: 0, end: 4, audio: { clip: "snd", start: 6, end: 10, ownVolume: 0 } })] };
  const clips = [
    { id: "jump", duration: 10 },
    { id: "snd", duration: 20 },
  ];

  it("reads a level with its gain defaulting to 0 dB and refuses one out of range", () => {
    const read = edlSchema.parse({ ...edl, segments: [segment({ level: { peakCeilingDb: -3 } as never })] });
    expect(read.segments[0]?.level).toEqual({ gainDb: 0, peakCeilingDb: -3 });
    expect(edlSchema.safeParse({ ...edl, segments: [segment({ level: { gainDb: 21 } })] }).success).toBe(false);
    expect(edlSchema.safeParse({ ...edl, segments: [segment({ level: { gainDb: 0, peakCeilingDb: 0 } })] }).success).toBe(false);
  });

  it("checks a match's reference clip and span", () => {
    expect(validateEdl(edl, clips, "film")).toEqual([]);
    const matched: Edl = { ...edl, segments: [segment({ level: { gainDb: 0, match: { clip: "music", start: 0, end: 0.1 } } })] };
    expect(validateEdl(matched, clips, "film")).toEqual(['segments[0].level.match.clip: no clip "music" in the film', "segments[0].level.match: shorter than 0.25 s"]);
  });

  it("reads a gate with its reduction defaulting to 15 dB and refuses one out of range", () => {
    const read = edlSchema.parse({ ...edl, segments: [segment({ level: { gainDb: 0, gate: {} } as never })] });
    expect(read.segments[0]?.level).toEqual({ gainDb: 0, gate: { reductionDb: 15 } });
    expect(edlSchema.safeParse({ ...edl, segments: [segment({ level: { gainDb: 0, gate: { reductionDb: 2 } } })] }).success).toBe(false);
    expect(edlSchema.safeParse({ ...edl, segments: [segment({ level: { gainDb: 0, gate: { reductionDb: 41 } } })] }).success).toBe(false);
    expect(edlSchema.safeParse({ ...edl, segments: [segment({ level: { gainDb: 0, gate: { reductionDb: 15, thresholdDb: -71 } } })] }).success).toBe(false);
    expect(edlSchema.safeParse({ ...edl, segments: [segment({ level: { gainDb: 0, gate: { reductionDb: 15, thresholdDb: 0 } } })] }).success).toBe(false);
  });

  it("names a gate in the cut's diff", () => {
    const gated: Edl = { ...edl, segments: [segment({ level: { gainDb: 0, gate: { reductionDb: 15 } } }), edl.segments[1] as EdlSegment] };
    expect(diffEdl(edl, gated)).toEqual(["seg_01: sound between the hits lowered by 15 dB"]);
    const resolved: Edl = { ...edl, segments: [segment({ level: { gainDb: -2, gate: { reductionDb: 12, thresholdDb: -20 } } }), edl.segments[1] as EdlSegment] };
    expect(diffEdl(gated, resolved)).toEqual(["seg_01: sound between the hits lowered by 12 dB under -20 dBFS, -2 dB"]);
  });

  it("names a level change in the cut's diff", () => {
    const before: Edl = { ...edl, segments: [segment(), edl.segments[1] as EdlSegment] };
    expect(diffEdl(before, edl)).toEqual(["seg_01: sound -6 dB, peaks held at -3 dBTP"]);
    const matched: Edl = { ...edl, segments: [segment({ level: { gainDb: 0, match: { clip: "snd", start: 6, end: 13 } } }), edl.segments[1] as EdlSegment] };
    expect(diffEdl(edl, matched)).toEqual(["seg_01: sound matched to snd 6–13 s"]);
    expect(diffEdl(edl, before)).toEqual(["seg_01: sound level as it is"]);
  });

  it("describes a resolved match for the build log", () => {
    expect(describeLevelMatch({ segment: "seg_01", reference: -12.7, before: -6.1, after: -12.6, gainDb: -6.5, peakCeilingDb: -3 })).toBe(
      "level: seg_01 matched to its reference (short-term max -12.7 LUFS): -6.1 → -12.6 LUFS by -6.5 dB, peaks held at -3 dBTP.",
    );
  });
});

const hasFfmpeg = spawnSync("ffprobe", ["-version"]).status === 0 && spawnSync("ffmpeg", ["-version"]).status === 0;

describe.runIf(hasFfmpeg)("segment levels with ffmpeg", () => {
  let dir = "";
  const sources: Record<string, string> = {};
  const makeSound = (name: string, expression: string, seconds: number): void => {
    const file = join(dir, `${name}.wav`);
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `aevalsrc=${expression}:s=48000:d=${String(seconds)}`, "-ac", "2", file], { encoding: "utf8" });
    expect(made.stderr).toBe("");
    sources[name] = file;
  };
  const render = (edl: Edl, name: string): string => {
    const output = join(dir, `${name}.wav`);
    const run = spawnSync("ffmpeg", buildSpeechArgs(edl, sources, output, { fadeSeconds: 0.02 }), { encoding: "utf8" });
    expect(run.stderr).toBe("");
    return output;
  };
  const measure = async (file: string, span?: { start: number; end: number }) => {
    const measured = await measureSoundLoudness("test", file, span === undefined ? {} : { span });
    if (measured === null) throw new Error(`${file} is silent`);
    return measured;
  };

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "footage-level-"));
    // A crowd jumping: a quiet room, then a loud clap every second (its loudness lives in the transients).
    makeSound("jump", "0.02*sin(2*PI*180*t)+if(lt(mod(t\\,1)\\,0.06)\\,0.95*sin(2*PI*900*t)\\,0)", 8);
    // Steady music.
    makeSound("snd", "0.25*sin(2*PI*330*t)+0.12*sin(2*PI*495*t)", 20);
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const cut = (level?: EdlSegment["level"]): Edl => ({
    version: 2,
    film: "film",
    segments: [segment(level === undefined ? {} : { level }), segment({ id: "seg_02", clip: "snd", start: 0, end: 4, audio: { clip: "snd", start: 6, end: 10, ownVolume: 0 } })],
  });

  it("lowers the segment's own sound by its gain, -6 dB within 0.5 dB, and leaves the music as it is", async () => {
    const plain = render(cut(), "plain");
    const lowered = render(cut({ gainDb: -6 }), "lowered");
    const [a, b] = [await measure(plain, { start: 0.1, end: 5.9 }), await measure(lowered, { start: 0.1, end: 5.9 })];
    expect(Math.abs(b.integrated - a.integrated + 6)).toBeLessThanOrEqual(0.5);
    const [musicA, musicB] = [await measure(plain, { start: 6.1, end: 9.9 }), await measure(lowered, { start: 6.1, end: 9.9 })];
    expect(Math.abs(musicB.integrated - musicA.integrated)).toBeLessThanOrEqual(0.1);
  }, 60_000);

  it("plays a volume of 0.3 about 10 dB under a volume of 1 (20 log10 0.3 = -10.46 dB)", async () => {
    const full = render(cut({ gainDb: 0 }), "full");
    const quiet = render(cut({ gainDb: 20 * Math.log10(0.3) }), "quiet");
    const [a, b] = [await measure(full, { start: 0.1, end: 5.9 }), await measure(quiet, { start: 0.1, end: 5.9 })];
    expect(Math.abs(a.integrated - b.integrated - 10.46)).toBeLessThanOrEqual(0.5);
  }, 60_000);

  it("holds the claps' true peak under the limiter's ceiling and keeps the track as long as the cut", async () => {
    const raw = await measure(render(cut(), "raw"), { start: 0, end: 6 });
    // The mono clap is laid on both channels at -3 dB each: its true peak is about -3.3 dBTP.
    expect(raw.truePeak).toBeGreaterThan(-4);
    const tamed = render(cut({ gainDb: 0, peakCeilingDb: -9 }), "tamed");
    expect((await measure(tamed, { start: 0, end: 6 })).truePeak).toBeLessThanOrEqual(-9);
    const probed = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", tamed], { encoding: "utf8" });
    expect(Math.abs(Number(probed.stdout) - 10)).toBeLessThan(0.01);
  }, 60_000);

  it("matches the claps' loudest short-term loudness to the music's within 1 LU, their true peak under -3 dBTP", async () => {
    const edl = cut({ gainDb: 0, match: { clip: "snd", start: 6, end: 13 } });
    const resolved = await resolveSegmentLevels(edl, { sources, dir, buildArgs: (single, file) => buildSpeechArgs(single, sources, file, { fadeSeconds: 0.02 }) });
    const level = resolved.edl.segments[0]?.level;
    expect(level?.match).toBeUndefined();
    expect(level?.peakCeilingDb).toBe(-3);
    expect(resolved.edl.segments[1]).toEqual(edl.segments[1]);
    expect(resolved.matches).toHaveLength(1);
    const matched = render(resolved.edl, "matched");
    const music = await measure(sources.snd as string, { start: 6, end: 13 });
    const jumps = await measure(matched, { start: 0, end: 6 });
    expect(Math.abs(jumps.shortTermMax - music.shortTermMax)).toBeLessThanOrEqual(1);
    expect(jumps.truePeak).toBeLessThanOrEqual(-3);
  }, 120_000);

  it("adds the level's own gain on top of the match, and keeps a cut without a match as it is", async () => {
    const plainCut = cut({ gainDb: -6 });
    expect((await resolveSegmentLevels(plainCut, { sources, dir, buildArgs: () => [] })).edl).toBe(plainCut);
    const edl = cut({ gainDb: -4, match: { clip: "snd", start: 6, end: 13 } });
    const resolved = await resolveSegmentLevels(edl, { sources, dir, buildArgs: (single, file) => buildSpeechArgs(single, sources, file, { fadeSeconds: 0.02 }) });
    const music = await measure(sources.snd as string, { start: 6, end: 13 });
    const jumps = await measure(render(resolved.edl, "matched-lower"), { start: 0, end: 6 });
    expect(Math.abs(jumps.shortTermMax - (music.shortTermMax - 4))).toBeLessThanOrEqual(1);
  }, 120_000);

  const windowsOf = async (file: string, from: number, to: number): Promise<number[]> => (await measureSoundWindows("test", file)).slice(Math.round(from * 50), Math.round(to * 50));
  const median = (values: number[]): number => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)] as number;
  };
  const resolveGate = (edl: Edl) => resolveSegmentLevels(edl, { sources, dir, buildArgs: (single, file) => buildSpeechArgs(single, sources, file, { fadeSeconds: 0.02 }) });

  it("lowers the room between the claps by the gate's reduction and keeps the claps as they are", async () => {
    const edl = cut({ gainDb: 0, gate: { reductionDb: 15 } });
    const resolved = await resolveGate(edl);
    const level = resolved.edl.segments[0]?.level;
    // The room hums at about -37 dBFS and the claps peak at about -0.4: the threshold sits halfway, near -19.
    expect(level?.gate?.reductionDb).toBe(15);
    expect(level?.gate?.thresholdDb).toBeGreaterThan(-22);
    expect(level?.gate?.thresholdDb).toBeLessThan(-16);
    expect(resolved.edl.segments[1]).toEqual(edl.segments[1]);
    expect(resolved.matches).toEqual([]);
    expect(resolved.gates).toHaveLength(1);
    const report = resolved.gates[0];
    expect((report?.floorDb ?? 0) - (report?.afterDb ?? 0)).toBeGreaterThan(14);
    const plain = render(cut(), "gate-plain");
    const gated = render(resolved.edl, "gated");
    const [before, after] = [await windowsOf(plain, 0, 6), await windowsOf(gated, 0, 6)];
    // The room, 0.5 s after each clap: lowered by 15 dB within 1 dB.
    const room = (peaks: number[]): number => median([0, 1, 2, 3, 4].map((second) => peaks[second * 50 + 25] as number));
    expect(Math.abs(room(before) - room(after) - 15)).toBeLessThanOrEqual(1);
    // The claps: their loudest window within 0.5 dB of the plain one.
    const clap = (peaks: number[]): number => Math.max(...[1, 2, 3, 4].map((second) => peaks[second * 50 + 1] as number));
    expect(Math.abs(clap(before) - clap(after))).toBeLessThanOrEqual(0.5);
    // The music after the segment is untouched.
    const [musicA, musicB] = [await measure(plain, { start: 6.1, end: 9.9 }), await measure(gated, { start: 6.1, end: 9.9 })];
    expect(Math.abs(musicB.integrated - musicA.integrated)).toBeLessThanOrEqual(0.1);
  }, 120_000);

  it("fades the room down after a clap over a few hundred ms rather than cutting it", async () => {
    const resolved = await resolveGate(cut({ gainDb: 0, gate: { reductionDb: 15 } }));
    const peaks = await windowsOf(render(resolved.edl, "gate-release"), 1, 2);
    // 1.06 s: the clap ends. 60 ms later the room is still near its level, by 0.5 s it is down: no step to silence.
    const at = (second: number): number => peaks[Math.round(second * 50)] as number;
    const room = at(0.5);
    expect(at(0.12) - room).toBeGreaterThan(5);
    expect(at(0.12) - at(0.14)).toBeLessThan(6);
    expect(room).toBeGreaterThan(-70);
  }, 120_000);

  it("leaves the gate off for a steady sound and keeps the rest of the level", async () => {
    const edl: Edl = { version: 2, film: "film", segments: [segment({ id: "seg_01", clip: "snd", start: 0, end: 4, level: { gainDb: -3, gate: { reductionDb: 15 } } })] };
    const resolved = await resolveGate(edl);
    expect(resolved.edl.segments[0]?.level).toEqual({ gainDb: -3 });
    expect(resolved.gates).toEqual([{ segment: "seg_01", floorDb: expect.any(Number) as number, peakDb: expect.any(Number) as number, thresholdDb: null, reductionDb: 15, afterDb: null }]);
  }, 60_000);

  it("keeps a resolved threshold as it is and matches through the gate", async () => {
    const fixed = cut({ gainDb: 0, gate: { reductionDb: 10, thresholdDb: -20 } });
    expect((await resolveGate(fixed)).edl).toBe(fixed);
    const edl = cut({ gainDb: 0, gate: { reductionDb: 15 }, match: { clip: "snd", start: 6, end: 13 } });
    const resolved = await resolveGate(edl);
    const level = resolved.edl.segments[0]?.level;
    expect(level?.match).toBeUndefined();
    expect(level?.gate?.thresholdDb).toBeTypeOf("number");
    expect(level?.peakCeilingDb).toBe(-3);
    const music = await measure(sources.snd as string, { start: 6, end: 13 });
    const jumps = await measure(render(resolved.edl, "gated-matched"), { start: 0, end: 6 });
    expect(Math.abs(jumps.shortTermMax - music.shortTermMax)).toBeLessThanOrEqual(1);
    expect(jumps.truePeak).toBeLessThanOrEqual(-3);
  }, 120_000);

  it("keeps the level's own gain when the reference is silent", async () => {
    makeSound("silence", "0", 10);
    const edl = cut({ gainDb: -2, match: { clip: "silence", start: 0, end: 5 } });
    const resolved = await resolveSegmentLevels(edl, { sources, dir, buildArgs: (single, file) => buildSpeechArgs(single, sources, file, { fadeSeconds: 0.02 }) });
    expect(resolved.edl.segments[0]?.level).toEqual({ gainDb: -2, peakCeilingDb: -3 });
    expect(resolved.matches).toEqual([]);
  }, 60_000);
});
