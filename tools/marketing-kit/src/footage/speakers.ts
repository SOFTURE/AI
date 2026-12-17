import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";

import { runFfmpeg } from "./process.js";
import { compareSpeakers, embedSpeaker, loadCamPlusWeights, SPEAKER_EMBEDDING_MODEL, SPEAKER_SAMPLE_RATE, type CamPlusWeights } from "./speaker-embedding.js";
import { readMonoFloats } from "./sound-map.js";
import { buildSpeechDecodeArgs, type SpeechSegment } from "./speech-activity.js";

/**
 * Who speaks in a sound: the speech (the voice activity detector's segments) is cut into windows, each window gets a
 * speaker embedding (CAM++, `speaker-embedding.ts`), the windows are grouped into voices by cosine similarity, and each
 * voice can be compared with known voices (profiles). The thresholds were set on real recordings of different people
 * (same person: window pairs 0.31 to 0.78, voices 0.5 and up; different people: up to 0.39): a comparison between
 * `otherBelow` and `sameFrom` is unsure and says so, never guessed.
 */
export const SPEAKER_RULES = {
  /** A segment shorter than this is not embedded (too short to tell a voice), seconds. */
  minWindowSeconds: 1,
  /** Longer segments are cut into equal windows of at most this, seconds. */
  maxWindowSeconds: 3,
  /** At most this many windows are embedded per sound, spread evenly over its speech (CPU: about 1 s per window). */
  maxWindows: 12,
  /** Two groups of windows are one voice when their average similarity is at least this. */
  mergeFrom: 0.3,
  /** A voice is a profile's when its similarity to it is at least this. */
  sameFrom: 0.5,
  /** A voice is nobody's of the profiles when its best similarity is under this. */
  otherBelow: 0.3,
} as const;

/** One voice heard in a sound. */
export interface Voice {
  /** The seconds of the windows grouped into this voice. */
  seconds: number;
  /** The windows' embeddings averaged and scaled to length 1 (`SPEAKER_EMBEDDING_SIZE` numbers). */
  embedding: number[];
  /** The windows of this voice, seconds from the start of the sound. */
  windows: SpeechSegment[];
}

/** The voices of one sound, most seconds first. */
export interface VoiceReading {
  voices: Voice[];
  /** Seconds of speech too short to embed (segments under `minWindowSeconds`) or beyond `maxWindows`. */
  unheardSeconds: number;
  /** `SPEAKER_EMBEDDING_MODEL`. */
  model: string;
}

function r2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** The windows to embed: each long-enough segment cut into equal windows, at most `maxWindows` spread evenly. */
export function cutSpeechWindows(segments: readonly SpeechSegment[]): { windows: SpeechSegment[]; unheardSeconds: number } {
  const { minWindowSeconds, maxWindowSeconds, maxWindows } = SPEAKER_RULES;
  const all: SpeechSegment[] = [];
  let unheard = 0;
  for (const segment of segments) {
    const length = segment.end - segment.start;
    if (length < minWindowSeconds) {
      unheard += Math.max(0, length);
      continue;
    }
    const count = Math.ceil(length / maxWindowSeconds);
    const size = length / count;
    for (let index = 0; index < count; index++) all.push({ start: segment.start + index * size, end: segment.start + (index + 1) * size });
  }
  if (all.length <= maxWindows) return { windows: all.map(roundWindow), unheardSeconds: r2(unheard) };
  const picked: SpeechSegment[] = [];
  for (let index = 0; index < maxWindows; index++) picked.push(all[Math.floor(((index + 0.5) * all.length) / maxWindows)] as SpeechSegment);
  const skipped = all.filter((window) => !picked.includes(window)).reduce((sum, window) => sum + window.end - window.start, 0);
  return { windows: picked.map(roundWindow), unheardSeconds: r2(unheard + skipped) };
}

function roundWindow(window: SpeechSegment): SpeechSegment {
  return { start: r2(window.start), end: r2(window.end) };
}

function normalise(vector: ArrayLike<number>): number[] {
  let norm = 0;
  for (let index = 0; index < vector.length; index++) norm += (vector[index] ?? 0) ** 2;
  const scale = norm === 0 ? 0 : 1 / Math.sqrt(norm);
  return Array.from(vector, (value) => value * scale);
}

/** The average of embeddings, scaled to length 1. */
export function averageEmbeddings(embeddings: readonly (readonly number[])[]): number[] {
  const sum = new Array<number>(embeddings[0]?.length ?? 0).fill(0);
  for (const embedding of embeddings) embedding.forEach((value, index) => (sum[index] = (sum[index] ?? 0) + value));
  return normalise(sum);
}

/**
 * Groups embedded windows into voices: average-linkage clustering by cosine similarity, merging the closest two groups
 * while their average similarity is at least `mergeFrom`. Returns the voices, most seconds first.
 */
