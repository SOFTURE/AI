import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";

/** How long the server may take to answer its health path, in ms. */
export const ISOLATED_SERVER_START_TIMEOUT_MS = 120_000;

/** How long `stop()` waits after SIGTERM before it kills the process group. */
const STOP_GRACE_MS = 5_000;
const HEALTH_POLL_MS = 250;
const OUTPUT_TAIL_LINES = 40;

/** The Playwright worker a server is started for. */
export interface IsolatedServerWorker {
  /** The worker's slot, `0` to `workers - 1`; a worker that replaces a failed one takes its slot. */
  parallelIndex: number;
  /** Its port: `portBase + parallelIndex`. */
  port: number;
  /** `http://127.0.0.1:<port>`. */
  baseURL: string;
}

export interface IsolatedServerOptions {
  /** The first worker's port; worker N listens on `portBase + N`. */
  portBase: number;
  /** The command that starts the app, as argv without a shell, e.g. `["npx", "next", "start"]`. It gets `PORT`. */
  start: readonly string[];
  /**
   * Builds the worker's own state before its server starts, e.g. a database named after `parallelIndex`, and returns
   * the environment the server needs for it (`DATABASE_URL`). Runs on every worker start.
   */
  prepare?: (worker: IsolatedServerWorker) => Promise<Record<string, string> | void> | Record<string, string> | void;
  /** The server's working directory. Default: the current one. */
  cwd?: string;
  /** More environment for the server, on top of the runner's own. `prepare`'s answer wins over it. */
  env?: Record<string, string>;
  /** The path that answers once the server is up (any status below 500, redirects not followed). Default: `/`. */
  healthPath?: string;
  /** How long the server may take to answer `healthPath`, in ms. Default: 120 000. */
  timeout?: number;
}

export interface IsolatedServer extends IsolatedServerWorker {
  /** The environment the server runs with beyond the runner's own: `PORT`, `env` and `prepare`'s answer. */
  env: Record<string, string>;
  /** Stops the server's whole process group: SIGTERM, then SIGKILL after 5 s. */
  stop(): Promise<void>;
}

/**
 * Starts an app server of its own for one Playwright worker: checks that its port is free, runs `prepare`, spawns
 * `start` as the leader of a new process group and waits until `healthPath` answers. A server that exits before it
 * answers fails at once with the tail of its output. POSIX only: the group is stopped with a negative pid.
 */
export async function startIsolatedServer(options: IsolatedServerOptions, parallelIndex: number): Promise<IsolatedServer> {
  if (options.start.length === 0) throw new RangeError("isolatedServer.start needs a command, e.g. [\"npx\", \"next\", \"start\"]");
  const port = options.portBase + parallelIndex;
  const worker: IsolatedServerWorker = { parallelIndex, port, baseURL: `http://127.0.0.1:${String(port)}` };
  await assertPortFree(port);
  const prepared = (await options.prepare?.(worker)) ?? {};
  const env = { ...options.env, ...prepared, PORT: String(port) };
  const [command, ...args] = options.start as [string, ...string[]];
  const child = spawn(command, args, {
    cwd: options.cwd,
    env: { ...process.env, ...env },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const output = collectOutput(child);
  const stop = (): Promise<void> => stopProcessGroup(child);
  try {
    await waitUntilHealthy(child, output, {
      url: new URL(options.healthPath ?? "/", worker.baseURL).href,
      timeout: options.timeout ?? ISOLATED_SERVER_START_TIMEOUT_MS,
      label: `${options.start.join(" ")} on port ${String(port)}`,
    });
  } catch (error) {
    await stop();
    throw error;
  }
  return { ...worker, env, stop };
}

async function assertPortFree(port: number): Promise<void> {
  const probe = createServer();
  try {
    await new Promise<void>((resolve, reject) => {
      probe.once("error", reject);
      probe.listen(port, "127.0.0.1", resolve);
    });
  } catch (error) {
    throw new Error(`Port ${String(port)} is taken: a server from an earlier run may still be listening there`, { cause: error });
  }
  await new Promise<void>((resolve) => probe.close(() => resolve()));
}

interface Output {
  tail(): string;
}

function collectOutput(child: ChildProcess): Output {
  const lines: string[] = [];
  const record = (chunk: Buffer): void => {
    lines.push(...chunk.toString("utf8").split("\n").filter((line) => line.trim() !== ""));
    lines.splice(0, Math.max(0, lines.length - OUTPUT_TAIL_LINES));
  };
  child.stdout?.on("data", record);
  child.stderr?.on("data", record);
  return { tail: () => lines.join("\n") };
}

interface HealthCheck {
  url: string;
  timeout: number;
  label: string;
}

async function waitUntilHealthy(child: ChildProcess, output: Output, check: HealthCheck): Promise<void> {
  const deadline = Date.now() + check.timeout;
  let exit: string | null = null;
  const onExit = (code: number | null, signal: NodeJS.Signals | null): void => {
    exit = signal ? `signal ${signal}` : `code ${String(code)}`;
  };
  const onError = (error: Error): void => {
    exit = error.message;
  };
  child.once("exit", onExit);
  child.once("error", onError);
  try {
    while (Date.now() < deadline) {
      if (exit !== null) throw new Error(`${check.label} exited (${String(exit)}) before ${check.url} answered:\n${output.tail()}`);
      if (await isAnswering(check.url)) return;
      await new Promise((resolve) => setTimeout(resolve, HEALTH_POLL_MS));
    }
    throw new Error(`${check.label} did not answer ${check.url} within ${String(check.timeout)} ms:\n${output.tail()}`);
  } finally {
    child.off("exit", onExit);
    child.off("error", onError);
  }
}

async function isAnswering(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(5_000) });
    await response.body?.cancel();
    return response.status < 500;
  } catch {
    // Not listening yet.
    return false;
  }
}

async function stopProcessGroup(child: ChildProcess): Promise<void> {
  if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
  signalGroup(child.pid, "SIGTERM");
  const timer = setTimeout(() => signalGroup(child.pid ?? 0, "SIGKILL"), STOP_GRACE_MS);
  await exited;
  clearTimeout(timer);
  // The leader is gone; children that ignored SIGTERM would keep the port.
  signalGroup(child.pid, "SIGKILL");
}

function signalGroup(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-pid, signal);
  } catch {
    // The group has no process left.
  }
}
