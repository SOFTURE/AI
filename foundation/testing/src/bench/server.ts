import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { readProcessStatements, STATEMENT_COUNTER_PRELOAD } from "../pg/statement-counter.js";
import { assertPortFree, collectOutput, killProcessGroup, stopProcessGroup, waitUntilHealthy } from "../process/child-server.js";
import {
  COLLECTION_WATCH_PRELOAD,
  COLLECTIONS_FILE_ENV,
  COLLECTIONS_PAUSE_ENV,
  emptyCollections,
  readCollectionsFile,
  type CollectionsReport,
} from "./collections.js";
import { createMemoryGroup, joinGroupCommand, type MemoryGroupOptions, type MemoryLimitReport } from "./memory-limit.js";
import { parseCpuList, pinCommand, readPeakMemoryMb } from "./process-info.js";
import type { BenchServerHandle } from "./run.js";
import type { BenchProcessState, PageRequest, PageResponse } from "./sections.js";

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
  /**
   * The container's memory limit, in MB: the server runs in a control group with this limit (cgroup v2, then v1) and
   * the report gives the group's peak and out-of-memory kills. Where no group can be made, the server gets
   * `--max-old-space-size` (unless `nodeOptions` sets one) and the report says the kernel enforced nothing.
   */
  readonly memoryLimitMb?: number;
  /** Where the control group is looked up; for tests. */
  readonly memoryGroup?: MemoryGroupOptions;
  /**
   * Watch the server's garbage collections: the watch preload (`@softure-ai/testing/bench/collections-preload`,
   * resolved from `cwd`) counts short and full collections, their time, the longest pause and the pauses over
   * `pauseThresholdMs` (default 50), and `readCollections()` answers them. Off by default.
   */
  readonly collections?: boolean | CollectionWatchServerOptions;
}

export interface CollectionWatchServerOptions {
  /** Pauses longer than this, in ms, are counted apart. Default: 50. */
  readonly pauseThresholdMs?: number;
  /** The watch preload. Default: `@softure-ai/testing/bench/collections-preload`, resolved from `cwd`. */
  readonly preload?: string;
}

export interface BenchServer extends BenchServerHandle {
  readonly baseURL: string;
  /** The server's process id (the leader of its process group). */
  readonly pid: number;
  /** The process ids of the busy neighbours (`neighbours`), stopped with the server. */
  readonly neighbourPids: readonly number[];
  /** The processor list the server is pinned to; `undefined` when it runs unpinned. */
  readonly pinnedCpus: string | undefined;
  /** The server's process and whether it still runs (its exit code or signal once it ended). */
  readProcess(): BenchProcessState;
  /** The peak resident memory of the server and its descendants, in MB; `undefined` without `/proc`. */
  readPeakMemoryMb(): number | undefined;
  /** The memory limit and how the server kept it; `undefined` without `memoryLimitMb`. Final once `stop()` returned. */
  readMemoryLimit(): Promise<MemoryLimitReport | undefined>;
  /**
   * The server's collections (`collections`); `undefined` without the watch. Up to a second old while the server runs,
   * final once `stop()` returned (the last second's when the server was killed).
   */
  readCollections(): Promise<CollectionsReport | undefined>;
}

/** How long `stop()` waits for a watched server to exit on its own after the disconnect, so its watch writes last. */
const WATCHED_EXIT_WAIT_MS = 2_000;

/**
 * Starts the app's production build for a benchmark: a Node process of its own group, with the statement counter
 * preloaded and an IPC channel. `request` sends one request at a time (concurrent calls queue) and returns its time
 * (to the last byte of the body), the time to its first byte (the response's head), status, headers, body bytes and
 * the SQL statements the server sent for it. `readProcess()` tells whether the server still runs. `stop()`
 * stops the group; a parent that exits kills it, and the preload exits the server when the parent disconnects.
 */
