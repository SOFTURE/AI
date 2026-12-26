import type { Measurement, Violation } from "./budgets.js";
import { formatCollections, type CollectionsReport } from "./collections.js";
import { formatMemoryLimit, isOverLimit, type MemoryLimitReport } from "./memory-limit.js";
import type { Summary } from "./stats.js";

export interface BenchResult<TSection extends string = string> {
  /** The CPU reference of the run, in ms: tells a slow machine from slow code. */
  readonly cpuReferenceMs: number;
  /** The benchmarked server's peak resident memory in MB, when the server could report it. */
  readonly peakMemoryMb?: number;
  /** The server's memory limit and how it kept it, when the server ran under one. */
  readonly memoryLimit?: MemoryLimitReport;
  /** The server's garbage collections, when the server ran with the collection watch. */
  readonly collections?: CollectionsReport;
  readonly measurements: readonly Measurement<TSection>[];
  readonly violations: readonly Violation<TSection>[];
}

interface Column {
  readonly title: string;
  readonly read: (measurement: Measurement, violations: readonly Violation[]) => string;
  /** Printed only when a measurement has a value in it. */
  readonly optional?: boolean;
}

const COLUMNS: readonly Column[] = [
  { title: "section", read: (measurement) => measurement.section },
  { title: "name", read: (measurement) => measurement.name },
  { title: "cold ms", read: (measurement) => formatSummary(measurement.coldMs) },
  { title: "warm ms", read: (measurement) => formatSummary(measurement.warmMs) },
  { title: "ms", read: (measurement) => formatSummary(measurement.ms) },
  { title: "1st byte cold", read: (measurement) => formatSummary(measurement.firstByteColdMs), optional: true },
  { title: "1st byte warm", read: (measurement) => formatSummary(measurement.firstByteWarmMs), optional: true },
  { title: "1st byte ms", read: (measurement) => formatSummary(measurement.firstByteMs), optional: true },
  { title: "statements", read: (measurement) => (measurement.statements === undefined ? "" : String(measurement.statements)) },
  { title: "rows", read: (measurement) => (measurement.rows === undefined ? "" : String(measurement.rows)) },
  { title: "bytes", read: (measurement) => (measurement.bytes === undefined ? "" : String(measurement.bytes)) },
  { title: "budgets", read: (measurement, violations) => formatVerdict(violations, measurement) },
];

/** The result as one table (durations as median with the range) plus the CPU reference and a verdict line. */
export function formatReport(result: BenchResult): string {
  const cells = (column: Column): string[] => result.measurements.map((measurement) => column.read(measurement, result.violations));
  const columns = COLUMNS.filter((column) => column.optional !== true || cells(column).some((cell) => cell !== ""));
  const header = columns.map((column) => column.title);
  const rows = result.measurements.map((measurement) => columns.map((column) => column.read(measurement, result.violations)));
  const table = [header, ...rows];
  const widths = header.map((_, column) => Math.max(...table.map((row) => (row[column] ?? "").length)));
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
    ...(result.collections === undefined ? [] : [formatCollections(result.collections)]),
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
      ...(result.collections === undefined ? {} : { collections: result.collections }),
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
