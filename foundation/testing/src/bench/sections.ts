import type { Measurement } from "./budgets.js";
import type { BenchOptions } from "./options.js";
import { summarize, type Summary } from "./stats.js";

/** A sample shorter than this measured nothing: a cached input, a skipped path. */
export const MIN_SAMPLE_MS = 1;

/** What one request to the benchmarked server answered. */
export interface PageResponse {
  readonly ms: number;
  readonly status: number;
  readonly bytes: number;
  /** SQL statements the server sent for this request. */
  readonly statements: number;
}

export interface PageRequest {
  readonly cookie?: string;
  readonly method?: string;
  readonly body?: string;
  readonly headers?: Readonly<Record<string, string>>;
}

/** Sends one request at a time to the benchmarked server. */
export interface BenchClient {
  request(path: string, init?: PageRequest): Promise<PageResponse>;
}

/** What a section gets from the run. */
export interface BenchContext {
  readonly options: BenchOptions;
  /** The benchmarked server; `undefined` when the run started none. */
  readonly client: BenchClient | undefined;
  /** The cumulative SQL statement count of this process (the `pg` counter), for in-process calls. */
  readonly readStatements: (() => number) | undefined;
  /** The clock, in ms. */
  readonly now: () => number;
  /** Whether `--only` lets the scenario `name` of `section` run. */
  includes(section: string, name: string): boolean;
}

/** One section of a benchmark: it measures its scenarios and returns one measurement each. */
export interface BenchSection<TSection extends string = string> {
  readonly section: TSection;
  /** The section names and scenario names `--only` can pick it by. */
  readonly labels: readonly string[];
  readonly needsServer: boolean;
  run(context: BenchContext): Promise<Measurement<TSection>[]>;
}

/** A section that could not measure: the run exits 2. */
export class BenchFailure extends Error {
  override readonly name = "BenchFailure";
}

export interface RouteScenario {
  readonly name: string;
  /** Default: `name`. */
  readonly path?: string;
  readonly cookie?: string;
}

export interface RouteSectionOptions<TSection extends string> {
  /** Default: `"route"`. */
  readonly section?: TSection;
  readonly routes: readonly RouteScenario[];
  /** The session cookie of the benchmarked account, for every route without its own. */
  readonly cookie?: string;
  /** Changes the account's data by one unit, so the next request is cold. */
  readonly touch: () => Promise<void> | void;
}

/**
 * Pages of the benchmarked server: per run, `touch()`, a cold request, then the same request warm. Statements and
 * bytes are those of the last cold request. A status of 400 or more fails the section.
 */
export function benchRoutes<TSection extends string = "route">(options: RouteSectionOptions<TSection>): BenchSection<TSection> {
  const section = options.section ?? ("route" as TSection);
  return {
    section,
    labels: [section, ...options.routes.map((route) => route.name)],
    needsServer: true,
    async run(context) {
      const client = requireClient(context, section);
      const measurements: Measurement<TSection>[] = [];
      for (const route of options.routes) {
        if (!context.includes(section, route.name)) continue;
        const path = route.path ?? route.name;
        const init = { cookie: route.cookie ?? options.cookie };
        const cold: number[] = [];
        const warm: number[] = [];
        let last: PageResponse | undefined;
        for (let run = 0; run < context.options.runs; run += 1) {
          await options.touch();
          last = expectPage(section, route.name, await client.request(path, init));
          cold.push(last.ms);
          warm.push(expectPage(section, route.name, await client.request(path, init)).ms);
        }
        measurements.push({
          section,
          name: route.name,
          coldMs: summarizeSamples(section, route.name, cold),
          warmMs: summarizeSamples(section, route.name, warm),
          ...(last === undefined ? {} : { statements: last.statements, bytes: last.bytes }),
        });
      }
      return measurements;
    },
  };
}

export interface WriteScenario {
  readonly name: string;
  /** Runs before each sample, untimed: puts the data where the write starts. */
  readonly prepare?: () => Promise<void> | void;
  /** The handler, called in this process. */
  readonly run: () => Promise<unknown>;
  /** A page requested right after the write: the scenario is then also measured as "save to refreshed page". */
  readonly page?: string;
}

export interface WriteSectionOptions<TSection extends string> {
  /** Default: `"write"`. */
  readonly section?: TSection;
  /** The section of the write followed by its page. Default: `"save"`. */
  readonly saveSection?: TSection;
  readonly writes: readonly WriteScenario[];
  readonly cookie?: string;
}

/**
 * Write handlers called in this process: the time and SQL statements of one call (statements of the last sample).
 * A scenario with `page` adds a measurement in the save section: the write and the page after it, timed together.
 */
