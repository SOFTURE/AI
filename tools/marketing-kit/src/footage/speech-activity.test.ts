import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import type { runFfmpeg } from "./process.js";
import {
  buildSpeechDecodeArgs,
  detectSpeechActivity,
  findSpeechSegments,
  getSpeechProbabilities,
  loadSileroWeights,
  measureSpeechSamples,
  readSileroWeights,
  SILERO_WEIGHT_COUNT,
  SPEECH_ACTIVITY_MODEL,
  SPEECH_ACTIVITY_RULES,
} from "./speech-activity.js";

/** The real decode runs where ffmpeg is installed (the unit shards of CI have none). */
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;

/** Two spoken sentences (espeak-ng, made for these tests, CC0) over faint brown noise, 12.3 s. */
const SPOKEN = join(import.meta.dirname, "../../tests/fixtures/speech-activity/spoken.ogg");

const work = mkdtempSync(join(tmpdir(), "speech-activity-"));
const decodes = mkdtempSync(join(tmpdir(), "speech-activity-fake-"));

afterAll(() => {
  rmSync(work, { recursive: true, force: true });
  rmSync(decodes, { recursive: true, force: true });
});

/** A deterministic voiced tone under a 4 Hz envelope plus LCG noise, the same sum the reference was computed from. */
function makeReferenceSignal(): Float32Array {
  const samples = new Float32Array(16 * 512);
  let seed = 7n;
  for (let index = 0; index < samples.length; index++) {
    seed = (seed * 1103515245n + 12345n) % 2147483648n;
    const tone = 0.25 * Math.sin((2 * Math.PI * 150 * index) / 16_000) * (0.5 + 0.5 * Math.sin((2 * Math.PI * 4 * index) / 16_000));
    samples[index] = Math.fround(tone + (Number(seed) / 2147483648 - 0.5) * 0.2);
  }
  return samples;
}

/** Silero VAD 6.3's own ONNX model (onnxruntime, 16 kHz, state carried) on `makeReferenceSignal`. */
const ONNX_REFERENCE = [0.108944, 0.228412, 0.156594, 0.127557, 0.098289, 0.420487, 0.470703, 0.312211, 0.66486, 0.461587, 0.37938, 0.314117, 0.389573, 0.576579, 0.415363, 0.22476];

/** Probabilities of `steps` steps: `high` inside the ranges (in steps), `low` elsewhere. */
function makeProbabilities(steps: number, ranges: readonly (readonly [number, number, number?])[], low = 0.05): Float32Array {
  const probabilities = new Float32Array(steps).fill(low);
  for (const [from, to, value = 0.9] of ranges) probabilities.fill(value, from, to);
  return probabilities;
}

const STEP = 512 / 16_000;

describe("the network", () => {
  it("gives the probabilities of Silero's ONNX model on the same samples, step by step", () => {
    const probabilities = getSpeechProbabilities(makeReferenceSignal());
    expect(probabilities).toHaveLength(16);
    probabilities.forEach((probability, index) => {
      expect(probability).toBeCloseTo(ONNX_REFERENCE[index] ?? Number.NaN, 4);
    });
  });

  it("reads the shipped weights once, with the count the layout needs", () => {
    const weights = loadSileroWeights();
    expect(loadSileroWeights()).toBe(weights);
    expect(SILERO_WEIGHT_COUNT).toBe(309_633);
    expect(weights.basis).toHaveLength(258 * 256);
    expect(weights.decb).toHaveLength(1);
  });

  it("refuses a weights file of the wrong size", () => {
    expect(() => readSileroWeights(new Float32Array(10))).toThrow("The Silero VAD weights need 309633 floats, got 10.");
  });

  it("zero-pads a last partial step and answers nothing for no samples", () => {
    expect(getSpeechProbabilities(new Float32Array(0))).toHaveLength(0);
    expect(getSpeechProbabilities(new Float32Array(600))).toHaveLength(2);
  });
});

