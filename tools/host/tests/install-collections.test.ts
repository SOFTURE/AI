import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const script = resolve(import.meta.dirname, "../e2e/install-collections.sh");

let work: string;

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), "install-collections-"));
});

afterEach(() => {
  rmSync(work, { recursive: true, force: true });
});

/**
 * Writes stubs of `ansible-galaxy`, `python3` and `sleep` that log their arguments to calls.log. The Galaxy stub
 * fails its first `galaxyFailures` online installs; an `--offline` install exits with `offlineExit`.
 */
function writeStubs(options: { galaxyFailures: number; offlineExit?: number }): string {
  const bin = join(work, "bin");
  const log = join(work, "calls.log");
  const counter = join(work, "galaxy-count");
  mkdirSync(bin);
  writeFileSync(counter, "0");
  const stubs: Record<string, string> = {
    "ansible-galaxy": [
      `echo "ansible-galaxy $*" >> "${log}"`,
      'case " $* " in',
      `  *" --offline "*) exit ${String(options.offlineExit ?? 0)} ;;`,
      "esac",
      `count=$(($(cat "${counter}") + 1))`,
      `echo "$count" > "${counter}"`,
      `if [ "$count" -le ${String(options.galaxyFailures)} ]; then echo "HTTP Code: 503" >&2; exit 1; fi`,
    ].join("\n"),
    python3: `echo "python3 $*" >> "${log}"`,
    sleep: `echo "sleep $*" >> "${log}"`,
  };
  for (const [name, body] of Object.entries(stubs)) {
    const file = join(bin, name);
    writeFileSync(file, `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(file, 0o755);
  }
  return bin;
}

function runScript(bin: string): { status: number | null; calls: string[]; stderr: string } {
  const folder = join(work, "collections");
  const result = spawnSync("bash", [script, "requirements.yml", folder], {
    encoding: "utf8",
    env: { PATH: `${bin}:${process.env.PATH ?? ""}` },
  });
  const log = join(work, "calls.log");
  const calls = existsSync(log)
    ? readFileSync(log, "utf8").trim().split("\n").map((line) => line.replaceAll(folder, "<folder>"))
    : [];
  return { status: result.status, calls, stderr: result.stderr };
}

const ONLINE = "ansible-galaxy collection install -r requirements.yml -p <folder>";

describe("install-collections.sh", () => {
  it("installs from Galaxy once when Galaxy answers", () => {
    const result = runScript(writeStubs({ galaxyFailures: 0 }));

    expect(result.status).toBe(0);
    expect(result.calls).toEqual([ONLINE]);
  });

  it("retries Galaxy with a doubling wait before giving up on it", () => {
    const result = runScript(writeStubs({ galaxyFailures: 2 }));

    expect(result.status).toBe(0);
    expect(result.calls).toEqual([ONLINE, "sleep 20", ONLINE, "sleep 40", ONLINE]);
  });

  it("takes the dependencies from the ansible package on PyPI and checks the ranges offline when Galaxy stays down", () => {
    const result = runScript(writeStubs({ galaxyFailures: 3 }));

    expect(result.status).toBe(0);
    expect(result.calls).toEqual([
      ONLINE,
      "sleep 20",
      ONLINE,
      "sleep 40",
      ONLINE,
      "python3 -m pip install --quiet --no-deps --target <folder> ansible",
      "ansible-galaxy collection install --offline -r requirements.yml -p <folder>",
    ]);
    expect(result.stderr).toContain("Galaxy unreachable after 3 tries");
  });

  it("fails when the fallback's collections do not meet the declared ranges", () => {
    const result = runScript(writeStubs({ galaxyFailures: 3, offlineExit: 1 }));

    expect(result.status).not.toBe(0);
  });
});
