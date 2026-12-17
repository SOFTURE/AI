import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import type { runFfmpeg } from "./process.js";
import { SPEAKER_EMBEDDING_MODEL } from "./speaker-embedding.js";
import { averageEmbeddings, cutSpeechWindows, findVoices, findVoicesInSamples, groupVoices, matchVoice, SPEAKER_RULES } from "./speakers.js";
import { detectSpeechActivity } from "./speech-activity.js";

/** The real decode runs where ffmpeg is installed (the unit shards of CI have none). */
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;

/** Two spoken sentences (espeak-ng, made for the speech tests, CC0) over faint brown noise, 12.3 s. */
const SPOKEN = join(import.meta.dirname, "../../tests/fixtures/speech-activity/spoken.ogg");

const work = mkdtempSync(join(tmpdir(), "speakers-"));
const decodes = mkdtempSync(join(tmpdir(), "speakers-fake-"));

afterAll(() => {
  rmSync(work, { recursive: true, force: true });
  rmSync(decodes, { recursive: true, force: true });
});

describe("SPEAKER_RULES", () => {
  it("keeps an unsure band between a different voice and the same voice", () => {
    expect(SPEAKER_RULES).toEqual({ minWindowSeconds: 1, maxWindowSeconds: 3, maxWindows: 12, mergeFrom: 0.3, sameFrom: 0.5, otherBelow: 0.3 });
  });
});

describe("cutSpeechWindows", () => {
  it("drops segments under a second, keeps one window up to 3 s and cuts longer ones into equal windows", () => {
    expect(cutSpeechWindows([])).toEqual({ windows: [], unheardSeconds: 0 });
    expect(
      cutSpeechWindows([
        { start: 0, end: 0.6 },
        { start: 1, end: 2 },
        { start: 3, end: 6 },
        { start: 7, end: 14 },
      ]),
    ).toEqual({
      windows: [
        { start: 1, end: 2 },
        { start: 3, end: 6 },
        { start: 7, end: 9.33 },
        { start: 9.33, end: 11.67 },
        { start: 11.67, end: 14 },
      ],
      unheardSeconds: 0.6,
    });
  });

  it("spreads at most 12 windows evenly over long speech and counts the rest as unheard", () => {
    const segments = Array.from({ length: 24 }, (_, index) => ({ start: index * 3, end: index * 3 + 2 }));
    const { windows, unheardSeconds } = cutSpeechWindows(segments);
    expect(windows).toHaveLength(SPEAKER_RULES.maxWindows);
    expect(windows.map((window) => window.start)).toEqual([3, 9, 15, 21, 27, 33, 39, 45, 51, 57, 63, 69]);
    expect(unheardSeconds).toBe(24);
  });
});

/** A unit vector along `axis` of 4, tilted towards `toward` by `tilt`. */
function vector(axis: number, toward = axis, tilt = 0): number[] {
  const values = [0, 0, 0, 0];
  values[axis] = 1;
  values[toward] = (values[toward] ?? 0) + tilt;
  return averageEmbeddings([values]);
}

describe("groupVoices", () => {
  it("groups the windows of each voice and puts the voice with the most seconds first", () => {
    const voices = groupVoices([
      { window: { start: 0, end: 2 }, embedding: vector(0) },
      { window: { start: 2, end: 4 }, embedding: vector(1) },
      { window: { start: 4, end: 7 }, embedding: vector(1, 2, 0.3) },
      { window: { start: 8, end: 9 }, embedding: vector(0, 3, 0.2) },
    ]);
    expect(voices.map((voice) => ({ seconds: voice.seconds, windows: voice.windows }))).toEqual([
      { seconds: 5, windows: [{ start: 2, end: 4 }, { start: 4, end: 7 }] },
      { seconds: 3, windows: [{ start: 0, end: 2 }, { start: 8, end: 9 }] },
    ]);
    expect(voices[0]?.embedding.reduce((sum, value) => sum + value * value, 0)).toBeCloseTo(1, 10);
  });

  it("keeps voices apart when they are less alike than mergeFrom, and orders equal seconds by the first window", () => {
    const voices = groupVoices([
      { window: { start: 5, end: 7 }, embedding: vector(0) },
      { window: { start: 0, end: 2 }, embedding: vector(1) },
    ]);
    expect(voices.map((voice) => voice.windows[0]?.start)).toEqual([0, 5]);
    expect(groupVoices([])).toEqual([]);
  });
});

describe("averageEmbeddings", () => {
  it("averages and scales to length 1, and gives zeros for a zero sum", () => {
    const average = averageEmbeddings([[2, 0], [0, 2]]);
    expect(average[0]).toBeCloseTo(Math.SQRT1_2, 12);
    expect(average[1]).toBeCloseTo(Math.SQRT1_2, 12);
    expect(averageEmbeddings([[1, 0], [-1, 0]])).toEqual([0, 0]);
    expect(averageEmbeddings([])).toEqual([]);
  });
});

