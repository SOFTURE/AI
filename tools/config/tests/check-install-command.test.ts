import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  findMissingOptionalPackages,
  getCurrentPlatform,
  isAllowedBy,
  resolveLockedPath,
  runCheckInstall,
  type LockedPackage,
  type Platform,
} from "../src/cli/check-install-command.js";

const LINUX_GLIBC: Platform = { os: "linux", cpu: "x64", libc: "glibc" };
const DARWIN_ARM: Platform = { os: "darwin", cpu: "arm64", libc: null };

// esbuild as an app's lockfile locks it: the binary packages of every platform, each optional.
const ESBUILD_LOCK: Record<string, LockedPackage> = {
  "": { optionalDependencies: {} },
  "node_modules/esbuild": {
    version: "0.25.12",
    optionalDependencies: {
      "@esbuild/linux-x64": "0.25.12",
      "@esbuild/linux-arm64": "0.25.12",
      "@esbuild/darwin-arm64": "0.25.12",
    },
  },
  "node_modules/@esbuild/linux-x64": { version: "0.25.12", optional: true, os: ["linux"], cpu: ["x64"] },
  "node_modules/@esbuild/linux-arm64": { version: "0.25.12", optional: true, os: ["linux"], cpu: ["arm64"] },
  "node_modules/@esbuild/darwin-arm64": { version: "0.25.12", optional: true, os: ["darwin"], cpu: ["arm64"] },
};

let app: string;

function install(path: string, version: string): void {
  mkdirSync(join(app, path), { recursive: true });
  writeFileSync(join(app, path, "package.json"), JSON.stringify({ name: path, version }));
}

function writeLockfile(packages: Record<string, LockedPackage>): void {
  writeFileSync(join(app, "package-lock.json"), JSON.stringify({ lockfileVersion: 3, packages }));
}

function run(platform: Platform, argv: string[] = []): { code: number; lines: string[] } {
  const lines: string[] = [];
  const code = runCheckInstall(argv, { cwd: app, platform, log: (line) => lines.push(line) });
  return { code, lines };
}

beforeEach(() => {
  app = mkdtempSync(join(tmpdir(), "softure-check-install-"));
});

afterEach(() => rmSync(app, { recursive: true, force: true }));

