import type { Measurement } from "./budgets.js";
import type { UndoJournal } from "./journal.js";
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
  /** The body as text, when the request asked for it (`readBody`). */
  readonly body?: string;
  /** The time until the response's head arrived (the first byte), when the client measures it. */
  readonly firstByteMs?: number;
  /** The response's headers by lower-case name (a repeated header as one joined value), when the client reads them. */
  readonly headers?: Readonly<Record<string, string>>;
}

export interface PageRequest {
  readonly cookie?: string;
  readonly method?: string;
  readonly body?: string;
  readonly headers?: Readonly<Record<string, string>>;
  /** Return the body as text in `body`, for a check of the answer. */
  readonly readBody?: boolean;
}

/** Whether the benchmarked server's process still runs, to explain a request that got no answer. */
export interface BenchProcessState {
  readonly pid: number;
  readonly running: boolean;
  /** The exit code, once the process exited on its own. */
  readonly exitCode?: number;
  /** The signal that ended the process. */
  readonly signal?: string;
}

/** Sends one request at a time to the benchmarked server. */
export interface BenchClient {
  /** The server's origin, e.g. `http://127.0.0.1:3100`; a browser section needs it. */
  readonly baseURL?: string;
  request(path: string, init?: PageRequest): Promise<PageResponse>;
  /** The server's process and whether it runs; named in the failure of a request without an answer. */
  readProcess?(): BenchProcessState;
}

/** What a section gets from the run. */
export interface BenchContext {
  readonly options: BenchOptions;
  /** The benchmarked server; `undefined` when the run started none. */
  readonly client: BenchClient | undefined;
  /** The cumulative SQL statement count of this process (the `pg` counter), for in-process calls. */
  readonly readStatements: (() => number) | undefined;
  /** The run's undo journal (`BenchConfig.journal`); `undefined` without one. */
  readonly journal?: UndoJournal;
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
        const cold: PageResponse[] = [];
        const warm: PageResponse[] = [];
        for (let run = 0; run < context.options.runs; run += 1) {
          await options.touch();
          cold.push(expectPage(section, route.name, await sendRequest(client, section, route.name, path, init)));
          warm.push(expectPage(section, route.name, await sendRequest(client, section, route.name, path, init)));
        }
        const last = cold.at(-1);
        measurements.push({
          section,
          name: route.name,
          coldMs: summarizeSamples(section, route.name, cold.map((response) => response.ms)),
          warmMs: summarizeSamples(section, route.name, warm.map((response) => response.ms)),
          ...summarizeFirstBytes({ firstByteColdMs: cold, firstByteWarmMs: warm }),
          ...(last === undefined ? {} : { statements: last.statements, bytes: last.bytes }),
        });
      }
      return measurements;
    },
  };
}

/** SQL run on the undo journal's client, or a function: puts the data where a write starts. */
export type PrepareStep = string | (() => Promise<void> | void);