describe("matchVoice", () => {
  const profiles = [
    { label: "owner", embedding: vector(0) },
    { label: "known:a", embedding: vector(1) },
  ];

  it("names the closest profile when the voice is at least sameFrom alike", () => {
    expect(matchVoice(vector(1, 0, 0.2), profiles)).toEqual({ kind: "same", label: "known:a", similarity: 0.98 });
    expect(matchVoice(vector(0), profiles)).toEqual({ kind: "same", label: "owner", similarity: 1 });
  });

  it("says other when every profile is under otherBelow, or there are none", () => {
    expect(matchVoice(vector(2), profiles)).toEqual({ kind: "other", similarity: 0 });
    expect(matchVoice(vector(2), [])).toEqual({ kind: "other", similarity: null });
  });

  it("says unsure between the two thresholds, naming the closest profile", () => {
    // cos = 1 / sqrt(1 + 2.2^2) = 0.41.
    expect(matchVoice(vector(2, 0, 1 / 2.2), [{ label: "owner", embedding: vector(0) }])).toEqual({ kind: "unsure", label: "owner", similarity: 0.41 });
  });
});

describe("findVoicesInSamples", () => {
  it("hears nothing past the end of the decoded sound or in segments too short to embed", () => {
    expect(findVoicesInSamples(new Float32Array(16_000), [{ start: 0, end: 0.5 }, { start: 5, end: 8 }])).toEqual({ voices: [], unheardSeconds: 3.5, model: SPEAKER_EMBEDDING_MODEL });
  });
});

describe("findVoices", () => {
  it("decodes nothing when there is no speech", async () => {
    const run: typeof runFfmpeg = () => Promise.reject(new Error("not called"));
    expect(await findVoices("/in/clip.mov", { segments: [], workDir: decodes, run })).toEqual({ voices: [], unheardSeconds: 0, model: SPEAKER_EMBEDDING_MODEL });
  });

  it("reads the decoded sound with a fake ffmpeg and removes the decode", async () => {
    const calls: { step: string; args: string[]; signal: AbortSignal | undefined }[] = [];
    const run: typeof runFfmpeg = (step, args, options) => {
      calls.push({ step, args, signal: options?.signal });
      writeFileSync(args.at(-1) ?? "", Buffer.from(new Float32Array(16_000).buffer));
      return Promise.resolve();
    };
    const controller = new AbortController();
    const reading = await findVoices("/in/clip.mov", { segments: [{ start: 2, end: 4 }], workDir: decodes, audioStream: 1, run, signal: controller.signal });
    expect(reading).toEqual({ voices: [], unheardSeconds: 2, model: SPEAKER_EMBEDDING_MODEL });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.step).toBe("decode the sound for speaker recognition");
    expect(calls[0]?.args).toContain("0:a:1");
    expect(calls[0]?.signal).toBe(controller.signal);
    expect(readdirSync(decodes)).toEqual([]);
  });

  it("removes the decode when ffmpeg fails and lets the failure through", async () => {
    const run: typeof runFfmpeg = (_step, args) => {
      writeFileSync(args.at(-1) ?? "", "partial");
      return Promise.reject(new Error("ffmpeg failed: decode the sound for speaker recognition"));
    };
    await expect(findVoices("/in/clip.mov", { segments: [{ start: 0, end: 2 }], workDir: decodes, run })).rejects.toThrow("ffmpeg failed: decode the sound for speaker recognition");
    expect(readdirSync(decodes)).toEqual([]);
  });

  describe.runIf(hasFfmpeg)("on real sound", () => {
    function makeFile(name: string, args: string[]): string {
      const file = join(work, name);
      const made = spawnSync("ffmpeg", ["-v", "error", "-y", ...args, file]);
      expect(made.status, String(made.stderr)).toBe(0);
      return file;
    }

    async function read(file: string) {
      const activity = await detectSpeechActivity(file, { workDir: work });
      return findVoices(file, { segments: activity.segments, workDir: work });
    }

    // A second, deeper voice: the fixture's speech slowed in pitch and formants to 0.7, at its own tempo.
    const deeper = () => makeFile("deeper.wav", ["-i", SPOKEN, "-af", "asetrate=48000*0.7,aresample=48000,atempo=1.4286"]);

    it("hears one voice in the spoken fixture and knows it again from either half", async () => {
      const first = makeFile("first-half.wav", ["-i", SPOKEN, "-t", "6.2"]);
      const second = makeFile("second-half.wav", ["-i", SPOKEN, "-ss", "6.2"]);
      const whole = await read(SPOKEN);
      expect(whole.voices).toHaveLength(1);
      expect(whole.voices[0]?.seconds).toBeGreaterThan(6);
      const profile = { label: "owner", embedding: (await read(first)).voices[0]?.embedding ?? [] };
      const again = (await read(second)).voices[0]?.embedding ?? [];
      expect(matchVoice(again, [profile])).toMatchObject({ kind: "same", label: "owner" });
    }, 120_000);

    it("tells a different voice apart from the profile", async () => {
      const profile = { label: "owner", embedding: (await read(SPOKEN)).voices[0]?.embedding ?? [] };
      const other = await read(deeper());
      expect(other.voices).toHaveLength(1);
      expect(matchVoice(other.voices[0]?.embedding ?? [], [profile])).toMatchObject({ kind: "other" });
    }, 120_000);

    it("hears two voices in a conversation and names only the profile's", async () => {
      const profile = { label: "owner", embedding: (await read(SPOKEN)).voices[0]?.embedding ?? [] };
      const conversation = makeFile("conversation.wav", ["-i", SPOKEN, "-i", deeper(), "-filter_complex", "[0:a]aresample=48000,apad=pad_dur=0.5[a];[a][1:a]concat=n=2:v=0:a=1"]);
      const reading = await read(conversation);
      expect(reading.voices).toHaveLength(2);
      const kinds = reading.voices.map((voice) => matchVoice(voice.embedding, [profile]).kind).sort();
      expect(kinds).toEqual(["other", "same"]);
    }, 180_000);
  });
});