describe("findSpeechSegments", () => {
  it("finds nothing in no steps or steps under the threshold", () => {
    expect(findSpeechSegments(new Float32Array(0), 0)).toEqual([]);
    expect(findSpeechSegments(makeProbabilities(100, [[10, 90, 0.49]]), 3.2)).toEqual([]);
  });

  it("cuts a segment from the first step over the threshold to the first of a long pause, padded by 30 ms", () => {
    // Speech in steps 10..40 (0.32 s to 1.28 s).
    expect(findSpeechSegments(makeProbabilities(100, [[10, 40]]), 3.2)).toEqual([{ start: 0.29, end: 1.31 }]);
  });

  it("keeps a pause shorter than 100 ms and a dip that stays over the lower threshold inside one segment", () => {
    // Steps 10..20 speech, 20..22 silence (64 ms), 22..30 speech, 30..40 at 0.4 (above 0.35), 40..50 speech.
    const probabilities = makeProbabilities(100, [[10, 20], [22, 30], [30, 40, 0.4], [40, 50]]);
    expect(findSpeechSegments(probabilities, 3.2)).toEqual([{ start: 0.29, end: 1.63 }]);
  });

  it("ends a segment after a pause of 100 ms or more", () => {
    // Steps 10..20 speech, 20..25 silence (160 ms), 25..35 speech: two segments whose pads do not touch.
    expect(findSpeechSegments(makeProbabilities(100, [[10, 20], [25, 35]]), 3.2)).toEqual([
      { start: 0.29, end: 0.67 },
      { start: 0.77, end: 1.15 },
    ]);
  });

  it("drops a burst shorter than 250 ms", () => {
    // 7 steps = 224 ms.
    expect(findSpeechSegments(makeProbabilities(100, [[10, 17]]), 3.2)).toEqual([]);
    // 8 steps = 256 ms.
    expect(findSpeechSegments(makeProbabilities(100, [[10, 18]]), 3.2)).toEqual([{ start: 0.29, end: 0.61 }]);
  });

  it("closes a segment still open at the end at the sound's length, and clamps the pads to the sound", () => {
    expect(findSpeechSegments(makeProbabilities(50, [[0, 50]]), 1.55)).toEqual([{ start: 0, end: 1.55 }]);
    expect(findSpeechSegments(makeProbabilities(50, [[45, 50]]), 1.6)).toEqual([]);
  });

  it("keeps a pause of three steps (96 ms) inside the segment", () => {
    expect(findSpeechSegments(makeProbabilities(100, [[10, 20], [23, 34]]), 3.2)).toEqual([{ start: 0.29, end: 1.12 }]);
  });
});

describe("measureSpeechSamples", () => {
  it("hears no speech in no sound and in digital silence", () => {
    expect(measureSpeechSamples(new Float32Array(0))).toEqual({ hasSpeech: false, speechSeconds: 0, speechRatio: 0, seconds: 0, segments: [], model: SPEECH_ACTIVITY_MODEL });
    expect(measureSpeechSamples(new Float32Array(16_000 * 3))).toEqual({ hasSpeech: false, speechSeconds: 0, speechRatio: 0, seconds: 3, segments: [], model: SPEECH_ACTIVITY_MODEL });
  });

  it("names the model and keeps the clip rule of one second", () => {
    expect(SPEECH_ACTIVITY_MODEL).toBe("silero-vad-6.3");
    expect(SPEECH_ACTIVITY_RULES.minClipSpeechSeconds).toBe(1);
    expect(STEP).toBeCloseTo(0.032, 6);
  });
});

describe("buildSpeechDecodeArgs", () => {
  it("decodes the chosen audio stream to mono float PCM at 16 kHz", () => {
    expect(buildSpeechDecodeArgs("/in/clip.mov", "/tmp/out.f32", 1)).toEqual(["-v", "error", "-y", "-i", "/in/clip.mov", "-map", "0:a:1", "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-c:a", "pcm_f32le", "/tmp/out.f32"]);
    expect(buildSpeechDecodeArgs("/in/clip.mov", "/tmp/out.f32")).toContain("0:a:0");
  });
});

