// Grades a measured rate `ok`, `warn` or `bad` against thresholds, or `n/a` when the sample is too small to mean
// anything (two bounces in ten sends is noise, not a 20% bounce rate).
import type { CheckStatus } from "../schema.js";

/** A rate that hurts when high (bounces, complaints): `warn` at or above `warn`, `bad` at or above `bad`. */
export interface CeilingThreshold {
  readonly warn: number;
  readonly bad: number;
}

/** A rate that hurts when low (DMARC passes, replies): `warn` below `warnBelow`, `bad` below `badBelow` (null: never). */
export interface FloorThreshold {
  readonly warnBelow: number;
  readonly badBelow: number | null;
}

export interface DeliverabilityThresholds {
  readonly bounceRate: CeilingThreshold;
  readonly complaintRate: CeilingThreshold;
  readonly replyRate: FloorThreshold;
  readonly dmarcPassRate: FloorThreshold;
  /** The fewest sends (or DMARC messages) a rate needs to be graded; below it the grade is `n/a`. */
  readonly minSample: number;
}

/**
 * Bounces: warn at 2%, bad at 5%. Complaints: Google's limits, warn at 0.1%, bad at 0.3%. Replies: warn under 1%
 * (cold outreach that nobody answers is often in spam), never bad. DMARC: warn under 98%, bad under 90%. Sample: 50.
 */
export const DEFAULT_DELIVERABILITY_THRESHOLDS: DeliverabilityThresholds = {
  bounceRate: { warn: 0.02, bad: 0.05 },
  complaintRate: { warn: 0.001, bad: 0.003 },
  replyRate: { warnBelow: 0.01, badBelow: null },
  dmarcPassRate: { warnBelow: 0.98, badBelow: 0.9 },
  minSample: 50,
};

/** Overrides per rate; omitted ones keep their defaults. */
export type DeliverabilityThresholdsInput = Partial<DeliverabilityThresholds>;

export function resolveThresholds(input: DeliverabilityThresholdsInput = {}): DeliverabilityThresholds {
  return { ...DEFAULT_DELIVERABILITY_THRESHOLDS, ...input };
}

export function gradeCeiling(value: number | null, sample: number, threshold: CeilingThreshold, minSample: number): CheckStatus {
  if (value === null || sample < minSample) return "n/a";
  if (value >= threshold.bad) return "bad";
  return value >= threshold.warn ? "warn" : "ok";
}

export function gradeFloor(value: number | null, sample: number, threshold: FloorThreshold, minSample: number): CheckStatus {
  if (value === null || sample < minSample) return "n/a";
  if (threshold.badBelow !== null && value < threshold.badBelow) return "bad";
  return value < threshold.warnBelow ? "warn" : "ok";
}
