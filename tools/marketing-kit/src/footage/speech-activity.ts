import { readFileSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { runFfmpeg } from "./process.js";
import { readMonoFloats } from "./sound-map.js";

/**
 * Voice activity detection on a clip's sound: is anyone speaking, and when. The detector is Silero VAD (MIT, see
 * `models/LICENSE-silero-vad.txt` and NOTICE), its 16 kHz network run in plain TypeScript from the weights in
 * `models/silero-vad-16k.f32`, so it needs no native module, no runtime and no network: ffmpeg decodes the sound to
 * mono 16 kHz floats, the network gives one speech probability per 32 ms, and the segments are cut from them the way
 * Silero's own `get_speech_timestamps` does (start at `threshold`, end after `minSilenceSeconds` under
 * `negThreshold`, drop segments under `minSpeechSeconds`, pad each by `padSeconds`). Wind, engine and street noise
 * stay under the threshold; a steady musical tone or a hum with harmonics can pass it, which is why a clip counts as
 * speaking only with `minClipSpeechSeconds` of speech in all.
 */
export const SPEECH_ACTIVITY_RULES = {
  /** The rate the network reads, Hz. */
  sampleRate: 16_000,
  /** Samples per step of the network (32 ms). */
  chunkSamples: 512,
  /** Samples of the previous step each step also sees. */
  contextSamples: 64,
  /** A step at or above this probability starts or continues speech. */
  threshold: 0.5,
  /** Speech ends only after the probability falls under this. */
  negThreshold: 0.35,
  /** A segment shorter than this is dropped, seconds. */
  minSpeechSeconds: 0.25,
  /** A pause shorter than this does not end a segment, seconds. */
  minSilenceSeconds: 0.1,
  /** Each segment is widened by this on both sides, seconds. */
  padSeconds: 0.03,
  /** A clip speaks when its segments add up to at least this, seconds. */
  minClipSpeechSeconds: 1,
} as const;

/** The detector's name as stored with each measurement. */
export const SPEECH_ACTIVITY_MODEL = "silero-vad-6.3";

/** A stretch of speech, in seconds from the start of the sound. */
export interface SpeechSegment {
  start: number;
  end: number;
}

/** What the detector heard in one sound. */
export interface SpeechActivity {
  /** At least `minClipSpeechSeconds` of speech. */
  hasSpeech: boolean;
  /** The segments' total length, seconds. */
  speechSeconds: number;
  /** `speechSeconds` over the sound's length, 0 to 1. */
  speechRatio: number;
  /** The length of the sound the detector read, seconds. */
  seconds: number;
  segments: SpeechSegment[];
  /** `SPEECH_ACTIVITY_MODEL`. */
  model: string;
}

/** The network's weights, in the order `models/silero-vad-16k.f32` stores them. */
const LAYOUT = [
  ["basis", 258 * 256],
  ["enc0w", 128 * 129 * 3],
  ["enc0b", 128],
  ["enc1w", 64 * 128 * 3],
  ["enc1b", 64],
  ["enc2w", 64 * 64 * 3],
  ["enc2b", 64],
  ["enc3w", 128 * 64 * 3],
  ["enc3b", 128],
  ["wih", 512 * 128],
  ["whh", 512 * 128],
  ["bih", 512],
  ["bhh", 512],
  ["decw", 128],
  ["decb", 1],
] as const;

type WeightName = (typeof LAYOUT)[number][0];

/** The weights of the 16 kHz network. */
export type SileroWeights = Readonly<Record<WeightName, Float32Array>>;

/** The number of floats in a weights file. */
export const SILERO_WEIGHT_COUNT = LAYOUT.reduce((sum, [, size]) => sum + size, 0);

/** Splits the floats of a weights file into the network's tensors; throws when the count is wrong. */
export function readSileroWeights(floats: Float32Array): SileroWeights {
  if (floats.length !== SILERO_WEIGHT_COUNT) throw new Error(`The Silero VAD weights need ${String(SILERO_WEIGHT_COUNT)} floats, got ${String(floats.length)}.`);
  const weights: Partial<Record<WeightName, Float32Array>> = {};
  let offset = 0;
  for (const [name, size] of LAYOUT) {
    weights[name] = floats.subarray(offset, offset + size);
    offset += size;
  }
  return weights as SileroWeights;
}

/** The weights file shipped with the kit: a path joined to this module's own, as `draft.ts` finds its font. */
export const SILERO_WEIGHTS_FILE = join(dirname(fileURLToPath(import.meta.url)), "../../models/silero-vad-16k.f32");

let shipped: SileroWeights | null = null;

/** The kit's own weights, read once. */
export function loadSileroWeights(): SileroWeights {
  if (shipped === null) {
    const bytes = readFileSync(SILERO_WEIGHTS_FILE);
    shipped = readSileroWeights(readMonoFloats(bytes));
  }
  return shipped;
}

/** A 1-D convolution of `input` (`channels` rows of `length`), kernel 3, padding 1, then ReLU. */
function convolveRelu(input: Float32Array, shape: { channels: number; length: number; outputs: number; stride: number }, weight: Float32Array, bias: Float32Array): { data: Float32Array; length: number } {
  const { channels, length, outputs, stride } = shape;
  const outLength = Math.floor((length + 2 - 3) / stride) + 1;
  const data = new Float32Array(outputs * outLength);
  for (let out = 0; out < outputs; out++) {
    for (let t = 0; t < outLength; t++) {
      let sum = bias[out] ?? 0;
      const start = t * stride - 1;
      for (let channel = 0; channel < channels; channel++) {
        const row = channel * length;
        const kernel = (out * channels + channel) * 3;
        for (let k = 0; k < 3; k++) {
          const at = start + k;
          if (at >= 0 && at < length) sum += (weight[kernel + k] ?? 0) * (input[row + at] ?? 0);
        }
      }
      data[out * outLength + t] = sum > 0 ? sum : 0;
    }
  }
  return { data, length: outLength };
}

function sigmoid(value: number): number {
  return 1 / (1 + Math.exp(-value));
}

/** The network as a stateful reader: one speech probability per step of `chunkSamples`. */
export interface SileroStepper {
  /** The probability of speech in the next 512 samples. */
  step(chunk: Float32Array): number;
}

const FFT_BINS = 129;
const FRAME = 256;
const HOP = 128;

/** A fresh reader over `weights` (its LSTM state and context start at zero, as Silero's `reset_states`). */
export function createSileroStepper(weights: SileroWeights): SileroStepper {
  const { chunkSamples, contextSamples } = SPEECH_ACTIVITY_RULES;
  const hidden = new Float32Array(128);
  const cell = new Float32Array(128);
  const context = new Float32Array(contextSamples);
  const input = new Float32Array(contextSamples + chunkSamples + contextSamples);
  const gates = new Float32Array(512);
  return {
    step(chunk) {
      const size = contextSamples + chunkSamples;
      input.set(context, 0);
      for (let index = 0; index < chunkSamples; index++) input[contextSamples + index] = chunk[index] ?? 0;
      // Reflect padding of 64 samples on the right, the edge sample excluded.
      for (let index = 0; index < contextSamples; index++) input[size + index] = input[size - 2 - index] ?? 0;
      context.set(input.subarray(chunkSamples, size));
      // The STFT as the network's own convolution: 258 filters (real and imaginary of 129 bins) of 256 samples.
      const frames = (input.length - FRAME) / HOP + 1;
      const magnitude = new Float32Array(FFT_BINS * frames);
      for (let frame = 0; frame < frames; frame++) {
        const from = frame * HOP;
        for (let bin = 0; bin < FFT_BINS; bin++) {
          let real = 0;
          let imaginary = 0;
          const realRow = bin * FRAME;
          const imaginaryRow = (bin + FFT_BINS) * FRAME;
          for (let k = 0; k < FRAME; k++) {
            const sample = input[from + k] ?? 0;
            real += (weights.basis[realRow + k] ?? 0) * sample;
            imaginary += (weights.basis[imaginaryRow + k] ?? 0) * sample;
          }
          magnitude[bin * frames + frame] = Math.sqrt(real * real + imaginary * imaginary);
        }
      }
      let layer = convolveRelu(magnitude, { channels: FFT_BINS, length: frames, outputs: 128, stride: 1 }, weights.enc0w, weights.enc0b);
      layer = convolveRelu(layer.data, { channels: 128, length: layer.length, outputs: 64, stride: 2 }, weights.enc1w, weights.enc1b);
      layer = convolveRelu(layer.data, { channels: 64, length: layer.length, outputs: 64, stride: 2 }, weights.enc2w, weights.enc2b);
      layer = convolveRelu(layer.data, { channels: 64, length: layer.length, outputs: 128, stride: 1 }, weights.enc3w, weights.enc3b);
      // The LSTM cell reads the first (only) time step: gates in the order input, forget, cell, output.
      for (let gate = 0; gate < 512; gate++) {
        let sum = (weights.bih[gate] ?? 0) + (weights.bhh[gate] ?? 0);
        const row = gate * 128;
        for (let index = 0; index < 128; index++) sum += (weights.wih[row + index] ?? 0) * (layer.data[index * layer.length] ?? 0) + (weights.whh[row + index] ?? 0) * (hidden[index] ?? 0);
        gates[gate] = sum;
      }
      let logit = weights.decb[0] ?? 0;
      for (let index = 0; index < 128; index++) {
        const next = sigmoid(gates[128 + index] ?? 0) * (cell[index] ?? 0) + sigmoid(gates[index] ?? 0) * Math.tanh(gates[256 + index] ?? 0);
        cell[index] = next;
        const out = sigmoid(gates[384 + index] ?? 0) * Math.tanh(next);
        hidden[index] = out;
        logit += (weights.decw[index] ?? 0) * (out > 0 ? out : 0);
      }
      return sigmoid(logit);
    },
  };
}

/** The speech probability of every full 32 ms step of `samples` (mono, 16 kHz); a last partial step is zero-padded. */
export function getSpeechProbabilities(samples: Float32Array, weights: SileroWeights = loadSileroWeights()): Float32Array {
  const { chunkSamples } = SPEECH_ACTIVITY_RULES;
  const stepper = createSileroStepper(weights);
  const steps = Math.ceil(samples.length / chunkSamples);
  const probabilities = new Float32Array(steps);
  for (let index = 0; index < steps; index++) {
    probabilities[index] = stepper.step(samples.subarray(index * chunkSamples, (index + 1) * chunkSamples));
  }
  return probabilities;
}

function r2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** The segments of speech in `probabilities` (one per step) over a sound of `seconds`. */
export function findSpeechSegments(probabilities: Float32Array, seconds: number): SpeechSegment[] {
  const { chunkSamples, sampleRate, threshold, negThreshold, minSpeechSeconds, minSilenceSeconds, padSeconds } = SPEECH_ACTIVITY_RULES;
  const step = chunkSamples / sampleRate;
  const raw: SpeechSegment[] = [];
  let start: number | null = null;
  let silenceFrom: number | null = null;
  probabilities.forEach((probability, index) => {
    const time = index * step;
    if (probability >= threshold) silenceFrom = null;
    if (start === null) {
      if (probability >= threshold) start = time;
      return;
    }
    if (probability >= negThreshold) return;
    silenceFrom ??= time;
    if (time - silenceFrom < minSilenceSeconds) return;
    if (silenceFrom - start >= minSpeechSeconds) raw.push({ start, end: silenceFrom });
    start = null;
    silenceFrom = null;
  });
  if (start !== null) {
    const end = Math.min(seconds, probabilities.length * step);
    if (end - start >= minSpeechSeconds) raw.push({ start, end });
  }
  // A segment ends only after 100 ms under the lower threshold, so the 30 ms pads of two segments never meet.
  const padded = raw.map((segment) => ({ start: Math.max(0, segment.start - padSeconds), end: Math.min(seconds, segment.end + padSeconds) }));
  return padded.map((segment) => ({ start: r2(segment.start), end: r2(segment.end) }));
}

/** What the detector hears in `samples` (mono, 16 kHz). */
export function measureSpeechSamples(samples: Float32Array, weights: SileroWeights = loadSileroWeights()): SpeechActivity {
  const seconds = samples.length / SPEECH_ACTIVITY_RULES.sampleRate;
  const segments = findSpeechSegments(getSpeechProbabilities(samples, weights), seconds);
  const speechSeconds = r2(segments.reduce((sum, segment) => sum + segment.end - segment.start, 0));
  return {
    hasSpeech: speechSeconds >= SPEECH_ACTIVITY_RULES.minClipSpeechSeconds,
    speechSeconds,
    speechRatio: seconds === 0 ? 0 : Math.min(1, Math.round((speechSeconds / seconds) * 1000) / 1000),
    seconds: r2(seconds),
    segments,
    model: SPEECH_ACTIVITY_MODEL,
  };
}

/** The ffmpeg arguments that decode one audio stream of `file` to mono float PCM at 16 kHz in `output`. */
export function buildSpeechDecodeArgs(file: string, output: string, audioStream = 0): string[] {
  return ["-v", "error", "-y", "-i", file, "-map", `0:a:${String(audioStream)}`, "-vn", "-ac", "1", "-ar", String(SPEECH_ACTIVITY_RULES.sampleRate), "-f", "f32le", "-c:a", "pcm_f32le", output];
}

export interface DetectSpeechOptions {
  /** A folder the decode may write in; its file is removed after. */
  workDir: string;
  /** The audio stream to read (`FootageProbe.audioStream`), the first by default. */
  audioStream?: number;
  signal?: AbortSignal;
  /** Runs ffmpeg; `runFfmpeg` by default (tests pass a fake). */
  run?: typeof runFfmpeg;
  /** The network's weights; the kit's own by default. */
  weights?: SileroWeights;
}

let decodeCount = 0;

/** What the detector hears in an audio or video file's sound. Throws naming the step when ffmpeg fails. */
export async function detectSpeechActivity(file: string, options: DetectSpeechOptions): Promise<SpeechActivity> {
  decodeCount += 1;
  const output = join(options.workDir, `speech-activity-${String(process.pid)}-${String(decodeCount)}.f32`);
  const run = options.run ?? runFfmpeg;
  try {
    await run("decode the sound for speech detection", buildSpeechDecodeArgs(file, output, options.audioStream), { output, ...(options.signal === undefined ? {} : { signal: options.signal }) });
    return measureSpeechSamples(readMonoFloats(await readFile(output)), options.weights ?? loadSileroWeights());
  } finally {
    await rm(output, { force: true });
  }
}
