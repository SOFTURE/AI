import type { Summary } from "./stats.js";

/**
 * What a budget limits: a duration (cold, warm or one-sided), the time to the first byte of the same request, SQL
 * statements, response bytes, or rows written.
 */
export type Metric = "coldMs" | "warmMs" | "ms" | "firstByteColdMs" | "firstByteWarmMs" | "firstByteMs" | "statements" | "bytes" | "rows";

/** One measured thing of a section: a page, a save followed by its page, a write handler, a tool call. */
export interface Measurement<TSection extends string = string> {
  readonly section: TSection;
  readonly name: string;
  /** The duration after the data changed. */
  readonly coldMs?: Summary;
  /** The duration of a repeat with nothing changed. */
  readonly warmMs?: Summary;
  /** A duration with no cold and warm side: a write, a call. */
  readonly ms?: Summary;
  /** The time until the response's head arrived, of the cold request: a streamed page is judged by it. */
  readonly firstByteColdMs?: Summary;
  /** The time to the first byte of the warm request. */
  readonly firstByteWarmMs?: Summary;
  /** The time to the first byte of a request measured as one duration. */
  readonly firstByteMs?: Summary;
  /** SQL statements of one request or one call. */
  readonly statements?: number;
  /** Size of the response body. */
  readonly bytes?: number;
  /** Rows written (inserted, updated or deleted) by one call, as the undo journal counted them. */
  readonly rows?: number;
}

/** A limit on one metric of one section, as data. */
export interface Budget<TSection extends string = string> {
  readonly id: string;
  readonly title: string;
  readonly section: TSection;
  readonly metric: Metric;
  readonly limit: number;
  /** Names with a limit of their own. */
  readonly overrides?: Readonly<Record<string, number>>;
}

export interface Violation<TSection extends string = string> {
  readonly budget: Budget<TSection>;
  readonly name: string;
  readonly value: number;
  readonly limit: number;
}

/** The value a budget judges: a count as it is, a duration by its median; `undefined` when it was not measured. */
export function readMetric(measurement: Measurement, metric: Metric): number | undefined {
  const value = measurement[metric];
  if (value === undefined) return undefined;
  return typeof value === "number" ? value : value.median;
}

/** Every measurement over its budget. A measurement without the budget's metric is not judged by it. */
export function findViolations<TSection extends string>(
  measurements: readonly Measurement<TSection>[],
  budgets: readonly Budget<TSection>[],
): Violation<TSection>[] {
  const violations: Violation<TSection>[] = [];
  for (const budget of budgets) {
    for (const measurement of measurements) {
      if (measurement.section !== budget.section) continue;
      const value = readMetric(measurement, budget.metric);
      const limit = budget.overrides?.[measurement.name] ?? budget.limit;
      if (value !== undefined && value > limit) violations.push({ budget, name: measurement.name, value, limit });
    }
  }
  return violations;
}