export async function startBenchServer(options: BenchServerOptions): Promise<BenchServer> {
  const baseURL = `http://127.0.0.1:${String(options.port)}`;
  await assertPortFree(options.port);
  const neighbourCount = options.neighbours === undefined ? 0 : (options.neighbours.count ?? parseCpuList(options.neighbours.cpus).length);
  if (options.cpus !== undefined) parseCpuList(options.cpus);
  const watch = options.collections === undefined || options.collections === false ? undefined : options.collections === true ? {} : options.collections;
  // Checked before anything starts.
  const pauseThresholdMs = watch === undefined ? undefined : emptyCollections(watch.pauseThresholdMs).pauseThresholdMs;
  const limitMb = options.memoryLimitMb;
  const group = limitMb === undefined ? undefined : await createMemoryGroup(limitMb, options.memoryGroup);
  const heapLimit =
    limitMb !== undefined && group === undefined && !(options.nodeOptions ?? []).some((option) => option.startsWith("--max-old-space-size"))
      ? [`--max-old-space-size=${String(Math.floor(limitMb))}`]
      : [];
  const watchDir = watch === undefined ? undefined : await mkdtemp(join(tmpdir(), "softure-bench-collections-"));
  const collectionsFile = watchDir === undefined ? undefined : join(watchDir, "collections.json");
  const watchArgs = watch === undefined ? [] : ["--import", watch.preload ?? COLLECTION_WATCH_PRELOAD];
  const watchEnv =
    collectionsFile === undefined || pauseThresholdMs === undefined
      ? {}
      : { [COLLECTIONS_FILE_ENV]: collectionsFile, [COLLECTIONS_PAUSE_ENV]: String(pauseThresholdMs) };
  const execArgv = [...(options.nodeOptions ?? []), ...heapLimit, ...watchArgs, "--import", options.preload ?? STATEMENT_COUNTER_PRELOAD];
  const pinned = pinCommand(options.cpus, process.execPath, [...execArgv, options.script, ...(options.args ?? [])]);
  const joined = joinGroupCommand(group, pinned.command, pinned.args);
  let finalLimit: MemoryLimitReport | undefined;
  const readMemoryLimit = async (): Promise<MemoryLimitReport | undefined> => {
    if (limitMb === undefined) return undefined;
    if (finalLimit !== undefined) return finalLimit;
    return group === undefined ? { limitMb, enforcedBy: "none" } : { limitMb, enforcedBy: group.enforcedBy, ...(await group.read()) };
  };
  let finalCollections: CollectionsReport | undefined;
  let collectionsRead = false;
  const readCollections = async (): Promise<CollectionsReport | undefined> => {
    if (collectionsFile === undefined) return undefined;
    if (collectionsRead) return finalCollections;
    return readCollectionsFile(collectionsFile);
  };
  const child = spawn(joined.command, joined.args, {
    cwd: options.cwd,
    env: { ...process.env, HOSTNAME: "127.0.0.1", ...options.env, PORT: String(options.port), ...watchEnv },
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
  let stopped: Promise<void> | undefined;
  const stop = (): Promise<void> =>
    (stopped ??= (async () => {
      process.off("exit", killOnExit);
      if (child.connected) child.disconnect();
      // The preload exits a server on the disconnect, running the watch's last write; a signal would skip it.
      if (watchDir !== undefined) await waitForExit(child, WATCHED_EXIT_WAIT_MS);
      await Promise.all([stopProcessGroup(child), ...neighbours.map((neighbour) => stopProcessGroup(neighbour))]);
      if (group !== undefined) {
        finalLimit = await readMemoryLimit();
        await group.remove();
      }
      if (watchDir !== undefined) {
        try {
          finalCollections = await readCollections();
        } finally {
          collectionsRead = true;
          await rm(watchDir, { recursive: true, force: true });
        }
      }
    })());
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
    // `fetch` resolves once the response's head arrived: the time to the first byte.
    const firstByteMs = now() - startedAt;
    const body = await response.arrayBuffer();
    const ms = now() - startedAt;
    const statements = (await readProcessStatements(child)) - before;
    const text = init.readBody === true ? { body: new TextDecoder().decode(body) } : {};
    const headers = Object.fromEntries(response.headers);
    return { ms, firstByteMs, status: response.status, bytes: body.byteLength, statements, headers, ...text };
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
    readMemoryLimit,
    readCollections,
    readProcess: () => ({
      pid,
      running: child.exitCode === null && child.signalCode === null,
      ...(child.exitCode === null ? {} : { exitCode: child.exitCode }),
      ...(child.signalCode === null ? {} : { signal: child.signalCode }),
    }),
    request(path, init = {}) {
      const answer = queue.then(() => send(path, init));
      queue = answer.catch(() => undefined);
      return answer;
    },
    stop,
  };
}

/** Waits until `child` exits, at most `ms`. */
async function waitForExit(child: ChildProcess, ms: number): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(done, ms);
    function done(): void {
      clearTimeout(timer);
      child.off("exit", done);
      resolve();
    }
    child.once("exit", done);
  });
}

/** A busy Node loop as a neighbour process: its own group, no output, pinned when `taskset` is available. */
function startNeighbour(cpus: string | undefined): ChildProcess {
  const pinned = pinCommand(cpus, process.execPath, ["-e", "for (;;) {}"]);
  return spawn(pinned.command, pinned.args, { detached: true, stdio: "ignore" });
}