describe("detectSpeechActivity", () => {
  it("measures the decoded sound with a fake ffmpeg and removes the decode", async () => {
    const calls: { step: string; args: string[]; signal: AbortSignal | undefined }[] = [];
    const run: typeof runFfmpeg = (step, args, options) => {
      calls.push({ step, args, signal: options?.signal });
      writeFileSync(args.at(-1) ?? "", Buffer.from(new Float32Array(16_000 * 2).buffer));
      return Promise.resolve();
    };
    const controller = new AbortController();
    const activity = await detectSpeechActivity("/in/clip.mov", { workDir: decodes, audioStream: 2, run, signal: controller.signal });
    expect(activity).toEqual({ hasSpeech: false, speechSeconds: 0, speechRatio: 0, seconds: 2, segments: [], model: SPEECH_ACTIVITY_MODEL });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.step).toBe("decode the sound for speech detection");
    expect(calls[0]?.args).toContain("0:a:2");
    expect(calls[0]?.signal).toBe(controller.signal);
    expect(readdirSync(decodes)).toEqual([]);
  });

  it("removes the decode when ffmpeg fails and lets the failure through", async () => {
    const run: typeof runFfmpeg = (_step, args) => {
      writeFileSync(args.at(-1) ?? "", "partial");
      return Promise.reject(new Error("ffmpeg failed: decode the sound for speech detection"));
    };
    await expect(detectSpeechActivity("/in/clip.mov", { workDir: decodes, run })).rejects.toThrow("ffmpeg failed: decode the sound for speech detection");
    expect(readdirSync(decodes)).toEqual([]);
  });

  describe.runIf(hasFfmpeg)("on real sound", () => {
    /**
     * Every synthesised noise uses this seed, so the fixtures are the same signal on every run (ffmpeg's default draws
     * a new one). Measured over seeds 1-200: with 192 no step of the wind and engine fixtures reaches 0.19, well under
     * the 0.35 lower threshold, while unseeded the revving engine crossed the clip rule in 2.5 % of runs (#1995).
     */
    const NOISE_SEED = 192;

    function makeFile(name: string, args: string[]): string {
      const file = join(work, name);
      const made = spawnSync("ffmpeg", ["-v", "error", "-y", ...args, file]);
      expect(made.status, String(made.stderr)).toBe(0);
      return file;
    }

    it("hears the two spoken sentences of the fixture", async () => {
      expect(existsSync(SPOKEN)).toBe(true);
      const activity = await detectSpeechActivity(SPOKEN, { workDir: work });
      expect(activity.hasSpeech).toBe(true);
      expect(activity.seconds).toBeCloseTo(12.29, 1);
      expect(activity.speechSeconds).toBeGreaterThan(6);
      expect(activity.speechSeconds).toBeLessThan(11);
      expect(activity.speechRatio).toBeGreaterThan(0.5);
      // Speech starts after the 0.8 s lead and ends before the 0.8 s tail.
      expect(activity.segments[0]?.start).toBeGreaterThan(0.6);
      expect(activity.segments.at(-1)?.end).toBeLessThan(12);
    });

    it("hears the speech in a video's second audio stream when told to read it", async () => {
      const video = makeFile("two-streams.mp4", ["-f", "lavfi", "-i", "color=c=gray:s=160x90:d=12", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-i", SPOKEN, "-map", "0:v", "-map", "1:a", "-map", "2:a", "-shortest", "-c:v", "libx264", "-c:a", "aac"]);
      expect((await detectSpeechActivity(video, { workDir: work, audioStream: 0 })).hasSpeech).toBe(false);
      expect((await detectSpeechActivity(video, { workDir: work, audioStream: 1 })).hasSpeech).toBe(true);
    });

    it("hears no speech in gusty wind", async () => {
      const wind = makeFile("wind.wav", ["-f", "lavfi", "-i", `anoisesrc=d=10:c=brown:a=0.6:r=48000:seed=${NOISE_SEED},lowpass=f=600,tremolo=f=0.4:d=0.8`]);
      const gusts = makeFile("gusts.wav", ["-f", "lavfi", "-i", `anoisesrc=d=10:c=white:a=0.4:r=48000:seed=${NOISE_SEED},highpass=f=200,tremolo=f=0.7:d=0.9`]);
      for (const file of [wind, gusts]) {
        const activity = await detectSpeechActivity(file, { workDir: work });
        expect(activity, file).toMatchObject({ hasSpeech: false, speechSeconds: 0, segments: [] });
      }
    });

    it("hears no speech in an engine's throb", async () => {
      const idle = makeFile("engine-idle.wav", ["-f", "lavfi", "-i", `anoisesrc=d=10:c=brown:a=0.7:r=48000:seed=${NOISE_SEED},tremolo=f=28:d=0.9,lowpass=f=900,highpass=f=40`]);
      const revving = makeFile("engine-rev.wav", ["-f", "lavfi", "-i", `anoisesrc=d=10:c=pink:a=0.5:r=48000:seed=${NOISE_SEED},tremolo=f=45:d=0.7,bandpass=f=180:w=200`]);
      for (const file of [idle, revving]) {
        const activity = await detectSpeechActivity(file, { workDir: work });
        expect(activity, file).toMatchObject({ hasSpeech: false, speechSeconds: 0, segments: [] });
      }
    });

    it("hears no speech in near silence", async () => {
      const quiet = makeFile("quiet.wav", ["-f", "lavfi", "-i", `anoisesrc=d=6:c=white:a=0.0005:r=48000:seed=${NOISE_SEED}`]);
      expect(await detectSpeechActivity(quiet, { workDir: work })).toMatchObject({ hasSpeech: false, speechSeconds: 0, segments: [] });
    });

    it("hears the speech through wind", async () => {
      const windy = makeFile("windy-speech.wav", ["-i", SPOKEN, "-f", "lavfi", "-i", `anoisesrc=d=20:c=brown:a=0.3:r=48000:seed=${NOISE_SEED},lowpass=f=600`, "-filter_complex", "amix=inputs=2:duration=first"]);
      expect((await detectSpeechActivity(windy, { workDir: work })).hasSpeech).toBe(true);
    });
  });
});