describe("softure-check-install", () => {
  it("names the platform package npm ci left out and exits 1", () => {
    writeLockfile(ESBUILD_LOCK);
    install("node_modules/esbuild", "0.25.12");

    const { code, lines } = run(LINUX_GLIBC);

    expect(code).toBe(1);
    expect(lines).toEqual([
      "softure-check-install: 1 optional package(s) for linux-x64-glibc missing after the install:",
      "  node_modules/@esbuild/linux-x64@0.25.12 (not installed)",
      "npm skips an optional package whose download failed without failing; run the install again.",
    ]);
  });

  it("passes when the platform package is installed and ignores the other platforms", () => {
    writeLockfile(ESBUILD_LOCK);
    install("node_modules/esbuild", "0.25.12");
    install("node_modules/@esbuild/linux-x64", "0.25.12");

    expect(run(LINUX_GLIBC)).toEqual({ code: 0, lines: [] });
  });

  it("checks the package of the machine it runs on", () => {
    writeLockfile(ESBUILD_LOCK);
    install("node_modules/esbuild", "0.25.12");
    install("node_modules/@esbuild/linux-x64", "0.25.12");

    expect(findMissingOptionalPackages({ cwd: app, packages: ESBUILD_LOCK, platform: DARWIN_ARM })).toEqual([
      { path: "node_modules/@esbuild/darwin-arm64", version: "0.25.12", found: null },
    ]);
  });

  it("reports an installed package at another version than the lockfile's", () => {
    writeLockfile(ESBUILD_LOCK);
    install("node_modules/esbuild", "0.25.12");
    install("node_modules/@esbuild/linux-x64", "0.25.11");

    expect(findMissingOptionalPackages({ cwd: app, packages: ESBUILD_LOCK, platform: LINUX_GLIBC })).toEqual([
      { path: "node_modules/@esbuild/linux-x64", version: "0.25.12", found: "0.25.11" },
    ]);
  });

  it("requires nothing of a dependent that is not installed (--omit=dev)", () => {
    writeLockfile(ESBUILD_LOCK);

    expect(run(LINUX_GLIBC)).toEqual({ code: 0, lines: [] });
  });

  it("resolves a nested copy before the hoisted one, as npm places it", () => {
    const packages: Record<string, LockedPackage> = {
      "": {},
      "node_modules/tool": { version: "1.0.0" },
      "node_modules/tool/node_modules/esbuild": {
        version: "0.18.20",
        optionalDependencies: { "@esbuild/linux-x64": "0.18.20" },
      },
      "node_modules/tool/node_modules/@esbuild/linux-x64": {
        version: "0.18.20",
        optional: true,
        os: ["linux"],
        cpu: ["x64"],
      },
      "node_modules/@esbuild/linux-x64": { version: "0.25.12", optional: true, os: ["linux"], cpu: ["x64"] },
    };
    install("node_modules/tool", "1.0.0");
    install("node_modules/tool/node_modules/esbuild", "0.18.20");
    install("node_modules/@esbuild/linux-x64", "0.25.12");

    expect(findMissingOptionalPackages({ cwd: app, packages, platform: LINUX_GLIBC })).toEqual([
      { path: "node_modules/tool/node_modules/@esbuild/linux-x64", version: "0.18.20", found: null },
    ]);
  });

  it("falls back to the hoisted copy when no nested one is locked", () => {
    expect(resolveLockedPath(ESBUILD_LOCK, "node_modules/a/node_modules/b", "@esbuild/linux-x64")).toBe(
      "node_modules/@esbuild/linux-x64",
    );
    expect(resolveLockedPath(ESBUILD_LOCK, "node_modules/esbuild", "nothing")).toBeNull();
  });

  it("skips a Linux package built for the other libc", () => {
    const packages: Record<string, LockedPackage> = {
      "": { optionalDependencies: { "@rollup/rollup-linux-x64-musl": "4.0.0", "@rollup/rollup-linux-x64-gnu": "4.0.0" } },
      "node_modules/@rollup/rollup-linux-x64-musl": {
        version: "4.0.0",
        optional: true,
        os: ["linux"],
        cpu: ["x64"],
        libc: ["musl"],
      },
      "node_modules/@rollup/rollup-linux-x64-gnu": {
        version: "4.0.0",
        optional: true,
        os: ["linux"],
        cpu: ["x64"],
        libc: ["glibc"],
      },
    };

    expect(findMissingOptionalPackages({ cwd: app, packages, platform: LINUX_GLIBC }).map((item) => item.path)).toEqual(
      ["node_modules/@rollup/rollup-linux-x64-gnu"],
    );
  });

  it("follows npm's negation and positive lists", () => {
    expect(isAllowedBy(["!win32"], "linux")).toBe(true);
    expect(isAllowedBy(["!win32"], "win32")).toBe(false);
    expect(isAllowedBy(["linux", "darwin"], "win32")).toBe(false);
    expect(isAllowedBy([], "linux")).toBe(true);
    expect(isAllowedBy(undefined, "linux")).toBe(true);
    expect(isAllowedBy(["glibc"], null)).toBe(true);
  });

  it("takes the running machine's os, cpu and libc", () => {
    const platform = getCurrentPlatform();

    expect(platform.os).toBe(process.platform);
    expect(platform.cpu).toBe(process.arch);
    expect(platform.libc === null).toBe(process.platform !== "linux");
  });

  it("walks a linked workspace's optional dependencies and never requires a link itself", () => {
    const packages: Record<string, LockedPackage> = {
      "": {},
      "node_modules/@app/tools": { link: true, version: "1.0.0" },
      "packages/tools": { version: "1.0.0", optionalDependencies: { "@esbuild/linux-x64": "0.25.12", "@app/ui": "*" } },
      "node_modules/@app/ui": { link: true },
      "node_modules/@esbuild/linux-x64": { version: "0.25.12", optional: true, os: ["linux"], cpu: ["x64"] },
    };
    mkdirSync(join(app, "node_modules/@app/tools"), { recursive: true });
    install("packages/tools", "1.0.0");

    expect(findMissingOptionalPackages({ cwd: app, packages, platform: LINUX_GLIBC })).toEqual([
      { path: "node_modules/@esbuild/linux-x64", version: "0.25.12", found: null },
    ]);
  });

  it("refuses an argument and a missing or old lockfile with exit code 2", () => {
    expect(run(LINUX_GLIBC, ["--fix"]).code).toBe(2);
    expect(run(LINUX_GLIBC).lines[0]).toMatch(/^softure-check-install: cannot read .*package-lock\.json$/);
    writeFileSync(join(app, "package-lock.json"), JSON.stringify({ lockfileVersion: 1, dependencies: {} }));
    expect(run(LINUX_GLIBC)).toEqual({
      code: 2,
      lines: [`softure-check-install: ${join(app, "package-lock.json")} has no "packages" map (lockfileVersion 2 or 3 is needed)`],
    });
  });
});
