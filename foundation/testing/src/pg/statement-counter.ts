// SQL statement counts of a node-postgres process (issue #2050), for a benchmark or a script. The count is taken on
// `Client.prototype.query`, the one call every statement passes through: a pool query checks a client out and calls
// it, and a transaction's statements go to its client directly, so `begin` and `commit` count too. A counter on the
// pool would miss a transaction's statements. `pg` is an optional peer, resolved only when a counter is installed;
// the declarations never name it.
import type { ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";

/** The `type` of the IPC messages that ask a process for its count and carry the answer. */
export const STATEMENT_COUNT_MESSAGE = "softure:statements";

/** The module to preload with `node --import` into a spawned server so its parent can read its count over IPC. */
export const STATEMENT_COUNTER_PRELOAD = "@softure-ai/testing/pg/preload";

/** The question a parent sends: `{ type: STATEMENT_COUNT_MESSAGE, id }`. */
export interface StatementCountRequest {
  readonly type: typeof STATEMENT_COUNT_MESSAGE;
  readonly id: number;
}

/** The answer: the process's count so far, for the question with the same `id`. */
export interface StatementCountAnswer {
  readonly type: typeof STATEMENT_COUNT_MESSAGE;
  readonly id: number;
  readonly statements: number;
}

/** The part of the `pg` module a counter patches. */
export interface PgModuleLike {
  readonly Client: { readonly prototype: object };
}

export interface InstallStatementCounterOptions {
  /** The `pg` module to count on. Default: `pg` resolved from `from`. */
  readonly pg?: PgModuleLike;
  /**
   * The folder `pg` is resolved from when `pg` is not given. Default `process.cwd()`: a standalone Next.js build keeps
   * `pg` external, so the instance the app uses is the one its working directory resolves.
   */
  readonly from?: string;
}

/** Reads a counter's total so far. */
export type ReadStatementCount = () => number;

interface CounterState {
  statements: number;
}

type QueryMethod = (this: unknown, ...args: unknown[]) => unknown;

const counters = new WeakMap<object, CounterState>();

/**
 * Counts every statement this process sends through `pg` from now on and returns a reader of the total. The count is
 * cumulative and never reset: for one request, read before it and after it and take the difference. Installing again
 * on the same `pg` returns a reader of the same counter, so nothing is counted twice. Throws when `pg` cannot be
 * resolved or has no `Client.prototype.query`.
 */
export function installStatementCounter(options: InstallStatementCounterOptions = {}): ReadStatementCount {
  const pg = options.pg ?? loadPg(options.from ?? process.cwd());
  const prototype = pg.Client.prototype as { query?: unknown };
  const known = counters.get(prototype);
  if (known !== undefined) {
    return () => known.statements;
  }
  if (typeof prototype.query !== "function") {
    throw new Error("installStatementCounter: pg.Client.prototype.query is not a function; pass the pg module the app uses");
  }
  const state: CounterState = { statements: 0 };
  const originalQuery = prototype.query as QueryMethod;
  prototype.query = function countedQuery(this: unknown, ...args: unknown[]): unknown {
    state.statements += 1;
    return originalQuery.apply(this, args);
  };
  counters.set(prototype, state);
  return () => state.statements;
}

export interface ReadProcessStatementsOptions {
  /** How long to wait for the answer. Default 5000 ms. */
  readonly timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 5000;
let nextRequestId = 1;

/**
 * Asks a child process started with the preload (`node --import @softure-ai/testing/pg/preload`) and an IPC channel
 * for its count so far. Rejects when the child has no IPC channel, exits or does not answer in time (a child without
 * the preload never answers).
 */
export function readProcessStatements(child: ChildProcess, options: ReadProcessStatementsOptions = {}): Promise<number> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!child.connected) {
    return Promise.reject(new Error("readProcessStatements: the child has no IPC channel; spawn it with stdio 'ipc' (fork, or spawn with an 'ipc' entry)"));
  }
  const id = nextRequestId++;
  return new Promise<number>((resolve, reject) => {
    const settle = (finish: () => void): void => {
      clearTimeout(timer);
      child.off("message", onMessage);
      child.off("exit", onExit);
      finish();
    };
    const onMessage = (message: unknown): void => {
      if (isAnswer(message, id)) settle(() => resolve(message.statements));
    };
    const onExit = (): void => {
      settle(() => reject(new Error(`readProcessStatements: the child exited before answering (pid ${String(child.pid)})`)));
    };
    const timer = setTimeout(() => {
      settle(() =>
        reject(new Error(`readProcessStatements: no answer within ${String(timeoutMs)} ms; was the child started with --import ${STATEMENT_COUNTER_PRELOAD}?`)),
      );
    }, timeoutMs);
    child.on("message", onMessage);
    child.on("exit", onExit);
    const request: StatementCountRequest = { type: STATEMENT_COUNT_MESSAGE, id };
    child.send(request, (error) => {
      if (error !== null) settle(() => reject(new Error("readProcessStatements: the question could not be sent", { cause: error })));
    });
  });
}

/** The part of `process` the count service uses. */
export interface StatementCountHost {
  on(event: "message", listener: (message: unknown) => void): unknown;
  on(event: "disconnect", listener: () => void): unknown;
  send?: (message: StatementCountAnswer) => unknown;
  exit(code?: number): unknown;
}

/**
 * Answers a parent's count questions with `read()` and exits the process when the parent disconnects, so a killed
 * benchmark does not leave a server on its port answering the next run with an old build. The preload runs it on
 * `process`.
 */
export function startStatementCountService(read: ReadStatementCount, host: StatementCountHost): void {
  host.on("message", (message: unknown) => {
    if (isRequest(message) && typeof host.send === "function") {
      host.send({ type: STATEMENT_COUNT_MESSAGE, id: message.id, statements: read() });
    }
  });
  host.on("disconnect", () => {
    host.exit(0);
  });
}

function loadPg(from: string): PgModuleLike {
  let loaded: unknown;
  try {
    loaded = createRequire(join(from, "package.json"))("pg");
  } catch (error) {
    throw new Error(`installStatementCounter: pg could not be resolved from ${from}; install pg or pass the module as { pg }`, { cause: error });
  }
  if (!isPgModule(loaded)) {
    throw new Error(`installStatementCounter: the pg resolved from ${from} has no Client`);
  }
  return loaded;
}

function isPgModule(value: unknown): value is PgModuleLike {
  if (typeof value !== "object" && typeof value !== "function") return false;
  if (value === null) return false;
  const client = (value as { Client?: unknown }).Client;
  return typeof client === "function";
}

function isRequest(message: unknown): message is StatementCountRequest {
  if (typeof message !== "object" || message === null) return false;
  const record = message as Record<string, unknown>;
  return record.type === STATEMENT_COUNT_MESSAGE && typeof record.id === "number" && !("statements" in record);
}

function isAnswer(message: unknown, id: number): message is StatementCountAnswer {
  if (typeof message !== "object" || message === null) return false;
  const record = message as Record<string, unknown>;
  return record.type === STATEMENT_COUNT_MESSAGE && record.id === id && typeof record.statements === "number";
}