export function groupVoices(windows: readonly { window: SpeechSegment; embedding: readonly number[] }[]): Voice[] {
  const groups = windows.map((item) => [item]);
  const similarity = windows.map((a) => windows.map((b) => compareSpeakers(a.embedding, b.embedding)));
  const indexOf = new Map(windows.map((item, index) => [item, index]));
  const linkage = (a: typeof groups[number], b: typeof groups[number]): number => {
    let sum = 0;
    for (const x of a) for (const y of b) sum += similarity[indexOf.get(x) as number]?.[indexOf.get(y) as number] ?? 0;
    return sum / (a.length * b.length);
  };
  for (;;) {
    let best = -Infinity;
    let pair: [number, number] = [0, 0];
    for (let a = 0; a < groups.length; a++) {
      for (let b = a + 1; b < groups.length; b++) {
        const value = linkage(groups[a] ?? [], groups[b] ?? []);
        if (value > best) {
          best = value;
          pair = [a, b];
        }
      }
    }
    if (best < SPEAKER_RULES.mergeFrom) break;
    const [a, b] = pair;
    groups[a] = [...(groups[a] ?? []), ...(groups[b] ?? [])];
    groups.splice(b, 1);
  }
  return groups
    .map((group) => ({
      seconds: r2(group.reduce((sum, item) => sum + item.window.end - item.window.start, 0)),
      embedding: averageEmbeddings(group.map((item) => item.embedding)),
      windows: group.map((item) => item.window).sort((x, y) => x.start - y.start),
    }))
    .sort((x, y) => y.seconds - x.seconds || (x.windows[0]?.start ?? 0) - (y.windows[0]?.start ?? 0));
}

/** The voices in `samples` (mono, 16 kHz) over the detector's `segments`. */
export function findVoicesInSamples(samples: Float32Array, segments: readonly SpeechSegment[], weights: CamPlusWeights = loadCamPlusWeights()): VoiceReading {
  const { windows, unheardSeconds } = cutSpeechWindows(segments);
  const embedded = windows.flatMap((window) => {
    const from = Math.max(0, Math.round(window.start * SPEAKER_SAMPLE_RATE));
    const to = Math.min(samples.length, Math.round(window.end * SPEAKER_SAMPLE_RATE));
    // A window past the end of the decoded sound (segments of a longer file) is not heard.
    if (to - from < SPEAKER_RULES.minWindowSeconds * SPEAKER_SAMPLE_RATE * 0.5) return [];
    return [{ window, embedding: normalise(embedSpeaker(samples.subarray(from, to), weights)) }];
  });
  const heard = embedded.reduce((sum, item) => sum + item.window.end - item.window.start, 0);
  const all = windows.reduce((sum, window) => sum + window.end - window.start, 0);
  return { voices: groupVoices(embedded), unheardSeconds: r2(unheardSeconds + all - heard), model: SPEAKER_EMBEDDING_MODEL };
}

/** A known voice: a label of the caller's choosing and its embedding (an average of voices, length 1). */
export interface VoiceProfile {
  label: string;
  embedding: readonly number[];
}

/** How a voice compares with the known ones. */
export type VoiceMatch =
  /** Close enough to one profile (the closest). */
  | { kind: "same"; label: string; similarity: number }
  /** Far from every profile (or there are none). */
  | { kind: "other"; similarity: number | null }
  /** Neither: between `otherBelow` and `sameFrom` of the closest profile. */
  | { kind: "unsure"; label: string; similarity: number };

/** Compares a voice with the known voices: `same` (the closest one), `other`, or `unsure` in between. */
export function matchVoice(embedding: readonly number[], profiles: readonly VoiceProfile[]): VoiceMatch {
  let best: { label: string; similarity: number } | null = null;
  for (const profile of profiles) {
    const similarity = compareSpeakers(embedding, profile.embedding);
    if (best === null || similarity > best.similarity) best = { label: profile.label, similarity };
  }
  if (best === null) return { kind: "other", similarity: null };
  const similarity = r2(best.similarity);
  if (best.similarity >= SPEAKER_RULES.sameFrom) return { kind: "same", label: best.label, similarity };
  if (best.similarity < SPEAKER_RULES.otherBelow) return { kind: "other", similarity };
  return { kind: "unsure", label: best.label, similarity };
}

export interface FindVoicesOptions {
  /** The detector's speech segments of this file (`detectSpeechActivity`). */
  segments: readonly SpeechSegment[];
  /** A folder the decode may write in; its file is removed after. */
  workDir: string;
  /** The audio stream to read (`FootageProbe.audioStream`), the first by default. */
  audioStream?: number;
  signal?: AbortSignal;
  /** Runs ffmpeg; `runFfmpeg` by default (tests pass a fake). */
  run?: typeof runFfmpeg;
  /** The network's weights; the kit's own by default. */
  weights?: CamPlusWeights;
}

let decodeCount = 0;

/** The voices in an audio or video file's speech. Throws naming the step when ffmpeg fails. */
export async function findVoices(file: string, options: FindVoicesOptions): Promise<VoiceReading> {
  if (options.segments.length === 0) return { voices: [], unheardSeconds: 0, model: SPEAKER_EMBEDDING_MODEL };
  decodeCount += 1;
  const output = join(options.workDir, `voices-${String(process.pid)}-${String(decodeCount)}.f32`);
  const run = options.run ?? runFfmpeg;
  try {
    await run("decode the sound for speaker recognition", buildSpeechDecodeArgs(file, output, options.audioStream), { output, ...(options.signal === undefined ? {} : { signal: options.signal }) });
    return findVoicesInSamples(readMonoFloats(await readFile(output)), options.segments, options.weights ?? loadCamPlusWeights());
  } finally {
    await rm(output, { force: true });
  }
}
