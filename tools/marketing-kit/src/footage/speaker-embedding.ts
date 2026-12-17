import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Speaker embeddings: a vector per stretch of speech that is close (by cosine) for one voice and far for different
 * voices. The network is CAM++ (3D-Speaker, trained on VoxCeleb, Apache 2.0, see `models/LICENSE-campplus.txt` and
 * NOTICE), run in plain TypeScript from the weights in `models/campplus-voxceleb-16k.f16`, so it needs no native module,
 * no runtime and no network. Its input is 80 Kaldi filterbanks (25 ms frames every 10 ms) with the mean over time
 * removed, as 3D-Speaker computes them; its output is 512 numbers.
 */
export const SPEAKER_EMBEDDING_MODEL = "campplus-voxceleb-3dspeaker";

/** The rate the network reads, Hz. */
export const SPEAKER_SAMPLE_RATE = 16_000;

/** The length of an embedding. */
export const SPEAKER_EMBEDDING_SIZE = 512;

const MEL_BINS = 80;
const FRAME_SAMPLES = 400;
const FRAME_SHIFT = 160;
const FFT_SIZE = 512;
const PREEMPHASIS = 0.97;
const LOW_FREQUENCY = 20;
const LOG_FLOOR = 1.1920928955078125e-7;

/** The number of filterbank frames of `samples` samples (Kaldi's `snip_edges`: only whole frames). */
export function countFbankFrames(samples: number): number {
  return samples < FRAME_SAMPLES ? 0 : 1 + Math.floor((samples - FRAME_SAMPLES) / FRAME_SHIFT);
}

function melScale(frequency: number): number {
  return 1127 * Math.log(1 + frequency / 700);
}

interface MelBank {
  readonly first: number;
  readonly weights: Float32Array;
}

let melBanks: readonly MelBank[] | null = null;

/** Kaldi's triangular mel filters over the 256 positive FFT bins (20 Hz to 8 kHz). */
function getMelBanks(): readonly MelBank[] {
  if (melBanks !== null) return melBanks;
  const binWidth = SPEAKER_SAMPLE_RATE / FFT_SIZE;
  const low = melScale(LOW_FREQUENCY);
  const high = melScale(SPEAKER_SAMPLE_RATE / 2);
  const delta = (high - low) / (MEL_BINS + 1);
  const banks: MelBank[] = [];
  for (let bin = 0; bin < MEL_BINS; bin++) {
    const left = low + bin * delta;
    const center = left + delta;
    const right = center + delta;
    const weights: number[] = [];
    let first = -1;
    for (let index = 0; index < FFT_SIZE / 2; index++) {
      const mel = melScale(binWidth * index);
      if (mel <= left || mel >= right) continue;
      if (first < 0) first = index;
      weights[index - first] = mel <= center ? (mel - left) / (center - left) : (right - mel) / (right - center);
    }
    banks.push({ first, weights: Float32Array.from(weights) });
  }
  melBanks = banks;
  return banks;
}

let povey: Float32Array | null = null;

function getPoveyWindow(): Float32Array {
  povey ??= Float32Array.from({ length: FRAME_SAMPLES }, (_, index) => Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * index) / (FRAME_SAMPLES - 1)), 0.85));
  return povey;
}

/** An in-place radix-2 FFT of `real`/`imaginary` (length a power of two). */
function transform(real: Float64Array, imaginary: Float64Array): void {
  const size = real.length;
  for (let index = 1, swap = 0; index < size; index++) {
    let bit = size >> 1;
    for (; swap & bit; bit >>= 1) swap ^= bit;
    swap ^= bit;
    if (index < swap) {
      [real[index], real[swap]] = [real[swap] ?? 0, real[index] ?? 0];
      [imaginary[index], imaginary[swap]] = [imaginary[swap] ?? 0, imaginary[index] ?? 0];
    }
  }
  for (let length = 2; length <= size; length <<= 1) {
    const angle = (-2 * Math.PI) / length;
    for (let start = 0; start < size; start += length) {
      for (let k = 0; k < length / 2; k++) {
        const cos = Math.cos(angle * k);
        const sin = Math.sin(angle * k);
        const a = start + k;
        const b = a + length / 2;
        const re = (real[b] ?? 0) * cos - (imaginary[b] ?? 0) * sin;
        const im = (real[b] ?? 0) * sin + (imaginary[b] ?? 0) * cos;
        real[b] = (real[a] ?? 0) - re;
        imaginary[b] = (imaginary[a] ?? 0) - im;
        real[a] = (real[a] ?? 0) + re;
        imaginary[a] = (imaginary[a] ?? 0) + im;
      }
    }
  }
}

