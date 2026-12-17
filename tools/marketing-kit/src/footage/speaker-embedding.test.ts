import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { CAMPLUS_WEIGHT_COUNT, compareSpeakers, computeFbank, countFbankFrames, embedSpeaker, loadCamPlusWeights, readCamPlusWeights, readHalfFloats, SPEAKER_EMBEDDING_MODEL, SPEAKER_EMBEDDING_SIZE } from "./speaker-embedding.js";

/** CAM++'s own ONNX model (onnxruntime) on `makeReferenceSignal`, after kaldi-native-fbank's filterbanks (mean removed). */
const ONNX_REFERENCE = JSON.parse(readFileSync(join(import.meta.dirname, "../../tests/fixtures/speakers/campplus-reference.json"), "utf8")) as number[];

/** A deterministic voiced sound (a gliding pitch and its harmonic under a 3 Hz envelope) plus LCG noise, 1.5 s. */
function makeReferenceSignal(): Float32Array {
  const samples = new Float32Array(24_000);
  let seed = 11n;
  for (let index = 0; index < samples.length; index++) {
    seed = (seed * 1103515245n + 12345n) % 2147483648n;
    const pitch = 120 + 30 * Math.sin((2 * Math.PI * 0.7 * index) / 16_000);
    const voiced = 0.2 * Math.sin((2 * Math.PI * pitch * index) / 16_000) + 0.1 * Math.sin((2 * Math.PI * 2.5 * pitch * index) / 16_000);
    const envelope = 0.5 + 0.5 * Math.sin((2 * Math.PI * 3 * index) / 16_000);
    samples[index] = Math.fround(voiced * envelope + (Number(seed) / 2147483648 - 0.5) * 0.1);
  }
  return samples;
}

describe("computeFbank", () => {
  it("gives Kaldi's 80 log mel filterbanks every 10 ms, mean removed, as kaldi-native-fbank does", () => {
    const fbank = computeFbank(makeReferenceSignal());
    expect(fbank.frames).toBe(148);
    // [frame, bank] values from kaldi-native-fbank (dither 0, snip edges, 20 Hz to 8 kHz) with the mean removed.
    const at = (frame: number, bank: number) => fbank.data[bank * fbank.frames + frame] ?? Number.NaN;
    expect(at(0, 0)).toBeCloseTo(0.2991, 3);
    expect(at(10, 5)).toBeCloseTo(4.6717, 3);
    expect(at(50, 40)).toBeCloseTo(0.8248, 3);
    expect(at(100, 79)).toBeCloseTo(-0.2311, 3);
    expect(at(147, 20)).toBeCloseTo(0.3443, 3);
  });

  it("counts only whole 25 ms frames", () => {
    expect(countFbankFrames(0)).toBe(0);
    expect(countFbankFrames(399)).toBe(0);
    expect(countFbankFrames(400)).toBe(1);
    expect(countFbankFrames(559)).toBe(1);
    expect(countFbankFrames(560)).toBe(2);
    expect(computeFbank(new Float32Array(100))).toEqual({ data: new Float32Array(0), frames: 0 });
  });

  it("floors the log of digital silence instead of giving minus infinity", () => {
    const fbank = computeFbank(new Float32Array(1600));
    expect(fbank.frames).toBe(8);
    expect([...fbank.data].every((value) => value === 0)).toBe(true);
  });
});

describe("embedSpeaker", () => {
  it("gives the embedding of CAM++'s ONNX model on the same samples (float16 weights)", () => {
    const embedding = embedSpeaker(makeReferenceSignal());
    expect(embedding).toHaveLength(SPEAKER_EMBEDDING_SIZE);
    expect(ONNX_REFERENCE).toHaveLength(SPEAKER_EMBEDDING_SIZE);
    expect(compareSpeakers(embedding, ONNX_REFERENCE)).toBeGreaterThan(0.9999);
    embedding.forEach((value, index) => {
      expect(Math.abs(value - (ONNX_REFERENCE[index] ?? Number.NaN))).toBeLessThan(0.05);
    });
  });

  it("refuses under 0.2 s of sound", () => {
    expect(() => embedSpeaker(new Float32Array(3000))).toThrow("A speaker embedding needs at least 0.2 s of sound, got 3000 samples.");
  });

  it("reads the shipped weights once, with the count the network needs", () => {
    const weights = loadCamPlusWeights();
    expect(loadCamPlusWeights()).toBe(weights);
    expect(weights.values).toHaveLength(CAMPLUS_WEIGHT_COUNT);
    expect(SPEAKER_EMBEDDING_MODEL).toBe("campplus-voxceleb-3dspeaker");
  });

  it("refuses a weights file of the wrong size", () => {
    expect(() => readCamPlusWeights(new Float32Array(10))).toThrow("The CAM++ weights need 7172512 values, got 10.");
  });
});

describe("readHalfFloats", () => {
  it("reads little-endian float16: normal, subnormal, zero, signs, infinity and NaN", () => {
    const halves = [0x3c00, 0xc000, 0x3555, 0x0001, 0x0000, 0x8000, 0x7c00, 0xfc00, 0x7e00, 0x7bff];
    const bytes = Buffer.alloc(halves.length * 2);
    halves.forEach((half, index) => bytes.writeUInt16LE(half, index * 2));
    const values = readHalfFloats(bytes);
    expect(values[0]).toBe(1);
    expect(values[1]).toBe(-2);
    expect(values[2]).toBeCloseTo(0.33325, 5);
    expect(values[3]).toBeCloseTo(5.960464477539063e-8, 12);
    expect(values[4]).toBe(0);
    expect(Object.is(values[5], -0)).toBe(true);
    expect(values[6]).toBe(Infinity);
    expect(values[7]).toBe(-Infinity);
    expect(values[8]).toBeNaN();
    expect(values[9]).toBe(65504);
  });
});

describe("compareSpeakers", () => {
  it("gives the cosine similarity, and zero when either vector is all zeros", () => {
    expect(compareSpeakers([1, 0], [1, 0])).toBe(1);
    expect(compareSpeakers([1, 0], [0, 2])).toBe(0);
    expect(compareSpeakers([1, 1], [-1, -1])).toBeCloseTo(-1, 10);
    expect(compareSpeakers([0, 0], [1, 1])).toBe(0);
    expect(compareSpeakers([3, 4], [0, 0])).toBe(0);
  });
});
