// The benchmarked server under a memory limit (issue #2084): a control group of its own with the container's limit,
// cgroup v2 first and v1 after it, which the server joins before it starts. The report reads the group's peak and its
// out-of-memory kills. Where no group can be made (no write access, macOS), the limit is only Node's heap limit and the
// report says that the kernel enforced nothing.
import { mkdir, readFile, rmdir, writeFile } from "node:fs/promises";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";

/** Who enforced the limit: the kernel through a control group, or nobody (only `--max-old-space-size`). */
export type MemoryLimitEnforcer = "cgroup v2" | "cgroup v1" | "none";

/** The benchmarked server's memory limit and how it went. */
export interface MemoryLimitReport {
  readonly limitMb: number;
  readonly enforcedBy: MemoryLimitEnforcer;
  /** The group's peak memory, in MB; `undefined` without a group or where the kernel does not keep it. */
  readonly peakMb?: number;
  /** Processes of the group the kernel killed for memory; `undefined` without a group or where it is not counted. */
  readonly oomKills?: number;
}

/** A control group made for one server. */
export interface MemoryGroup {
  readonly enforcedBy: Exclude<MemoryLimitEnforcer, "none">;
  /** The file a process writes its pid to, to join the group. */
  readonly procsFile: string;
  read(): Promise<Pick<MemoryLimitReport, "peakMb" | "oomKills">>;
  /** Removes the group once its processes are gone; a group that cannot be removed is left (best effort). */
  remove(): Promise<void>;
}

export interface MemoryGroupOptions {
  /** Where `self/cgroup` and `self/mountinfo` are read. Default: `/proc`. */
  readonly procRoot?: string;
  /** The group's name under this process's own group. Default: `softure-bench-<pid>-<n>`. */
  readonly name?: string;
}

let groupCount = 0;

/**
 * Makes a control group with `limitMb` under this process's own group: cgroup v2 (enabling the memory controller for
 * the parent's children when it can), then v1. `undefined` when neither can be made here.
 */
export async function createMemoryGroup(limitMb: number, options: MemoryGroupOptions = {}): Promise<MemoryGroup | undefined> {
  if (!Number.isFinite(limitMb) || limitMb <= 0) throw new Error(`memoryLimitMb must be a positive number, got ${String(limitMb)}.`);
  const procRoot = options.procRoot ?? "/proc";
  const name = options.name ?? `softure-bench-${String(process.pid)}-${String((groupCount += 1))}`;
  const bytes = String(Math.round(limitMb * 1024 * 1024));
  const places = await findMemoryHierarchies(procRoot);
  if (places.v2 !== undefined) {
    const group = await tryGroup(places.v2, name, async (directory) => {
      try {
        await writeFile(join(directory, "memory.max"), bytes);
      } catch {
        // The parent does not hand the memory controller to its children yet: enable it, then try once more.
        await writeFile(join(places.v2 ?? "", "cgroup.subtree_control"), "+memory");
        await writeFile(join(directory, "memory.max"), bytes);
      }
      await writeQuietly(join(directory, "memory.swap.max"), "0");
    });
    if (group !== undefined) return describeGroup("cgroup v2", group, { peak: "memory.peak", events: "memory.events" });
  }
  if (places.v1 !== undefined) {
    const group = await tryGroup(places.v1, name, async (directory) => {
      await writeFile(join(directory, "memory.limit_in_bytes"), bytes);
      await writeQuietly(join(directory, "memory.memsw.limit_in_bytes"), bytes);
    });
    if (group !== undefined) return describeGroup("cgroup v1", group, { peak: "memory.max_usage_in_bytes", events: "memory.oom_control" });
  }
  return undefined;
}

/**
 * The script that joins a group and execs the server (`join-group.sh`, shipped in `src`): `../../src/bench/` resolves
 * to it from `src/bench/` and from `dist/bench/` alike.
 */
export const JOIN_GROUP_SCRIPT = fileURLToPath(new URL("../../src/bench/join-group.sh", import.meta.url));

/**
 * The command that joins `group` before it runs `command`: the shipped script writes its pid to the group and execs
 * the command, so the pid stays the server's. No shell command string is built; every value is a separate argument.
 */
export function joinGroupCommand(group: MemoryGroup | undefined, command: string, args: readonly string[]): { command: string; args: string[] } {
  if (group === undefined) return { command, args: [...args] };
  return { command: "/bin/sh", args: [JOIN_GROUP_SCRIPT, group.procsFile, command, ...args] };
}

/** One report line on the limit: who enforced it, the peak, the kills and the verdict. */
export function formatMemoryLimit(report: MemoryLimitReport): string {
  const limit = `Server memory limit: ${formatMb(report.limitMb)} MB`;
  if (report.enforcedBy === "none") return `${limit} as --max-old-space-size only: no control group could be made, the kernel enforced nothing.`;
  const peak = report.peakMb === undefined ? "peak unknown" : `peak ${formatMb(report.peakMb)} MB`;
  const kills = report.oomKills === undefined ? "out-of-memory kills not counted" : `${String(report.oomKills)} out-of-memory kill(s)`;
  return `${limit} (${report.enforcedBy}): ${peak}, ${kills}: ${isOverLimit(report) ? "it did not stay inside." : "it stayed inside."}`;
}