/**
 * The network's input: 80 log mel filterbanks per 10 ms of `samples` (mono, 16 kHz, -1 to 1), Kaldi's defaults with no
 * dither (Povey window, pre-emphasis 0.97, DC removed), the mean of each bank over time removed. Stored bank-major
 * (`bank * frames + frame`).
 */
export function computeFbank(samples: Float32Array): { readonly data: Float32Array; readonly frames: number } {
  const frames = countFbankFrames(samples.length);
  const data = new Float32Array(MEL_BINS * frames);
  const window = getPoveyWindow();
  const banks = getMelBanks();
  const real = new Float64Array(FFT_SIZE);
  const imaginary = new Float64Array(FFT_SIZE);
  const frame = new Float64Array(FRAME_SAMPLES);
  const power = new Float64Array(FFT_SIZE / 2);
  for (let index = 0; index < frames; index++) {
    const from = index * FRAME_SHIFT;
    let mean = 0;
    for (let k = 0; k < FRAME_SAMPLES; k++) mean += samples[from + k] ?? 0;
    mean /= FRAME_SAMPLES;
    for (let k = 0; k < FRAME_SAMPLES; k++) frame[k] = (samples[from + k] ?? 0) - mean;
    for (let k = FRAME_SAMPLES - 1; k > 0; k--) frame[k] = (frame[k] ?? 0) - PREEMPHASIS * (frame[k - 1] ?? 0);
    frame[0] = (frame[0] ?? 0) * (1 - PREEMPHASIS);
    real.fill(0);
    imaginary.fill(0);
    for (let k = 0; k < FRAME_SAMPLES; k++) real[k] = (frame[k] ?? 0) * (window[k] ?? 0);
    transform(real, imaginary);
    for (let k = 0; k < FFT_SIZE / 2; k++) power[k] = (real[k] ?? 0) ** 2 + (imaginary[k] ?? 0) ** 2;
    banks.forEach((bank, bin) => {
      let energy = 0;
      for (let k = 0; k < bank.weights.length; k++) energy += (bank.weights[k] ?? 0) * (power[bank.first + k] ?? 0);
      data[bin * frames + index] = Math.log(Math.max(energy, LOG_FLOOR));
    });
  }
  for (let bin = 0; bin < MEL_BINS; bin++) {
    const row = data.subarray(bin * frames, (bin + 1) * frames);
    let mean = 0;
    for (const value of row) mean += value;
    mean /= Math.max(frames, 1);
    for (let index = 0; index < frames; index++) row[index] = (row[index] ?? 0) - mean;
  }
  return { data, frames };
}

/** The network's parameters, read in the order of `scripts/campplus-weights.py` (ONNX graph order). */
export interface CamPlusWeights {
  /** Every Conv's weight then bias, and every BatchNorm's scale then shift, one after another. */
  readonly values: Float32Array;
}

/** The dense blocks: layers, dilation. */
const BLOCKS = [
  { layers: 12, dilation: 1 },
  { layers: 24, dilation: 2 },
  { layers: 16, dilation: 2 },
] as const;
const GROWTH = 32;
const BOTTLENECK = 128;
const SEGMENT_FRAMES = 100;

/** The number of values the network reads (`scripts/campplus-weights.py` prints it). */
export const CAMPLUS_WEIGHT_COUNT = 7_172_512;

/** Reads weights one tensor after another. */
class WeightCursor {
  private offset = 0;

  constructor(private readonly values: Float32Array) {}

  take(size: number): Float32Array {
    const part = this.values.subarray(this.offset, this.offset + size);
    this.offset += size;
    return part;
  }

  conv(outputs: number, inputs: number, kernel: number): { weight: Float32Array; bias: Float32Array } {
    return { weight: this.take(outputs * inputs * kernel), bias: this.take(outputs) };
  }

  batchNorm(channels: number): { scale: Float32Array; shift: Float32Array } {
    return { scale: this.take(channels), shift: this.take(channels) };
  }

  get read(): number {
    return this.offset;
  }
}

/** Splits a weights file's values; throws when the count is wrong. */
export function readCamPlusWeights(values: Float32Array): CamPlusWeights {
  if (values.length !== CAMPLUS_WEIGHT_COUNT) throw new Error(`The CAM++ weights need ${String(CAMPLUS_WEIGHT_COUNT)} values, got ${String(values.length)}.`);
  return { values };
}