export function benchWrites<TSection extends string = "write" | "save">(options: WriteSectionOptions<TSection>): BenchSection<TSection> {
  const section = options.section ?? ("write" as TSection);
  const saveSection = options.saveSection ?? ("save" as TSection);
  return {
    section,
    labels: [section, saveSection, ...options.writes.map((write) => write.name)],
    needsServer: options.writes.some((write) => write.page !== undefined),
    async run(context) {
      const readStatements = requireStatements(context, section);
      const measurements: Measurement<TSection>[] = [];
      for (const write of options.writes) {
        const timesWrite = context.includes(section, write.name);
        const timesSave = write.page !== undefined && context.includes(saveSection, write.name);
        if (!timesWrite && !timesSave) continue;
        const writeSamples: number[] = [];
        const saveSamples: number[] = [];
        let statements = 0;
        for (let run = 0; run < context.options.runs; run += 1) {
          await write.prepare?.();
          const before = readStatements();
          const startedAt = context.now();
          await write.run();
          const writeMs = context.now() - startedAt;
          statements = readStatements() - before;
          writeSamples.push(writeMs);
          if (write.page !== undefined) {
            const page = expectPage(saveSection, write.name, await requireClient(context, saveSection).request(write.page, { cookie: options.cookie }));
            saveSamples.push(writeMs + page.ms);
          }
        }
        if (timesWrite) measurements.push({ section, name: write.name, ms: summarizeSamples(section, write.name, writeSamples), statements });
        if (timesSave) measurements.push({ section: saveSection, name: write.name, ms: summarizeSamples(saveSection, write.name, saveSamples) });
      }
      return measurements;
    },
  };
}

export interface CallScenario {
  readonly name: string;
  readonly call: () => Promise<unknown>;
}

export interface CallSectionOptions<TSection extends string> {
  readonly section: TSection;
  readonly calls: readonly CallScenario[];
  /** Changes the data by one unit; with it, each call is measured cold and warm, without it as one duration. */
  readonly touch?: () => Promise<void> | void;
}

/** Any other call, such as a tool endpoint: timed in this process, with its statements when a counter is installed. */
export function benchCalls<TSection extends string>(options: CallSectionOptions<TSection>): BenchSection<TSection> {
  const { section, touch } = options;
  return {
    section,
    labels: [section, ...options.calls.map((scenario) => scenario.name)],
    needsServer: false,
    async run(context) {
      const measurements: Measurement<TSection>[] = [];
      for (const scenario of options.calls) {
        if (!context.includes(section, scenario.name)) continue;
        const first: number[] = [];
        const repeat: number[] = [];
        let statements: number | undefined;
        const timeCall = async (): Promise<number> => {
          const before = context.readStatements?.();
          const startedAt = context.now();
          await scenario.call();
          const ms = context.now() - startedAt;
          if (before !== undefined && context.readStatements !== undefined) statements = context.readStatements() - before;
          return ms;
        };
        for (let run = 0; run < context.options.runs; run += 1) {
          await touch?.();
          first.push(await timeCall());
          if (touch !== undefined) repeat.push(await timeCall());
        }
        const timing =
          touch === undefined
            ? { ms: summarizeSamples(section, scenario.name, first) }
            : { coldMs: summarizeSamples(section, scenario.name, first), warmMs: summarizeSamples(section, scenario.name, repeat) };
        measurements.push({ section, name: scenario.name, ...timing, ...(statements === undefined ? {} : { statements }) });
      }
      return measurements;
    },
  };
}

function summarizeSamples(section: string, name: string, samples: readonly number[]): Summary {
  const tooShort = samples.find((sample) => sample < MIN_SAMPLE_MS);
  if (tooShort !== undefined) {
    throw new BenchFailure(
      `${section} ${name}: a sample took ${tooShort.toFixed(3)} ms, under ${String(MIN_SAMPLE_MS)} ms; the scenario measured nothing (a reused input, a cache, a skipped path).`,
    );
  }
  return summarize(samples);
}

function expectPage(section: string, name: string, response: PageResponse): PageResponse {
  if (response.status >= 400) throw new BenchFailure(`${section} ${name}: the server answered ${String(response.status)}.`);
  return response;
}

function requireClient(context: BenchContext, section: string): BenchClient {
  if (context.client === undefined) throw new BenchFailure(`${section}: the section needs the benchmarked server, and the run started none.`);
  return context.client;
}

function requireStatements(context: BenchContext, section: string): () => number {
  if (context.readStatements === undefined) {
    throw new BenchFailure(`${section}: the section counts statements and no counter is installed (pass readStatements to runBench).`);
  }
  return context.readStatements;
}
