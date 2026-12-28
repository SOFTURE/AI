import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMemoryGroup, formatMemoryLimit, formatReport, isOverLimit, JOIN_GROUP_SCRIPT, joinGroupCommand } from "@softure-ai/testing/bench";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "bench-memory-limit-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

/** A fake /proc whose process lives in `groupLine` and sees `mounts`, with the hierarchies as folders under `root`. */
async function fakeProc(groupLine: string, mounts: readonly string[]): Promise<string> {
  const proc = join(root, "proc");
  await mkdir(join(proc, "self"), { recursive: true });
  await writeFile(join(proc, "self/cgroup"), `${groupLine}\n`);
  await writeFile(join(proc, "self/mountinfo"), `${mounts.join("\n")}\n`);
  return proc;
}

describe("createMemoryGroup", () => {
  it("makes a cgroup v2 group with the limit under this process's own group, and reads its peak and kills", async () => {
    const v2 = join(root, "unified");
    await mkdir(join(v2, "app/session"), { recursive: true });
    const proc = await fakeProc("0::/app/session", [`30 20 0:26 / ${v2} rw - cgroup2 cgroup2 rw`]);
    const group = await createMemoryGroup(512, { procRoot: proc, name: "bench" });
    const directory = join(v2, "app/session/bench");
    expect(group?.enforcedBy).toBe("cgroup v2");
    expect(group?.procsFile).toBe(join(directory, "cgroup.procs"));
    expect(await readFile(join(directory, "memory.max"), "utf8")).toBe(String(512 * 1024 * 1024));
    expect(await readFile(join(directory, "memory.swap.max"), "utf8")).toBe("0");
    await writeFile(join(directory, "memory.peak"), `${String(300 * 1024 * 1024)}\n`);
    await writeFile(join(directory, "memory.events"), "low 0\nhigh 0\nmax 4\noom 1\noom_kill 1\n");
    expect(await group?.read()).toEqual({ peakMb: 300, oomKills: 1 });
  });

  it("falls back to the cgroup v1 memory hierarchy below the mount's own root", async () => {
    const v1 = join(root, "memory");
    await mkdir(join(v1, "session"), { recursive: true });
    const proc = await fakeProc("4:memory:/host/session", [`45 41 0:33 /host ${v1} rw,relatime - cgroup cgroup rw,memory`]);
    const group = await createMemoryGroup(256.5, { procRoot: proc, name: "bench" });
    const directory = join(v1, "session/bench");
    expect(group?.enforcedBy).toBe("cgroup v1");
    expect(await readFile(join(directory, "memory.limit_in_bytes"), "utf8")).toBe(String(Math.round(256.5 * 1024 * 1024)));
    await writeFile(join(directory, "memory.max_usage_in_bytes"), String(100 * 1024 * 1024));
    await writeFile(join(directory, "memory.oom_control"), "oom_kill_disable 0\nunder_oom 0\noom_kill 0\n");
    expect(await group?.read()).toEqual({ peakMb: 100, oomKills: 0 });
  });

  it("answers undefined where no group can be made", async () => {
    const proc = await fakeProc("0::/app", [`30 20 0:26 / ${join(root, "absent")} rw - cgroup2 cgroup2 rw`]);
    expect(await createMemoryGroup(512, { procRoot: proc })).toBeUndefined();
    expect(await createMemoryGroup(512, { procRoot: join(root, "no-proc") })).toBeUndefined();
    await expect(createMemoryGroup(0)).rejects.toThrow("memoryLimitMb must be a positive number, got 0.");
  });

  it("joins the group before the command runs, keeping the pid", async () => {
    const v2 = join(root, "unified");
    await mkdir(v2, { recursive: true });
    const proc = await fakeProc("0::/", [`30 20 0:26 / ${v2} rw - cgroup2 cgroup2 rw`]);
    const group = await createMemoryGroup(64, { procRoot: proc, name: "bench" });
    const printPid = ["-e", "process.stdout.write(String(process.pid))"];
    const joined = joinGroupCommand(group, "node", printPid);
    const [script = "", procsFile, ...command] = joined.args;
    expect([joined.command, script, procsFile, ...command]).toEqual(["/bin/sh", JOIN_GROUP_SCRIPT, join(v2, "bench/cgroup.procs"), "node", ...printPid]);
    expect(joined.args).not.toContain("-c");
    expect(JOIN_GROUP_SCRIPT.endsWith(join("src", "bench", "join-group.sh"))).toBe(true);
    expect((await stat(JOIN_GROUP_SCRIPT)).isFile()).toBe(true);
    // Run with the procs file relative to the fake root, so the command line holds no path from the environment.
    const result = spawnSync("/bin/sh", [script, "unified/bench/cgroup.procs", "node", ...printPid], { cwd: root, encoding: "utf8" });
    expect(result.status).toBe(0);
    expect((await readFile(join(v2, "bench/cgroup.procs"), "utf8")).trim()).toBe(result.stdout);
    expect(joinGroupCommand(undefined, "node", ["a"])).toEqual({ command: "node", args: ["a"] });
  });

  it("never reads the procs file or the arguments as shell code", async () => {
    const marker = join(root, "ran");
    const hostile = `$(touch ${marker}); \`touch ${marker}\`; touch ${marker}`;
    const result = spawnSync("/bin/sh", [JOIN_GROUP_SCRIPT, "procs $(touch ran)", "node", "-e", "process.stdout.write(process.argv[1] ?? '')", hostile], {
      cwd: root,
      encoding: "utf8",
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(hostile);
    expect((await readFile(join(root, "procs $(touch ran)"), "utf8")).trim()).toMatch(/^\d+$/);
    await expect(stat(marker)).rejects.toThrow();
  });
});

describe("the memory limit in the report", () => {
  it("says whether the server stayed inside, or that nothing enforced the limit", () => {
    expect(formatMemoryLimit({ limitMb: 512, enforcedBy: "cgroup v2", peakMb: 301.25, oomKills: 0 })).toBe(
      "Server memory limit: 512 MB (cgroup v2): peak 301.3 MB, 0 out-of-memory kill(s): it stayed inside.",
    );
    expect(formatMemoryLimit({ limitMb: 512, enforcedBy: "cgroup v1", oomKills: 2 })).toBe(
      "Server memory limit: 512 MB (cgroup v1): peak unknown, 2 out-of-memory kill(s): it did not stay inside.",
    );
    expect(formatMemoryLimit({ limitMb: 512, enforcedBy: "none" })).toBe(
      "Server memory limit: 512 MB as --max-old-space-size only: no control group could be made, the kernel enforced nothing.",
    );
    expect(isOverLimit({ limitMb: 512, enforcedBy: "cgroup v2", oomKills: 1 })).toBe(true);
    const text = formatReport({ cpuReferenceMs: 1, memoryLimit: { limitMb: 512, enforcedBy: "cgroup v2", peakMb: 600, oomKills: 1 }, measurements: [], violations: [] });
    expect(text.split("\n")[1]).toBe("Server memory limit: 512 MB (cgroup v2): peak 600 MB, 1 out-of-memory kill(s): it did not stay inside.");
    expect(text.split("\n").at(-1)).toBe("The server was killed for memory.");
  });
});