/** Little-endian float16 values as float32. */
export function readHalfFloats(bytes: Buffer): Float32Array {
  const values = new Float32Array(Math.floor(bytes.length / 2));
  for (let index = 0; index < values.length; index++) {
    const half = bytes.readUInt16LE(index * 2);
    const sign = half & 0x8000 ? -1 : 1;
    const exponent = (half >> 10) & 0x1f;
    const fraction = half & 0x3ff;
    values[index] = exponent === 0 ? sign * fraction * 2 ** -24 : exponent === 31 ? (fraction === 0 ? sign * Infinity : Number.NaN) : sign * (1 + fraction / 1024) * 2 ** (exponent - 15);
  }
  return values;
}

/** The weights file shipped with the kit. */
export const CAMPLUS_WEIGHTS_FILE = join(dirname(fileURLToPath(import.meta.url)), "../../models/campplus-voxceleb-16k.f16");

let shipped: CamPlusWeights | null = null;

/** The kit's own weights, read once. */
export function loadCamPlusWeights(): CamPlusWeights {
  shipped ??= readCamPlusWeights(readHalfFloats(readFileSync(CAMPLUS_WEIGHTS_FILE)));
  return shipped;
}

interface Map2d {
  readonly data: Float32Array;
  readonly channels: number;
  readonly height: number;
  readonly width: number;
}

/**
 * `out[o][p] = bias[o] + sum_d weight[o][d] * columns[p][d]`: every convolution below lays its input out as one row of
 * `depth` values per output position (im2col), so the inner loop is a dot product kept in registers, four outputs at a
 * time over one row.
 */
function multiplyColumns(columns: Float32Array, positions: number, layer: { weight: Float32Array; bias: Float32Array | null; outputs: number }): Float32Array {
  const { weight, bias, outputs } = layer;
  const depth = weight.length / outputs;
  const out = new Float32Array(outputs * positions);
  for (let position = 0; position < positions; position++) {
    const row = position * depth;
    let o = 0;
    for (; o + 4 <= outputs; o += 4) {
      const w0 = o * depth;
      const w1 = w0 + depth;
      const w2 = w1 + depth;
      const w3 = w2 + depth;
      let s0 = 0;
      let s1 = 0;
      let s2 = 0;
      let s3 = 0;
      for (let d = 0; d < depth; d++) {
        const x = columns[row + d] as number;
        s0 += (weight[w0 + d] as number) * x;
        s1 += (weight[w1 + d] as number) * x;
        s2 += (weight[w2 + d] as number) * x;
        s3 += (weight[w3 + d] as number) * x;
      }
      out[o * positions + position] = s0 + (bias?.[o] ?? 0);
      out[(o + 1) * positions + position] = s1 + (bias?.[o + 1] ?? 0);
      out[(o + 2) * positions + position] = s2 + (bias?.[o + 2] ?? 0);
      out[(o + 3) * positions + position] = s3 + (bias?.[o + 3] ?? 0);
    }
    for (; o < outputs; o++) {
      let sum = bias?.[o] ?? 0;
      const w = o * depth;
      for (let d = 0; d < depth; d++) sum += (weight[w + d] as number) * (columns[row + d] as number);
      out[o * positions + position] = sum;
    }
  }
  return out;
}

/** A 2-D convolution (3x3 padding 1, or 1x1), stride `stride` along the height (frequency) only, optional ReLU. */
function conv2d(input: Map2d, layer: { weight: Float32Array; bias: Float32Array; outputs: number; kernel: 1 | 3; stride: number; relu: boolean }): Map2d {
  const { channels, height, width } = input;
  const { kernel, stride } = layer;
  const pad = kernel === 3 ? 1 : 0;
  const outHeight = Math.floor((height + 2 * pad - kernel) / stride) + 1;
  const depth = channels * kernel * kernel;
  const positions = outHeight * width;
  const columns = new Float32Array(positions * depth);
  for (let row = 0; row < outHeight; row++) {
    for (let channel = 0; channel < channels; channel++) {
      for (let kh = 0; kh < kernel; kh++) {
        const inRow = row * stride + kh - pad;
        if (inRow < 0 || inRow >= height) continue;
        const source = (channel * height + inRow) * width;
        for (let kw = 0; kw < kernel; kw++) {
          const shift = kw - pad;
          const d = (channel * kernel + kh) * kernel + kw;
          const from = Math.max(0, -shift);
          const to = Math.min(width, width - shift);
          for (let t = from; t < to; t++) columns[(row * width + t) * depth + d] = input.data[source + t + shift] as number;
        }
      }
    }
  }
  const data = multiplyColumns(columns, positions, layer);
  if (layer.relu) relu(data);
  return { data, channels: layer.outputs, height: outHeight, width };
}

