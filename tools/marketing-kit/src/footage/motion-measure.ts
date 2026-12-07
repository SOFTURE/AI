import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";

import { runFfmpeg } from "./process.js";

/**
 * How much a clip's picture moves over its length: ffmpeg's difference of each frame from the one before, at a small
 * size in grey (`tblend` + `signalstats`, the difference's mean luma). A steady shot reads low; shake, a fast pan or a
 * walk read high and blur with it. A picture planner takes a clip's steadiest stretch from it (`findSteadiestStart`).
 * The measure decodes the clip once at `MOTION_SAMPLE_FPS` and `MOTION_SAMPLE_WIDTH`: seconds for a phone clip.
 */

/** Frames a second the measure compares. */
export const MOTION_SAMPLE_FPS = 10;

/** The width the frames are compared at, in px. */
export const MOTION_SAMPLE_WIDTH = 64;

/** The length of one value of a motion profile, in seconds. */
export const MOTION_STEP_SECONDS = 0.5;

/** A clip's motion: one value per `stepSeconds` from its start, the mean frame difference (0 still, up to 255). */
export interface MotionProfile {
  stepSeconds: number;
  values: number[];
}

/** One measured frame: its second in the clip and its difference from the frame before. */
export interface MotionSample {
  seconds: number;
  value: number;
}

const YAVG_KEY = "lavfi.signalstats.YAVG";

/** The ffmpeg arguments that write each frame's motion to `logName` (relative to ffmpeg's folder) and nothing else. */
export function buildMotionArgs(file: string, logName: string): string[] {
  const filter = `fps=${String(MOTION_SAMPLE_FPS)},scale=${String(MOTION_SAMPLE_WIDTH)}:-2,format=gray,tblend=all_mode=difference,signalstats,metadata=mode=print:key=${YAVG_KEY}:file=${logName}`;
  return ["-v", "error", "-i", file, "-an", "-vf", filter, "-f", "null", "-"];
}

/** The samples of a `metadata=print` log: a `pts_time:` line, then the value's `key=value` line. */
export function parseMotionLog(text: string): MotionSample[] {
  const samples: MotionSample[] = [];
  let seconds: number | null = null;
  for (const line of text.split(/\r?\n/)) {
    const time = /pts_time:(-?[0-9.]+)/.exec(line);
    if (time !== null) {
      seconds = Number(time[1]);
      continue;
    }
    const value = line.startsWith(`${YAVG_KEY}=`) ? Number(line.slice(YAVG_KEY.length + 1)) : Number.NaN;
    if (seconds !== null && Number.isFinite(value)) samples.push({ seconds: Math.max(0, seconds), value });
    seconds = null;
  }
  return samples;
}

/**
 * The samples as one value a step over `seconds`: each step the mean of its samples, a step without any the one
 * before's (the first steps the first sample's). No samples: every step 0.
 */
export function toMotionProfile(samples: readonly MotionSample[], options: { seconds: number; stepSeconds?: number }): MotionProfile {
  const stepSeconds = options.stepSeconds ?? MOTION_STEP_SECONDS;
  const count = Math.max(1, Math.ceil(options.seconds / stepSeconds - 1e-9));
  const sums = new Array<number>(count).fill(0);
  const counts = new Array<number>(count).fill(0);
  for (const sample of samples) {
    const index = Math.min(count - 1, Math.floor(sample.seconds / stepSeconds));
    sums[index] = (sums[index] as number) + sample.value;
    counts[index] = (counts[index] as number) + 1;
  }
  const first = samples[0]?.value ?? 0;
  const values: number[] = [];
  for (let index = 0; index < count; index++) {
    const seen = counts[index] as number;
    values.push(seen === 0 ? (values[index - 1] ?? first) : Math.round(((sums[index] as number) / seen) * 100) / 100);
  }
  return { stepSeconds, values };
}

export interface MeasureMotionOptions {
  /** The clip's length in seconds. */
  seconds: number;
  /** A folder the measure may write its log in; the log is removed after. */
  workDir: string;
  signal?: AbortSignal;
  /** Runs ffmpeg; `runFfmpeg` by default (tests pass a fake). */
  run?: typeof runFfmpeg;
}

let measureCount = 0;

/** A clip's motion profile, measured by ffmpeg. Throws naming the step when ffmpeg fails. */
export async function measureFootageMotion(file: string, options: MeasureMotionOptions): Promise<MotionProfile> {
  measureCount += 1;
  const logName = `motion-${String(process.pid)}-${String(measureCount)}.log`;
  const log = join(options.workDir, logName);
  const run = options.run ?? runFfmpeg;
  try {
    await run("measure motion", buildMotionArgs(file, logName), { cwd: options.workDir, output: log, ...(options.signal === undefined ? {} : { signal: options.signal }) });
    return toMotionProfile(parseMotionLog(await readFile(log, "utf8")), { seconds: options.seconds });
  } finally {
    await rm(log, { force: true });
  }
}

export interface SteadiestStartOptions {
  /** The footage the shot may use, from the clip's start, in seconds. */
  seconds: number;
  /** The shot's length. */
  length: number;
  /** Stretches of the clip already shown; a start clear of them wins when one exists. */
  avoid?: readonly { start: number; end: number }[];
}

/** The grid the starts are tried on without a profile, in seconds. */
const START_GRID_SECONDS = 0.25;

function r3(value: number): number {
  return Math.round(value * 1000) / 1000 || 0;
}

/** The mean motion of `[start, start + length)` (0 without a profile, or past its values). */
function getWindowMotion(profile: MotionProfile | undefined, start: number, length: number): number {
  if (profile === undefined || profile.values.length === 0) return 0;
  const first = Math.floor(start / profile.stepSeconds + 1e-9);
  const last = Math.min(profile.values.length, Math.max(first + 1, Math.ceil((start + length) / profile.stepSeconds - 1e-9)));
  const window = profile.values.slice(first, last);
  return window.length === 0 ? 0 : window.reduce((sum, value) => sum + value, 0) / window.length;
}

/**
 * Where a shot of `length` starts in a clip: the window with the least motion, ties to the one nearest the clip's
 * middle; without a profile the middle. A window clear of `avoid` wins over one that overlaps it, when there is one.
 * A shot as long as the footage starts at 0.
 */
export function findSteadiestStart(profile: MotionProfile | undefined, options: SteadiestStartOptions): number {
  const latest = Math.max(0, options.seconds - options.length);
  const step = profile?.stepSeconds ?? START_GRID_SECONDS;
  const starts: number[] = [];
  for (let start = 0; start < latest - 1e-9; start += step) starts.push(r3(start));
  starts.push(r3(latest));
  const middle = latest / 2;
  const isClear = (start: number): boolean => (options.avoid ?? []).every((used) => start + options.length <= used.start + 1e-9 || start >= used.end - 1e-9);
  const clear = starts.filter(isClear);
  const pool = clear.length > 0 ? clear : starts;
  let best = pool[0] as number;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const start of pool) {
    const score = getWindowMotion(profile, start, options.length) + Math.abs(start - middle) * 1e-3;
    if (score < bestScore - 1e-9) {
      best = start;
      bestScore = score;
    }
  }
  return best;
}
