/** The command-line options of a benchmark run. */
export interface BenchOptions {
  /** Section or scenario names to run; empty runs everything. */
  readonly only: readonly string[];
  /** Samples per scenario, 1 to 4. */
  readonly runs: number;
  /** Print the report and exit 0 whatever the budgets say. */
  readonly reportOnly: boolean;
  /** Print the result as JSON instead of the table. */
  readonly json: boolean;
  /** Run the app's build before the benchmark. */
  readonly build: boolean;
  /** The benchmarked server's port. */
  readonly port: number;
}

export type BenchArgs = { readonly ok: true; readonly options: BenchOptions } | { readonly ok: false; readonly error: string };

export const DEFAULT_BENCH_RUNS = 3;
export const MAX_BENCH_RUNS = 4;
export const DEFAULT_BENCH_PORT = 3100;

export const BENCH_USAGE =
  "Usage: bench [--only <section|scenario>[,...]] [--runs 1-4] [--report-only] [--json] [--build] [--port <port>]";

const FLAGS = new Set(["--report-only", "--json", "--build"]);
const VALUED = new Set(["--only", "--runs", "--port"]);

/** Reads `argv` (without the node and script paths); an unknown flag or a bad value is an error naming it. */
export function parseBenchArgs(argv: readonly string[]): BenchArgs {
  const only: string[] = [];
  let runs = DEFAULT_BENCH_RUNS;
  let port = DEFAULT_BENCH_PORT;
  const flags = new Set<string>();
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index] ?? "";
    const [name = "", inline] = splitInline(argument);
    if (FLAGS.has(name) && inline === undefined) {
      flags.add(name);
      continue;
    }
    if (!VALUED.has(name)) return { ok: false, error: `Unknown argument "${argument}". ${BENCH_USAGE}` };
    const value = inline ?? argv[(index += 1)];
    if (value === undefined || value === "" || value.startsWith("--")) {
      return { ok: false, error: `${name} needs a value. ${BENCH_USAGE}` };
    }
    if (name === "--only") {
      only.push(...value.split(",").map((part) => part.trim()).filter((part) => part !== ""));
    } else if (name === "--runs") {
      const parsed = readInteger(value);
      if (parsed === undefined || parsed < 1 || parsed > MAX_BENCH_RUNS) return { ok: false, error: `--runs must be 1 to ${String(MAX_BENCH_RUNS)}, got "${value}".` };
      runs = parsed;
    } else {
      const parsed = readInteger(value);
      if (parsed === undefined || parsed < 1 || parsed > 65_535) return { ok: false, error: `--port must be 1 to 65535, got "${value}".` };
      port = parsed;
    }
  }
  return {
    ok: true,
    options: { only, runs, reportOnly: flags.has("--report-only"), json: flags.has("--json"), build: flags.has("--build"), port },
  };
}

function splitInline(argument: string): [string, string | undefined] {
  const equals = argument.indexOf("=");
  return argument.startsWith("--") && equals > 0 ? [argument.slice(0, equals), argument.slice(equals + 1)] : [argument, undefined];
}

function readInteger(value: string): number | undefined {
  return /^\d+$/.test(value) ? Number(value) : undefined;
}