/** A 1-D convolution of `input` (`channels` rows of `length`), "same" padding for its dilation, optional stride. */
function conv1d(input: Float32Array, shape: { channels: number; length: number }, layer: { weight: Float32Array; bias: Float32Array | null; outputs: number; kernel: number; stride?: number; dilation?: number }): { data: Float32Array; length: number } {
  const { channels, length } = shape;
  const { kernel } = layer;
  const stride = layer.stride ?? 1;
  const dilation = layer.dilation ?? 1;
  const pad = ((kernel - 1) / 2) * dilation;
  const outLength = Math.floor((length + 2 * pad - dilation * (kernel - 1) - 1) / stride) + 1;
  const depth = channels * kernel;
  const columns = new Float32Array(outLength * depth);
  for (let channel = 0; channel < channels; channel++) {
    const source = channel * length;
    for (let k = 0; k < kernel; k++) {
      const d = channel * kernel + k;
      const offset = k * dilation - pad;
      for (let t = 0; t < outLength; t++) {
        const at = t * stride + offset;
        if (at >= 0 && at < length) columns[t * depth + d] = input[source + at] as number;
      }
    }
  }
  return { data: multiplyColumns(columns, outLength, layer), length: outLength };
}

function relu(data: Float32Array): Float32Array {
  for (let index = 0; index < data.length; index++) if ((data[index] ?? 0) < 0) data[index] = 0;
  return data;
}

/** `relu(scale * x + shift)` per channel, of the first `channels` channels of `input`, into a new array. */
function batchNormRelu(input: Float32Array, channels: number, length: number, norm: { scale: Float32Array; shift: Float32Array }): Float32Array {
  const out = new Float32Array(channels * length);
  for (let channel = 0; channel < channels; channel++) {
    const scale = norm.scale[channel] ?? 0;
    const shift = norm.shift[channel] ?? 0;
    const base = channel * length;
    for (let t = 0; t < length; t++) {
      const value = scale * (input[base + t] ?? 0) + shift;
      out[base + t] = value > 0 ? value : 0;
    }
  }
  return out;
}

function sigmoid(value: number): number {
  return 1 / (1 + Math.exp(-value));
}

/** The head: a small 2-D ResNet over (frequency, time) that turns 80 banks into 320 channels at the same frame rate. */
function runHead(fbank: Float32Array, frames: number, cursor: WeightCursor): { data: Float32Array; channels: number } {
  const take = (inputs: number, kernel: 1 | 3) => cursor.conv(32, inputs, kernel * kernel);
  let map: Map2d = conv2d({ data: fbank, channels: 1, height: MEL_BINS, width: frames }, { ...take(1, 3), outputs: 32, kernel: 3, stride: 1, relu: true });
  for (let layer = 0; layer < 2; layer++) {
    for (let block = 0; block < 2; block++) {
      const stride = block === 0 ? 2 : 1;
      const first = conv2d(map, { ...take(32, 3), outputs: 32, kernel: 3, stride, relu: true });
      const second = conv2d(first, { ...take(32, 3), outputs: 32, kernel: 3, stride: 1, relu: false });
      const shortcut = block === 0 ? conv2d(map, { ...take(32, 1), outputs: 32, kernel: 1, stride, relu: false }) : map;
      for (let index = 0; index < second.data.length; index++) {
        const value = (second.data[index] ?? 0) + (shortcut.data[index] ?? 0);
        second.data[index] = value > 0 ? value : 0;
      }
      map = second;
    }
  }
  map = conv2d(map, { ...take(32, 3), outputs: 32, kernel: 3, stride: 2, relu: true });
  return { data: map.data, channels: map.channels * map.height };
}

/** One context-aware masked layer: a local convolution scaled by a mask from the whole sound's and its segment's mean. */
function runCamLayer(input: Float32Array, length: number, dilation: number, cursor: WeightCursor): Float32Array {
  const local = conv1d(input, { channels: BOTTLENECK, length }, { ...cursor.conv(GROWTH, BOTTLENECK, 3), bias: null, outputs: GROWTH, kernel: 3, dilation });
  const first = cursor.conv(BOTTLENECK / 2, BOTTLENECK, 1);
  const second = cursor.conv(GROWTH, BOTTLENECK / 2, 1);
  const segments = Math.ceil(length / SEGMENT_FRAMES);
  const context = new Float32Array(BOTTLENECK * segments);
  for (let channel = 0; channel < BOTTLENECK; channel++) {
    const row = input.subarray(channel * length, (channel + 1) * length);
    let total = 0;
    for (const value of row) total += value;
    const mean = total / length;
    for (let segment = 0; segment < segments; segment++) {
      const from = segment * SEGMENT_FRAMES;
      const to = Math.min(length, from + SEGMENT_FRAMES);
      let sum = 0;
      for (let t = from; t < to; t++) sum += row[t] ?? 0;
      context[channel * segments + segment] = mean + sum / (to - from);
    }
  }
  const hidden = relu(conv1d(context, { channels: BOTTLENECK, length: segments }, { ...first, outputs: BOTTLENECK / 2, kernel: 1 }).data);
  const mask = conv1d(hidden, { channels: BOTTLENECK / 2, length: segments }, { ...second, outputs: GROWTH, kernel: 1 }).data;
  const out = local.data;
  for (let channel = 0; channel < GROWTH; channel++) {
    for (let t = 0; t < length; t++) {
      out[channel * length + t] = (out[channel * length + t] ?? 0) * sigmoid(mask[channel * segments + Math.floor(t / SEGMENT_FRAMES)] ?? 0);
    }
  }
  return out;
}

