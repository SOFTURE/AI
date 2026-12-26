import type { Measurement, Violation } from "./budgets.js";
import { formatMemoryLimit, isOverLimit, type MemoryLimitReport } from "./memory-limit.js";
import type { Summary } from "./stats.js";

export interface BenchResult<TSection extends string = string> {
  /** The CPU reference of the run, in ms: tells a slow machine from slow code. */
  readonly cpuReferenceMs: number;
  /** The benchmarked server's peak resident memory in MB, when the server could report it. */
  readonly peakMemoryMb?: number;
  /** The server's memory limit and how it kept it, when the server ran under one. */
  readonly memoryLimit?: MemoryLimitReport;
  readonly measurements: readonly Measurement<TSection>[];
  readonly violations: readonly Violation<TSection>[];
}

const HEADER = ["section", "name", "cold ms", "warm ms", "ms", "statements", "rows", "bytes", "budgets"] as const;

/** The result as one table (durations as median with the range) plus the CPU reference and a verdict line. */
export function formatReport(result: BenchResult): string {
  const rows = result.measurements.map((measurement) => [
    measurement.section,
    measurement.name,
    formatSummary(measurement.coldMs),
    formatSummary(measurement.warmMs),
    formatSummary(measurement.ms),
    measurement.statements === undefined ? "" : String(measurement.statements),
    measurement.rows === undefined ? "" : String(measurement.rows),
    measurement.bytes === undefined ? "" : String(measurement.bytes),
    formatVerdict(result.violations, measurement),
  ]);
  const table = [[...HEADER], ...rows];
  const widths = HEADER.map((_, column) => Math.max(...table.map((row) => (row[column] ?? "").length)));
  const lines = table.map((row) => row.map((cell, column) => cell.padEnd(widths[column] ?? 0)).join("  ").trimEnd());
  lines.splice(1, 0, widths.map((width) => "-".repeat(width)).join("  "));
  const overLimit = result.memoryLimit !== undefined && isOverLimit(result.memoryLimit);
  const verdict =
    result.violations.length === 0 && !overLimit
      ? "Budgets hold."
      : [
          ...(result.violations.length === 0 ? [] : [`${String(result.violations.length)} budget line(s) exceeded.`]),
          ...(overLimit ? ["The server was killed for memory."] : []),
        ].join(" ");
  const memory = [
    ...(result.peakMemoryMb === undefined ? [] : [`Server peak memory: ${result.peakMemoryMb.toFixed(1)} MB`]),
    ...(result.memoryLimit === undefined ? [] : [formatMemoryLimit(result.memoryLimit)]),
  ];
  return [`CPU reference: ${result.cpuReferenceMs.toFixed(1)} ms`, ...memory, "", ...lines, "", verdict].join("\n");
}

/** The result as JSON, for tools that compare runs. */
export function formatJsonReport(result: BenchResult): string {
  return JSON.stringify(
    {
      cpuReferenceMs: result.cpuReferenceMs,
      ...(result.peakMemoryMb === undefined ? {} : { peakMemoryMb: result.peakMemoryMb }),
      ...(result.memoryLimit === undefined ? {} : { memoryLimit: result.memoryLimit }),
      measurements: result.measurements,
      violations: result.violations.map(({ budget, name, value, limit }) => ({
        id: budget.id,
        title: budget.title,
        section: budget.section,
        metric: budget.metric,
        name,
        value,
        limit,
      })),
    },
    null,
    2,
  );
}

function formatSummary(summary: Summary | undefined): string {
  if (summary === undefined) return "";
  if (summary.samples === 1) return formatMs(summary.median);
  return `${formatMs(summary.median)} (${formatMs(summary.min)}-${formatMs(summary.max)})`;
}

function formatMs(ms: number): string {
  return ms < 10 ? ms.toFixed(1) : String(Math.round(ms));
}

function formatVerdict(violations: readonly Violation[], measurement: Measurement): string {
  const own = violations.filter((violation) => violation.budget.section === measurement.section && violation.name === measurement.name);
  if (own.length === 0) return "ok";
  return own.map(({ budget, value, limit }) => `${budget.id} ${budget.metric} ${formatValue(value)} > ${formatValue(limit)}`).join("; ");
}

function formatValue(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