export interface WriteScenario {
  readonly name: string;
  /** Runs before each sample, untimed: SQL (needs `BenchConfig.journal`) or a function. Undone with the write. */
  readonly prepare?: PrepareStep;
  /** Other calls before each sample, untimed, after `prepare` (e.g. creating what the write deletes). Undone with it. */
  readonly setup?: () => Promise<unknown>;
  /** The handler, called in this process. A `Response` it returns is read in full. */
  readonly run: () => Promise<unknown>;
  /**
   * Reads the answer of one call made before the measurement (a `Response` as its body text, anything else as it is)
   * and refuses an error answer: return a message, or throw, to fail the scenario with it.
   */
  readonly check?: (answer: unknown) => string | undefined | void;
  /**
   * With a journal, a scenario whose call wrote no row fails (a refused call answers fast too). `false` for a call that
   * only reads, such as one that needs a prepared account. Default: true.
   */
  readonly writes?: boolean;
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
 * With an undo journal (`BenchConfig.journal`), each scenario is first called once and checked outside the
 * measurement and must write a row, every sample is undone after it, and `rows` holds the rows one call wrote. Every
 * scenario runs; their failures are reported together.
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
      const { journal } = context;
      const measurements: Measurement<TSection>[] = [];
      const failures: string[] = [];
      for (const write of options.writes) {
        const timesWrite = context.includes(section, write.name);
        const timesSave = write.page !== undefined && context.includes(saveSection, write.name);
        if (!timesWrite && !timesSave) continue;
        try {
          if (journal !== undefined || write.check !== undefined) await checkWrite(context, section, write);
          const writeSamples: number[] = [];
          const saveSamples: number[] = [];
          let statements = 0;
          let rows: number | undefined;
          for (let run = 0; run < context.options.runs; run += 1) {
            const base = await prepareStep(context, section, write);
            try {
              const before = readStatements();
              const startedAt = context.now();
              await readAnswer(await write.run());
              const writeMs = context.now() - startedAt;
              statements = readStatements() - before;
              writeSamples.push(writeMs);
              if (journal !== undefined) rows = (await journal.settle()) - base;
              if (write.page !== undefined) {
                const client = requireClient(context, saveSection);
                const page = expectPage(saveSection, write.name, await sendRequest(client, saveSection, write.name, write.page, { cookie: options.cookie }));
                saveSamples.push(writeMs + page.ms);
              }
            } finally {
              await journal?.undo();
            }
          }
          const written = rows === undefined ? {} : { rows };
          if (timesWrite) measurements.push({ section, name: write.name, ms: summarizeSamples(section, write.name, writeSamples), statements, ...written });
          if (timesSave) measurements.push({ section: saveSection, name: write.name, ms: summarizeSamples(saveSection, write.name, saveSamples) });
        } catch (error) {
          if (!(error instanceof BenchFailure)) throw error;
          failures.push(error.message);
        }
      }
      throwFailures(failures);
      return measurements;
    },
  };
}