/** The speaker embedding of `samples` (mono, 16 kHz, -1 to 1); throws under 0.2 s of sound. */
export function embedSpeaker(samples: Float32Array, weights: CamPlusWeights = loadCamPlusWeights()): Float32Array {
  const fbank = computeFbank(samples);
  if (fbank.frames < 20) throw new Error(`A speaker embedding needs at least 0.2 s of sound, got ${String(samples.length)} samples.`);
  const cursor = new WeightCursor(weights.values);
  const head = runHead(fbank.data, fbank.frames, cursor);
  const tdnn = conv1d(head.data, { channels: head.channels, length: fbank.frames }, { ...cursor.conv(128, head.channels, 5), outputs: 128, kernel: 5, stride: 2 });
  const length = tdnn.length;
  let features = relu(tdnn.data);
  let channels = 128;
  BLOCKS.forEach(({ layers, dilation }, blockIndex) => {
    const total = channels + layers * GROWTH;
    const dense = new Float32Array(total * length);
    dense.set(features);
    for (let layer = 0; layer < layers; layer++) {
      const inputs = channels + layer * GROWTH;
      const normed = batchNormRelu(dense, inputs, length, cursor.batchNorm(inputs));
      const bottleneck = relu(conv1d(normed, { channels: inputs, length }, { ...cursor.conv(BOTTLENECK, inputs, 1), outputs: BOTTLENECK, kernel: 1 }).data);
      dense.set(runCamLayer(bottleneck, length, dilation, cursor), inputs * length);
    }
    const normed = batchNormRelu(dense, total, length, cursor.batchNorm(total));
    channels = total / 2;
    const transit = conv1d(normed, { channels: total, length }, { ...cursor.conv(channels, total, 1), outputs: channels, kernel: 1 });
    // The last transit's convolution carries the output batch norm, followed by a ReLU.
    features = blockIndex === BLOCKS.length - 1 ? relu(transit.data) : transit.data;
  });
  const stats = new Float32Array(channels * 2);
  for (let channel = 0; channel < channels; channel++) {
    const row = features.subarray(channel * length, (channel + 1) * length);
    let sum = 0;
    for (const value of row) sum += value;
    const mean = sum / length;
    let squares = 0;
    for (const value of row) squares += (value - mean) ** 2;
    stats[channel] = mean;
    stats[channels + channel] = Math.sqrt(squares / (length - 1));
  }
  const dense = cursor.conv(SPEAKER_EMBEDDING_SIZE, channels * 2, 1);
  const norm = cursor.batchNorm(SPEAKER_EMBEDDING_SIZE);
  const embedding = conv1d(stats, { channels: channels * 2, length: 1 }, { ...dense, outputs: SPEAKER_EMBEDDING_SIZE, kernel: 1 }).data;
  for (let index = 0; index < SPEAKER_EMBEDDING_SIZE; index++) embedding[index] = (norm.scale[index] ?? 0) * (embedding[index] ?? 0) + (norm.shift[index] ?? 0);
  /* v8 ignore next -- a layout mismatch is a bug in this file, caught by the weight-count test. */
  if (cursor.read !== CAMPLUS_WEIGHT_COUNT) throw new Error(`The CAM++ forward pass read ${String(cursor.read)} of ${String(CAMPLUS_WEIGHT_COUNT)} weights.`);
  return embedding;
}

/** The cosine similarity of two embeddings, -1 to 1 (0 when either is all zeros). */
export function compareSpeakers(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < Math.min(a.length, b.length); index++) {
    dot += (a[index] ?? 0) * (b[index] ?? 0);
    normA += (a[index] ?? 0) ** 2;
    normB += (b[index] ?? 0) ** 2;
  }
  return normA === 0 || normB === 0 ? 0 : dot / Math.sqrt(normA * normB);
}
