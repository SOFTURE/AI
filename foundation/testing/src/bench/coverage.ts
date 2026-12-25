/** The registries a coverage guard compares: what exists in the code and what the benchmark measures. */
export interface BenchCoverageInput {
  /** Every write handler, tool or route the code has, by the name its scenario uses. */
  readonly entries: readonly string[];
  /** The names the benchmark has a scenario for. */
  readonly scenarios: readonly string[];
  /** Entries with no scenario on purpose, each with its reason. */
  readonly exemptions?: Readonly<Record<string, string>>;
}

export interface BenchCoverage {
  /** Entries with neither a scenario nor a reason: a new handler nobody measures. */
  readonly missing: readonly string[];
  /** Scenarios for a name the code no longer has. */
  readonly unknown: readonly string[];
  /** Exemptions that are no longer needed (the entry is gone or has a scenario) or name no reason. */
  readonly staleExemptions: readonly string[];
}

/** Compares the benchmark's registries against the code; every list is sorted. */
export function findBenchCoverageGaps(input: BenchCoverageInput): BenchCoverage {
  const entries = new Set(input.entries);
  const scenarios = new Set(input.scenarios);
  const exemptions = input.exemptions ?? {};
  const hasReason = (name: string): boolean => (exemptions[name] ?? "").trim() !== "";
  const missing = [...entries].filter((name) => !scenarios.has(name) && !hasReason(name));
  const unknown = [...scenarios].filter((name) => !entries.has(name));
  const staleExemptions = Object.keys(exemptions).filter((name) => !entries.has(name) || scenarios.has(name) || !hasReason(name));
  return { missing: missing.sort(), unknown: unknown.sort(), staleExemptions: staleExemptions.sort() };
}

/** Throws, listing every gap, unless each entry has a scenario or a named reason and nothing is stale. */
export function assertBenchCoverage(input: BenchCoverageInput): void {
  const gaps = findBenchCoverageGaps(input);
  const lines = [
    ...gaps.missing.map((name) => `- ${name}: no benchmark scenario and no reason for none`),
    ...gaps.unknown.map((name) => `- ${name}: a scenario for a name the code does not have`),
    ...gaps.staleExemptions.map((name) => `- ${name}: an exemption with no reason, or for a name that is gone or measured`),
  ];
  if (lines.length > 0) throw new Error(`Benchmark coverage has ${String(lines.length)} gap(s):\n${lines.join("\n")}`);
}