/** One call outside the measurement: the answer read in full and checked, then (with a journal) rows proven and undone. */
async function checkWrite(context: BenchContext, section: string, write: WriteScenario): Promise<void> {
  const { journal } = context;
  const base = await prepareStep(context, section, write);
  try {
    let answer: unknown;
    try {
      answer = await readAnswer(await write.run());
    } catch (error) {
      throw new BenchFailure(`${section} ${write.name}: the call threw: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
    if (write.check !== undefined) runCheck(section, write.name, write.check, answer);
    if (journal !== undefined && write.writes !== false && (await journal.settle()) - base === 0) {
      throw new BenchFailure(`${section} ${write.name}: the call wrote no row (a refused input, a missing seed row); pass writes: false for a read.`);
    }
  } finally {
    await journal?.undo();
  }
}

/** Runs `prepare` and `setup`; returns the journal's row count after them (0 without a journal). */
export async function prepareStep(
  context: BenchContext,
  section: string,
  scenario: { readonly name: string; readonly prepare?: PrepareStep; readonly setup?: () => Promise<unknown> },
): Promise<number> {
  const { journal } = context;
  if (typeof scenario.prepare === "string") {
    if (journal === undefined) throw new BenchFailure(`${section} ${scenario.name}: prepare is SQL and the run has no undo journal to run it on.`);
    await journal.execute(scenario.prepare);
  } else {
    await scenario.prepare?.();
  }
  await scenario.setup?.();
  return journal === undefined ? 0 : journal.settle();
}

/** A `Response` read to its last byte (as text); anything else as it is. */
export function readAnswer(answer: unknown): Promise<unknown> {
  return answer instanceof Response ? answer.text() : Promise.resolve(answer);
}

/** Throws one failure listing every scenario's failure, when there is any. */
export function throwFailures(failures: readonly string[]): void {
  if (failures.length === 1) throw new BenchFailure(failures[0]);
  if (failures.length > 1) throw new BenchFailure(`${String(failures.length)} scenarios failed:\n${failures.map((failure) => `- ${failure}`).join("\n")}`);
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

/** One request a scenario sends: built before the run, or per sample by `RequestScenario.request`. */
export interface BenchRequest {
  readonly path: string;
  /** Method, body and headers, e.g. `POST /api/mcp` with a JSON-RPC body, or `serverActionRequest(...)`. */
  readonly init?: Omit<PageRequest, "readBody">;
  /** The status the answer must have (e.g. `304`); without it, any status below 400. */
  readonly expectStatus?: number;
}

/** Builds a scenario's request, untimed, before every request of it; `client` may be asked first (also untimed). */
export type BuildRequest = (client: BenchClient) => BenchRequest | Promise<BenchRequest>;

interface RequestScenarioBase {
  readonly name: string;
  /**
   * Reads the body of one call made before the measurement and refuses an error answer (a tool's `isError`, an
   * action's refusal): return a message, or throw, to fail the section with it.
   */
  readonly check?: (body: string) => string | undefined | void;
  /**
   * Runs before the checked call and each sample, untimed: SQL (needs `BenchConfig.journal`) or a function. With a
   * journal, every sample is undone after it and `rows` holds the rows it wrote.
   */
  readonly prepare?: PrepareStep;
  /** Other calls before each sample, untimed, after `prepare`. Undone with the sample. */
  readonly setup?: () => Promise<unknown>;
}

/** A fixed request (`path`, `init`), or one built per request (`request`, e.g. `withCurrentCopy(...)`). */
export type RequestScenario = RequestScenarioBase &
  (
    | { readonly path: string; readonly init?: Omit<PageRequest, "readBody">; readonly request?: never }
    | { readonly request: BuildRequest; readonly path?: never; readonly init?: never }
  );

export interface RequestSectionOptions<TSection extends string> {
  readonly section: TSection;
  readonly requests: readonly RequestScenario[];
  /** The session cookie, for every request without its own in `init`. */
  readonly cookie?: string;
  /** Changes the data by one unit; with it, each request is measured cold and warm, without it as one duration. */
  readonly touch?: () => Promise<void> | void;
}

/**
 * Any request the client can send, such as a tool endpoint or a server action: one checked call outside the
 * measurement, then per run `prepare`/`setup`, `touch()`, a cold request and the same request warm (one duration
 * without `touch`). A `request` function builds the request untimed before each of them. Statements and bytes are
 * those of the last cold request, the first byte is measured when the client reports it. A status of 400 or more, or
 * another status than `expectStatus`, fails the section. A scenario whose every request expects a status is exempt
 * from `MIN_SAMPLE_MS`: its answer proves the server ran (a `304` on a local server takes well under 1 ms).
 */
export function benchRequests<TSection extends string>(options: RequestSectionOptions<TSection>): BenchSection<TSection> {
  const { section, touch } = options;
  return {
    section,
    labels: [section, ...options.requests.map((request) => request.name)],
    needsServer: true,
    async run(context) {
      const server = requireClient(context, section);
      const { journal } = context;
      const measurements: Measurement<TSection>[] = [];
      for (const scenario of options.requests) {
        if (!context.includes(section, scenario.name)) continue;
        const client = namedClient(server, section, scenario.name, options.cookie);
        const build = async (): Promise<BenchRequest> => {
          if (scenario.request === undefined) return { path: scenario.path, ...(scenario.init === undefined ? {} : { init: scenario.init }) };
          try {
            return await scenario.request(client);
          } catch (error) {
            if (error instanceof BenchFailure) throw error;
            throw new BenchFailure(`${section} ${scenario.name}: the request could not be built: ${error instanceof Error ? error.message : String(error)}`, {
              cause: error,
            });
          }
        };
        // An answer with the expected status (a 304) proves the server ran its check, however fast it was.
        let proven = true;
        const send = async (readBody?: true): Promise<PageResponse> => {
          const built = await build();
          if (built.expectStatus === undefined) proven = false;
          const response = await client.request(built.path, { ...built.init, ...(readBody === undefined ? {} : { readBody }) });
          return expectAnswer(section, scenario.name, response, built.expectStatus);
        };
        const prepares = scenario.prepare !== undefined || scenario.setup !== undefined;
        let rows: number | undefined;
        const sample = async (measure: () => Promise<void>): Promise<void> => {
          if (!prepares) return measure();
          const base = await prepareStep(context, section, scenario);
          try {
            await measure();
            if (journal !== undefined) rows = (await journal.settle()) - base;
          } finally {
            await journal?.undo();
          }
        };
        const { check } = scenario;
        if (check !== undefined) {
          await sample(async () => runCheck(section, scenario.name, check, (await send(true)).body ?? ""));
        }
        const first: PageResponse[] = [];
        const repeat: PageResponse[] = [];
        for (let run = 0; run < context.options.runs; run += 1) {
          await sample(async () => {
            await touch?.();
            first.push(await send());
            if (touch !== undefined) repeat.push(await send());
          });
        }
        const last = first.at(-1);
        const summarizeTimes = (responses: readonly PageResponse[]): Summary => {
          const times = responses.map((response) => response.ms);
          return proven ? summarize(times) : summarizeSamples(section, scenario.name, times);
        };
        const firstMs = summarizeTimes(first);
        const timing =
          touch === undefined
            ? { ms: firstMs, ...summarizeFirstBytes({ firstByteMs: first }) }
            : {
                coldMs: firstMs,
                warmMs: summarizeTimes(repeat),
                ...summarizeFirstBytes({ firstByteColdMs: first, firstByteWarmMs: repeat }),
              };
        measurements.push({
          section,
          name: scenario.name,
          ...timing,
          ...(last === undefined ? {} : { statements: last.statements, bytes: last.bytes }),
          ...(rows === undefined ? {} : { rows }),
        });
      }
      return measurements;
    },
  };
}

/**
 * A conditional request for a client holding the current copy: an untimed request reads the answer's `ETag`, then
 * the request is sent with `If-None-Match` and must answer `304`. Use it as a scenario's `request`; it runs before
 * every sample, so a write between samples (a new `ETag`) is followed.
 */
export function withCurrentCopy(request: BenchRequest): BuildRequest {
  return async (client) => {
    const current = await client.request(request.path, request.init);
    const etag = current.headers?.etag;
    if (current.status >= 400) throw new Error(`${request.path} answered ${String(current.status)} to the request for its ETag.`);
    if (etag === undefined || etag === "") throw new Error(`${request.path} answered ${String(current.status)} without an ETag, so no conditional request can be built.`);
    return { ...request, init: { ...request.init, headers: { ...request.init?.headers, "if-none-match": etag } }, expectStatus: 304 };
  };
}

/** The client of one scenario: every request carries the section's cookie unless it has its own, and is named on failure. */
function namedClient(client: BenchClient, section: string, name: string, cookie: string | undefined): BenchClient {
  return {
    ...(client.baseURL === undefined ? {} : { baseURL: client.baseURL }),
    request: (path, init = {}) => sendRequest(client, section, name, path, { ...init, cookie: init.cookie ?? cookie }),
  };
}

/**
 * Sends one request; a request without an answer (`fetch` rejected) fails as a `BenchFailure` naming the section, the
 * scenario, the request, the cause's code and message, and whether the server's process still runs.
 */
export async function sendRequest(client: BenchClient, section: string, name: string, path: string, init: PageRequest = {}): Promise<PageResponse> {
  try {
    return await client.request(path, init);
  } catch (error) {
    if (error instanceof BenchFailure) throw error;
    const state = describeProcess(await readSettledProcess(client));
    throw new BenchFailure(
      `${section} ${name}: ${init.method ?? "GET"} ${path} got no answer: ${describeCause(error)}${state === undefined ? "" : `; ${state}`}.`,
      { cause: error },
    );
  }
}

/** `fetch failed (ECONNREFUSED: connect ECONNREFUSED 127.0.0.1:3100)`: the error with its cause's code and message. */
export function describeCause(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const cause = error instanceof Error ? readCause(error.cause) : undefined;
  const own = readCause(error);
  const detail = cause ?? (own?.code === undefined ? undefined : { code: own.code });
  if (detail === undefined) return message;
  const parts = [detail.code, detail.message === message ? undefined : detail.message].filter((part) => part !== undefined && part !== "");
  return parts.length === 0 ? message : `${message} (${parts.join(": ")})`;
}

function readCause(value: unknown): { code?: string; message?: string } | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const record = value as { code?: unknown; message?: unknown; errors?: unknown };
  const code = typeof record.code === "string" ? record.code : undefined;
  const message = typeof record.message === "string" ? record.message : undefined;
  if (code === undefined && Array.isArray(record.errors) && record.errors.length > 0) {
    const inner = readCause(record.errors[0]);
    if (inner !== undefined) return { ...(inner.code === undefined ? {} : { code: inner.code }), message: inner.message ?? message };
  }
  return { ...(code === undefined ? {} : { code }), ...(message === undefined ? {} : { message }) };
}

/** How long a failed request waits for the server's exit to be seen: a crash closes the socket before its exit lands. */
const PROCESS_EXIT_WAIT_MS = 1_000;

async function readSettledProcess(client: BenchClient): Promise<BenchProcessState | undefined> {
  let state = client.readProcess?.();
  const deadline = Date.now() + PROCESS_EXIT_WAIT_MS;
  while (state?.running === true && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    state = client.readProcess?.();
  }
  return state;
}

function describeProcess(state: BenchProcessState | undefined): string | undefined {
  if (state === undefined) return undefined;
  const subject = `the server's process ${String(state.pid)}`;
  if (state.running) return `${subject} is running`;
  if (state.signal !== undefined) return `${subject} was killed by ${state.signal}`;
  return state.exitCode === undefined ? `${subject} is not running` : `${subject} exited with code ${String(state.exitCode)}`;
}

/** Summaries of first-byte times, per key, when the client reported one for every response. */
function summarizeFirstBytes<TKey extends "firstByteColdMs" | "firstByteWarmMs" | "firstByteMs">(
  samples: Readonly<Record<TKey, readonly PageResponse[]>>,
): Partial<Record<TKey, Summary>> {
  const summaries: Partial<Record<TKey, Summary>> = {};
  for (const key of Object.keys(samples) as TKey[]) {
    const times = samples[key].flatMap((response) => (response.firstByteMs === undefined ? [] : [response.firstByteMs]));
    if (times.length > 0 && times.length === samples[key].length) summaries[key] = summarize(times);
  }
  return summaries;
}

function expectAnswer(section: string, name: string, response: PageResponse, expectStatus: number | undefined): PageResponse {
  if (expectStatus === undefined) return expectPage(section, name, response);
  if (response.status !== expectStatus) {
    throw new BenchFailure(`${section} ${name}: the server answered ${String(response.status)}, expected ${String(expectStatus)}.`);
  }
  return response;
}

export function runCheck<TAnswer>(section: string, name: string, check: (answer: TAnswer) => string | undefined | void, body: TAnswer): void {
  let refusal: string | undefined | void;
  try {
    refusal = check(body);
  } catch (error) {
    refusal = error instanceof Error ? error.message : String(error);
  }
  if (typeof refusal === "string") throw new BenchFailure(`${section} ${name}: the check refused the answer: ${refusal}`);
}

export function summarizeSamples(section: string, name: string, samples: readonly number[]): Summary {
  const tooShort = samples.find((sample) => sample < MIN_SAMPLE_MS);
  if (tooShort !== undefined) {
    throw new BenchFailure(
      `${section} ${name}: a sample took ${tooShort.toFixed(3)} ms, under ${String(MIN_SAMPLE_MS)} ms; the scenario measured nothing (a reused input, a cache, a skipped path).`,
    );
  }
  return summarize(samples);
}

export function expectPage(section: string, name: string, response: PageResponse): PageResponse {
  if (response.status >= 400) throw new BenchFailure(`${section} ${name}: the server answered ${String(response.status)}.`);
  return response;
}

export function requireClient(context: BenchContext, section: string): BenchClient {
  if (context.client === undefined) throw new BenchFailure(`${section}: the section needs the benchmarked server, and the run started none.`);
  return context.client;
}

function requireStatements(context: BenchContext, section: string): () => number {
  if (context.readStatements === undefined) {
    throw new BenchFailure(`${section}: the section counts statements and no counter is installed (pass readStatements to runBench).`);
  }
  return context.readStatements;
}