/** Whether the kernel killed the server for memory. */
export function isOverLimit(report: MemoryLimitReport): boolean {
  return (report.oomKills ?? 0) > 0;
}

interface Hierarchies {
  readonly v2?: string;
  readonly v1?: string;
}

/** This process's own group directory in the v2 hierarchy and in the v1 memory hierarchy, where they are mounted. */
async function findMemoryHierarchies(procRoot: string): Promise<Hierarchies> {
  let groups: string;
  let mounts: string;
  try {
    [groups, mounts] = await Promise.all([readFile(join(procRoot, "self/cgroup"), "utf8"), readFile(join(procRoot, "self/mountinfo"), "utf8")]);
  } catch {
    // No /proc (macOS): no control groups.
    return {};
  }
  let v2Path: string | undefined;
  let v1Path: string | undefined;
  for (const line of groups.split("\n")) {
    const [id, controllers = "", path] = splitOnce(line, ":", 2);
    if (path === undefined) continue;
    if (id === "0" && controllers === "") v2Path = path;
    else if (controllers.split(",").includes("memory")) v1Path = path;
  }
  let v2: string | undefined;
  let v1: string | undefined;
  for (const line of mounts.split("\n")) {
    const separator = line.indexOf(" - ");
    if (separator < 0) continue;
    const fields = line.slice(0, separator).split(" ");
    const [fsType = "", , superOptions = ""] = line.slice(separator + 3).split(" ");
    const root = fields[3];
    const mountPoint = fields[4];
    if (root === undefined || mountPoint === undefined) continue;
    if (fsType === "cgroup2" && v2Path !== undefined) v2 ??= placeIn(mountPoint, root, v2Path);
    if (fsType === "cgroup" && v1Path !== undefined && superOptions.split(",").includes("memory")) v1 ??= placeIn(mountPoint, root, v1Path);
  }
  return { ...(v2 === undefined ? {} : { v2 }), ...(v1 === undefined ? {} : { v1 }) };
}

/** The directory of `path` (a group path) under a mount of the hierarchy whose root is `root`. */
function placeIn(mountPoint: string, root: string, path: string): string | undefined {
  const relative = posix.relative(root, path);
  if (relative.startsWith("..")) return undefined;
  return posix.join(mountPoint, relative);
}

async function tryGroup(parent: string, name: string, configure: (directory: string) => Promise<void>): Promise<string | undefined> {
  const directory = join(parent, name);
  try {
    await mkdir(directory);
  } catch {
    // No write access to the hierarchy.
    return undefined;
  }
  try {
    await configure(directory);
    return directory;
  } catch {
    // The memory controller is not available to this group: leave no empty group behind.
    await rmdir(directory).catch(() => undefined);
    return undefined;
  }
}

function describeGroup(enforcedBy: MemoryGroup["enforcedBy"], directory: string, files: { peak: string; events: string }): MemoryGroup {
  return {
    enforcedBy,
    procsFile: join(directory, "cgroup.procs"),
    async read() {
      const peak = await readNumber(join(directory, files.peak));
      const events = await readOptional(join(directory, files.events));
      const kills = events === undefined ? undefined : /^oom_kill (\d+)$/m.exec(events)?.[1];
      return {
        ...(peak === undefined ? {} : { peakMb: Math.round((peak / 1024 / 1024) * 10) / 10 }),
        ...(kills === undefined ? {} : { oomKills: Number(kills) }),
      };
    },
    async remove() {
      for (let attempt = 0; attempt < 20; attempt += 1) {
        try {
          await rmdir(directory);
          return;
        } catch {
          // The kernel keeps the group busy until its last process is reaped: wait a little and try again.
          await new Promise((done) => setTimeout(done, 50));
        }
      }
    },
  };
}

async function readNumber(path: string): Promise<number | undefined> {
  const text = await readOptional(path);
  const value = text === undefined ? Number.NaN : Number(text.trim());
  return Number.isFinite(value) ? value : undefined;
}

async function readOptional(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch {
    // The kernel does not keep this counter (memory.peak before Linux 5.19).
    return undefined;
  }
}

async function writeQuietly(path: string, value: string): Promise<void> {
  try {
    await writeFile(path, value);
  } catch {
    // Swap accounting is off on this kernel: the limit holds for memory only.
  }
}

function splitOnce(line: string, separator: string, count: number): string[] {
  const parts: string[] = [];
  let rest = line;
  for (let index = 0; index < count; index += 1) {
    const at = rest.indexOf(separator);
    if (at < 0) return [...parts, rest];
    parts.push(rest.slice(0, at));
    rest = rest.slice(at + separator.length);
  }
  return [...parts, rest];
}

function formatMb(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
