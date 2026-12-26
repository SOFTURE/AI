// Linux process facts for the benchmarked server: whether `taskset` can pin processors, a processor list's size, and
// the peak resident memory of a process tree. Elsewhere pinning is unavailable and the peak reads `undefined`.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";

let tasksetAvailable: boolean | undefined;

/** Whether `taskset` (util-linux) runs here; checked once. */
export function hasTaskset(): boolean {
  tasksetAvailable ??= spawnSync("taskset", ["-V"], { stdio: "ignore" }).status === 0;
  return tasksetAvailable;
}

/**
 * The processors of a `taskset -c` list such as `"0-1,3"`, in order and without repeats. A malformed list is an
 * error naming it, so a typo does not silently pin to nothing.
 */
export function parseCpuList(list: string): number[] {
  const cpus = new Set<number>();
  for (const part of list.split(",")) {
    const match = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(part);
    if (match === null) throw new Error(`Processor list "${list}" is not like "0-1,3".`);
    const first = Number(match[1]);
    const last = match[2] === undefined ? first : Number(match[2]);
    if (last < first) throw new Error(`Processor list "${list}" has a range that runs backwards.`);
    for (let cpu = first; cpu <= last; cpu += 1) cpus.add(cpu);
  }
  return [...cpus];
}

/** The command that runs `command` pinned to `cpus` when `taskset` is available, else the command as it is. */
export function pinCommand(cpus: string | undefined, command: string, args: readonly string[]): { command: string; args: string[]; pinned: boolean } {
  if (cpus === undefined || !hasTaskset()) return { command, args: [...args], pinned: false };
  return { command: "taskset", args: ["-c", cpus, command, ...args], pinned: true };
}

/**
 * The peak resident memory (`VmHWM`) of `pid` and every descendant, summed, in MB; `undefined` without `/proc` or when
 * the process is gone. Descendants are found by parent pid, since a server may rename its process.
 */
export function readPeakMemoryMb(pid: number, procRoot = "/proc"): number | undefined {
  const own = readPeakKb(pid, procRoot);
  if (own === undefined) return undefined;
  let total = own;
  for (const child of findDescendants(pid, procRoot)) total += readPeakKb(child, procRoot) ?? 0;
  return Math.round((total / 1024) * 10) / 10;
}

function readPeakKb(pid: number, procRoot: string): number | undefined {
  let status: string;
  try {
    status = readFileSync(`${procRoot}/${String(pid)}/status`, "utf8");
  } catch {
    // No /proc (macOS) or the process exited.
    return undefined;
  }
  const match = /^VmHWM:\s+(\d+)\s+kB$/m.exec(status);
  return match === null ? undefined : Number(match[1]);
}

function findDescendants(root: number, procRoot: string): number[] {
  const parents = new Map<number, number[]>();
  let entries: string[];
  try {
    entries = readdirSync(procRoot);
  } catch {
    return [];
  }
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue;
    const parent = readParentPid(Number(entry), procRoot);
    if (parent === undefined) continue;
    parents.set(parent, [...(parents.get(parent) ?? []), Number(entry)]);
  }
  const found: number[] = [];
  const queue = [root];
  while (queue.length > 0) {
    const children = parents.get(queue.shift() ?? -1) ?? [];
    found.push(...children);
    queue.push(...children);
  }
  return found;
}

function readParentPid(pid: number, procRoot: string): number | undefined {
  try {
    // `pid (comm) state ppid ...`; the name may hold spaces and parentheses, so read after the last ")".
    const stat = readFileSync(`${procRoot}/${String(pid)}/stat`, "utf8");
    const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
    const parent = Number(fields[1]);
    return Number.isSafeInteger(parent) ? parent : undefined;
  } catch {
    // The process exited while the tree was read.
    return undefined;
  }
}
