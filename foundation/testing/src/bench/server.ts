import { spawn, type ChildProcess } from "node:child_process";

import { readProcessStatements, STATEMENT_COUNTER_PRELOAD } from "../pg/statement-counter.js";
import { assertPortFree, collectOutput, killProcessGroup, stopProcessGroup, waitUntilHealthy } from "../process/child-server.js";
import { parseCpuList, pinCommand, readPeakMemoryMb } from "./process-info.js";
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
  /** Processors to pin the server to, as `taskset -c` takes them (`"0-1"`); ignored where `taskset` is missing. */
  readonly cpus?: string;
  /**
   * Busy processes beside the server, as on a shared machine: `count` Node loops (default one per processor of
   * `cpus`), pinned to `cpus` where `taskset` is available, stopped with the server.
   */
  readonly neighbours?: { readonly cpus: string; readonly count?: number };
}

export interface BenchServer extends BenchServerHandle {
  readonly baseURL: string;
  /** The server's process id (the leader of its process group). */
  readonly pid: number;
  /** The process ids of the busy neighbours (`neighbours`), stopped with the server. */
  readonly neighbourPids: readonly number[];
  /** The processor list the server is pinned to; `undefined` when it runs unpinned. */
  readonly pinnedCpus: string | undefined;
  /** The peak resident memory of the server and its descendants, in MB; `undefined` without `/proc`. */
  readPeakMemoryMb(): number | undefined;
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
  const neighbourCount = options.neighbours === undefined ? 0 : (options.neighbours.count ?? parseCpuList(options.neighbours.cpus).length);
  if (options.cpus !== undefined) parseCpuList(options.cpus);
  const pinned = pinCommand(options.cpus, process.execPath, [...execArgv, options.script, ...(options.args ?? [])]);
  const child = spawn(pinned.command, pinned.args, {
    cwd: options.cwd,
    env: { ...process.env, HOSTNAME: "127.0.0.1", ...options.env, PORT: String(options.port) },
    detached: true,
    stdio: ["ignore", "pipe", "pipe", "ipc"],
  });
  const output = collectOutput(child);
  const neighbours: ChildProcess[] = [];
  const killOnExit = (): void => {
    killProcessGroup(child.pid);
    for (const neighbour of neighbours) killProcessGroup(neighbour.pid);
  };
  process.once("exit", killOnExit);
  const stop = async (): Promise<void> => {
    process.off("exit", killOnExit);
    if (child.connected) child.disconnect();
    await Promise.all([stopProcessGroup(child), ...neighbours.map((neighbour) => stopProcessGroup(neighbour))]);
  };
  for (let index = 0; index < neighbourCount; index += 1) neighbours.push(startNeighbour(options.neighbours?.cpus));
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
    const text = init.readBody === true ? { body: new TextDecoder().decode(body) } : {};
    return { ms, status: response.status, bytes: body.byteLength, statements, ...text };
  };
  const pid = child.pid;
  if (pid === undefined) {
    await stop();
    throw new Error(`${options.script} has no process id after it answered.`);
  }
  return {
    baseURL,
    pid,
    neighbourPids: neighbours.flatMap((neighbour) => (neighbour.pid === undefined ? [] : [neighbour.pid])),
    pinnedCpus: pinned.pinned ? options.cpus : undefined,
    readPeakMemoryMb: () => readPeakMemoryMb(pid),
    request(path, init = {}) {
      const answer = queue.then(() => send(path, init));
      queue = answer.catch(() => undefined);
      return answer;
    },
    stop,
  };
}

/** A busy Node loop as a neighbour process: its own group, no output, pinned when `taskset` is available. */
function startNeighbour(cpus: string | undefined): ChildProcess {
  const pinned = pinCommand(cpus, process.execPath, ["-e", "for (;;) {}"]);
  return spawn(pinned.command, pinned.args, { detached: true, stdio: "ignore" });
}
