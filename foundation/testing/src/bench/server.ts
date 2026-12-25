import { spawn } from "node:child_process";

import { readProcessStatements, STATEMENT_COUNTER_PRELOAD } from "../pg/statement-counter.js";
import { assertPortFree, collectOutput, killProcessGroup, stopProcessGroup, waitUntilHealthy } from "../process/child-server.js";
import type { BenchServerHandle } from "./run.js";
import type { PageRequest, PageResponse } from "./sections.js";

/** How long the benchmarked server may take to answer its health path, in ms. */
export const BENCH_SERVER_START_TIMEOUT_MS = 120_000;

export interface BenchServerOptions {
  /** The production server's entry, run with this Node, e.g. `.next/standalone/server.js`. It gets `PORT`. */
  readonly script: string;
  readonly args?: readonly string[];
  readonly port: number;
  /** The server's working directory; the preload resolves `pg` from it. Default: the current one. */
  readonly cwd?: string;
  /** More environment for the server, on top of this process's own (e.g. `DATABASE_URL`). */
  readonly env?: Readonly<Record<string, string>>;
  /** Node options of production (e.g. `--max-old-space-size=512`), so the benchmark measures under its limits. */
  readonly nodeOptions?: readonly string[];
  /** The statement counter preload. Default: `@softure-ai/testing/pg/preload`, resolved from `cwd`. */
  readonly preload?: string;
  /** The path that answers once the server is up (any status below 500). Default: `/`. */
  readonly healthPath?: string;
  /** How long the server may take to answer `healthPath`, in ms. Default: 120 000. */
  readonly timeout?: number;
  /** The clock, in ms. Default: `performance.now`. */
  readonly now?: () => number;
}

export interface BenchServer extends BenchServerHandle {
  readonly baseURL: string;
}

/**
 * Starts the app's production build for a benchmark: a Node process of its own group, with the statement counter
 * preloaded and an IPC channel. `request` sends one request at a time (concurrent calls queue) and returns its time
 * (first byte to the last of the body), status, body bytes and the SQL statements the server sent for it. `stop()`
 * stops the group; a parent that exits kills it, and the preload exits the server when the parent disconnects.
 */
export async function startBenchServer(options: BenchServerOptions): Promise<BenchServer> {
  const baseURL = `http://127.0.0.1:${String(options.port)}`;
  await assertPortFree(options.port);
  const execArgv = [...(options.nodeOptions ?? []), "--import", options.preload ?? STATEMENT_COUNTER_PRELOAD];
  const child = spawn(process.execPath, [...execArgv, options.script, ...(options.args ?? [])], {
    cwd: options.cwd,
    env: { ...process.env, HOSTNAME: "127.0.0.1", ...options.env, PORT: String(options.port) },
    detached: true,
    stdio: ["ignore", "pipe", "pipe", "ipc"],
  });
  const output = collectOutput(child);
  const killOnExit = (): void => killProcessGroup(child.pid);
  process.once("exit", killOnExit);
  const stop = async (): Promise<void> => {
    process.off("exit", killOnExit);
    if (child.connected) child.disconnect();
    await stopProcessGroup(child);
  };
  try {
    await waitUntilHealthy(child, output, {
      url: new URL(options.healthPath ?? "/", baseURL).href,
      timeout: options.timeout ?? BENCH_SERVER_START_TIMEOUT_MS,
      label: `${options.script} on port ${String(options.port)}`,
    });
    // A server started without the preload never answers: fail here, not at the first page.
    await readProcessStatements(child);
  } catch (error) {
    await stop();
    throw error;
  }
  const now = options.now ?? (() => performance.now());
  let queue: Promise<unknown> = Promise.resolve();
  const send = async (path: string, init: PageRequest): Promise<PageResponse> => {
    const before = await readProcessStatements(child);
    const startedAt = now();
    const response = await fetch(new URL(path, baseURL), {
      method: init.method ?? "GET",
      headers: { ...init.headers, ...(init.cookie === undefined ? {} : { cookie: init.cookie }) },
      body: init.body,
      redirect: "manual",
    });
    const body = await response.arrayBuffer();
    const ms = now() - startedAt;
    const statements = (await readProcessStatements(child)) - before;
    return { ms, status: response.status, bytes: body.byteLength, statements };
  };
  return {
    baseURL,
    request(path, init = {}) {
      const answer = queue.then(() => send(path, init));
      queue = answer.catch(() => undefined);
      return answer;
    },
    stop,
  };
}
