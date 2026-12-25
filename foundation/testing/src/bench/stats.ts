/**
 * Timing statistics of a benchmark. A duration is reported as the median of its samples with the range beside it:
 * one sample on a shared machine measures its neighbours as much as the code.
 */

export interface Summary {
  readonly median: number;
  readonly min: number;
  readonly max: number;
  readonly samples: number;
}

/** The median and range of `samples`; throws when there are none. */
export function summarize(samples: readonly number[]): Summary {
  if (samples.length === 0) throw new RangeError("summarize: no samples to summarize");
  const sorted = [...samples].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 1 ? at(sorted, middle) : (at(sorted, middle - 1) + at(sorted, middle)) / 2;
  return { median, min: at(sorted, 0), max: at(sorted, sorted.length - 1), samples: sorted.length };
}

/** Runs `run` and returns how long it took, in milliseconds. */
export async function timeMs(run: () => unknown, now: () => number = () => performance.now()): Promise<number> {
  const startedAt = now();
  await run();
  return now() - startedAt;
}

export interface CpuReferenceOptions {
  /** Iterations of the fixed loop. Default: 20 000 000. */
  readonly iterations?: number;
  /** Runs; the median is reported. Default: 5. */
  readonly runs?: number;
}

const REFERENCE_ITERATIONS = 20_000_000;
const REFERENCE_RUNS = 5;

/**
 * How fast this machine is right now: the median time of a fixed arithmetic loop. A report prints it so two runs can
 * be told apart: a table measured with the reference at 40 ms and one at 80 ms were not taken on the same machine,
 * whatever their numbers say. No budget is scaled by it.
 */
export function measureCpuReferenceMs(options: CpuReferenceOptions = {}): number {
  const iterations = options.iterations ?? REFERENCE_ITERATIONS;
  const samples: number[] = [];
  for (let run = 0; run < (options.runs ?? REFERENCE_RUNS); run += 1) {
    const startedAt = performance.now();
    let accumulator = 0;
    for (let index = 0; index < iterations; index += 1) accumulator = (accumulator + index * 31) % 1_000_003;
    // Reading the accumulator keeps the loop from being optimised away.
    samples.push(performance.now() - startedAt + (accumulator < 0 ? 1 : 0));
  }
  return summarize(samples).median;
}

function at(values: readonly number[], index: number): number {
  const value = values[index];
  if (value === undefined) throw new RangeError(`summarize: no sample at index ${String(index)}`);
  return value;
}
