// Child server helpers shared by the isolated Playwright server and the benchmarked server: a free-port check, the
// tail of the child's output, a health wait that fails as soon as the child exits, and a process-group stop.
import type { ChildProcess } from "node:child_process";
import { createServer } from "node:net";

/** How long `stopProcessGroup` waits after SIGTERM before it kills the process group. */
const STOP_GRACE_MS = 5_000;
const HEALTH_POLL_MS = 250;
const OUTPUT_TAIL_LINES = 40;

export async function assertPortFree(port: number): Promise<void> {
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

export interface Output {
  tail(): string;
}

export function collectOutput(child: ChildProcess): Output {
  const lines: string[] = [];
  const record = (chunk: Buffer): void => {
    lines.push(...chunk.toString("utf8").split("\n").filter((line) => line.trim() !== ""));
    lines.splice(0, Math.max(0, lines.length - OUTPUT_TAIL_LINES));
  };
  child.stdout?.on("data", record);
  child.stderr?.on("data", record);
  return { tail: () => lines.join("\n") };
}

export interface HealthCheck {
  url: string;
  timeout: number;
  label: string;
}

export async function waitUntilHealthy(child: ChildProcess, output: Output, check: HealthCheck): Promise<void> {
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

export async function stopProcessGroup(child: ChildProcess): Promise<void> {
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

/** Kills a process group at once, synchronously: for a parent that is exiting and cannot wait. */
export function killProcessGroup(pid: number | undefined): void {
  if (pid !== undefined) signalGroup(pid, "SIGKILL");
}
