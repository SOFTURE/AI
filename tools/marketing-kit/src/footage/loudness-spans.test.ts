import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildSoundLoudnessArgs, measureSoundLoudness } from "./segment-level.js";

const FILTER_TAIL = "aformat=sample_rates=48000:channel_layouts=stereo,ebur128=peak=true:framelog=verbose";

describe("buildSoundLoudnessArgs", () => {
  it("measures the whole first audio stream without a span", () => {
    expect(buildSoundLoudnessArgs("a.wav")).toEqual(["-hide_banner", "-nostats", "-v", "verbose", "-i", "a.wav", "-map", "0:a:0", "-vn", "-af", FILTER_TAIL, "-f", "null", "-"]);
  });

  it("trims to one span, given alone or as a list of one", () => {
    const trimmed = `atrim=start=1.5:end=3,asetpts=PTS-STARTPTS,${FILTER_TAIL}`;
    expect(buildSoundLoudnessArgs("a.wav", { start: 1.5, end: 3 })[10]).toBe(trimmed);
    expect(buildSoundLoudnessArgs("a.wav", [{ start: 1.5, end: 3 }])[10]).toBe(trimmed);
  });

  it("joins several spans end to end in one pass", () => {
    const args = buildSoundLoudnessArgs("a.wav", [
      { start: 0, end: 2 },
      { start: 4.25, end: 6 },
    ]);
    expect(args[10]).toBe(`aselect='between(t,0,2)+between(t,4.25,6)',asetpts=N/SR/TB,${FILTER_TAIL}`);
  });

  it("reads the audio stream it is told to", () => {
    expect(buildSoundLoudnessArgs("a.mov", undefined, { audioStream: 1 })[7]).toBe("0:a:1");
    expect(buildSoundLoudnessArgs("a.mov", [{ start: 0, end: 1 }], { audioStream: 2 })[7]).toBe("0:a:2");
  });

  it("refuses a span that ends before it starts, starts before 0 or is not a number", () => {
    const message = "A loudness span must start at 0 s or later and end after its start: 3 to 2 s.";
    expect(() => buildSoundLoudnessArgs("a.wav", { start: 3, end: 2 })).toThrow(message);
    expect(() => buildSoundLoudnessArgs("a.wav", [{ start: 0, end: 1 }, { start: 3, end: 2 }])).toThrow(message);
    expect(() => buildSoundLoudnessArgs("a.wav", { start: 1, end: 1 })).toThrow("A loudness span must start at 0 s or later and end after its start: 1 to 1 s.");
    expect(() => buildSoundLoudnessArgs("a.wav", { start: -1, end: 1 })).toThrow("A loudness span must start at 0 s or later and end after its start: -1 to 1 s.");
    expect(() => buildSoundLoudnessArgs("a.wav", { start: 0, end: Number.NaN })).toThrow("A loudness span must start at 0 s or later and end after its start: 0 to NaN s.");
  });
});

describe("measureSoundLoudness without ffmpeg", () => {
  it("answers null for an empty list of spans without running anything", async () => {
    await expect(measureSoundLoudness("test", "/nowhere/missing.wav", { spans: [] })).resolves.toBeNull();
  });

  it("refuses one span and several spans at once, naming the step", async () => {
    await expect(measureSoundLoudness("Measuring a clip", "a.wav", { span: { start: 0, end: 1 }, spans: [{ start: 0, end: 1 }] })).rejects.toThrow(
      "Measuring a clip: measure either one span or several spans of a.wav, not both.",
    );
  });
});

const hasFfmpeg = spawnSync("ffprobe", ["-version"]).status === 0 && spawnSync("ffmpeg", ["-version"]).status === 0;

describe.runIf(hasFfmpeg)("loudness of spans with ffmpeg", () => {
  let dir = "";
  let speech = "";
  let twoStreams = "";

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "footage-loudness-spans-"));
    // Speech-like stretches (a tone with a slow syllable envelope) at 0-2 s and 4-6 s, a room about 7 dB under them between.
    speech = join(dir, "speech.wav");
    const voice = "0.3*sin(2*PI*220*t)*(0.6+0.4*sin(2*PI*4*t))";
    const room = "0.12*sin(2*PI*220*t)";
    const expression = `if(between(t\\,2\\,4)\\,${room}\\,${voice})`;
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `aevalsrc=${expression}:s=48000:d=6`, "-ac", "2", speech], { encoding: "utf8" });
    expect(made.stderr).toBe("");
    // Two audio streams: the first 12 dB under the second.
    twoStreams = join(dir, "two.mka");
    const both = spawnSync(
      "ffmpeg",
      ["-v", "error", "-y", "-f", "lavfi", "-i", "aevalsrc=0.05*sin(2*PI*300*t):s=48000:d=4", "-f", "lavfi", "-i", "aevalsrc=0.2*sin(2*PI*300*t):s=48000:d=4", "-map", "0", "-map", "1", "-c:a", "pcm_s16le", twoStreams],
      { encoding: "utf8" },
    );
    expect(both.stderr).toBe("");
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const measure = async (file: string, options: Parameters<typeof measureSoundLoudness>[2]) => {
    const measured = await measureSoundLoudness("test", file, options);
    if (measured === null) throw new Error(`${file} is silent`);
    return measured;
  };

  it("measures two speech spans as one sound, without the quiet room between them", async () => {
    const first = await measure(speech, { span: { start: 0, end: 2 } });
    const joined = await measure(speech, {
      spans: [
        { start: 0, end: 2 },
        { start: 4, end: 6 },
      ],
    });
    const whole = await measure(speech, {});
    expect(Math.abs(joined.integrated - first.integrated)).toBeLessThanOrEqual(0.5);
    // The room sits above the relative gate (-10 LU), so the whole file measures lower.
    expect(whole.integrated).toBeLessThan(joined.integrated - 0.5);
    expect(Math.abs(joined.truePeak - first.truePeak)).toBeLessThanOrEqual(0.2);
  }, 60_000);

  it("measures the audio stream it is told to, 12 dB apart", async () => {
    const first = await measure(twoStreams, {});
    const second = await measure(twoStreams, { audioStream: 1 });
    expect(Math.abs(second.integrated - first.integrated - 12.04)).toBeLessThanOrEqual(0.5);
  }, 60_000);

  it("names the step when ffmpeg cannot read the stream", async () => {
    await expect(measureSoundLoudness("Measuring a clip", twoStreams, { audioStream: 5 })).rejects.toThrow(`Measuring a clip: ffmpeg failed measuring ${twoStreams}:`);
  }, 60_000);
});
