// `softure-check-install`: whether `npm ci` installed every optional package the lockfile resolves for this platform.
//
// npm treats a failed fetch or extract of an optional dependency as non-fatal and logs it only at the `verbose` level,
// so `npm ci` can exit 0 with a native platform package (esbuild's `@esbuild/linux-x64`, rollup's, swc's...) left out;
// the tool that needs it fails later. Run this right after the install: for every installed package (and the root) it
// resolves each optional dependency the way npm places it, keeps the ones whose `os`, `cpu` and `libc` match this
// machine, and requires them on disk at the locked version. A package whose dependents are all absent (`--omit=dev`,
// `--omit=optional`) is not required.
// Exit code 0: nothing missing. 1: one line per missing package. 2: a usage error or no readable lockfile.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface LockedPackage {
  version?: string;
  optional?: boolean;
  os?: string[];
  cpu?: string[];
  libc?: string[];
  link?: boolean;
  optionalDependencies?: Record<string, string>;
}

export interface Platform {
  os: string;
  cpu: string;
  /** `glibc` or `musl` on Linux, `null` elsewhere. */
  libc: string | null;
}

export interface MissingPackage {
  path: string;
  version: string;
  found: string | null;
}

export type LockfileResult = { packages: Record<string, LockedPackage> } | { error: string };

const NODE_MODULES = "node_modules/";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The `packages` map of `package-lock.json` in `cwd` (lockfileVersion 2 or 3), or why it cannot be read. */
export function readLockfile(cwd: string): LockfileResult {
  const path = join(cwd, "package-lock.json");
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return { error: `cannot read ${path}` };
  }
  if (!isRecord(parsed) || !isRecord(parsed.packages)) {
    return { error: `${path} has no "packages" map (lockfileVersion 2 or 3 is needed)` };
  }
  return { packages: parsed.packages as Record<string, LockedPackage> };
}

/** This machine's platform as npm compares it. */
export function getCurrentPlatform(): Platform {
  let libc: string | null = null;
  if (process.platform === "linux") {
    const report = process.report.getReport() as { header?: { glibcVersionRuntime?: string } };
    libc = report.header?.glibcVersionRuntime === undefined ? "musl" : "glibc";
  }
  return { os: process.platform, cpu: process.arch, libc };
}

/** npm's rule for an `os` / `cpu` / `libc` list: `!x` excludes `x`; positive entries, when any, must include it. */
export function isAllowedBy(list: readonly string[] | undefined, value: string | null): boolean {
  if (list === undefined || list.length === 0) return true;
  if (value === null) return true;
  if (list.includes(`!${value}`)) return false;
  const positives = list.filter((entry) => !entry.startsWith("!"));
  return positives.length === 0 || positives.includes(value);
}

export function isForPlatform(locked: LockedPackage, platform: Platform): boolean {
  return (
    isAllowedBy(locked.os, platform.os) &&
    isAllowedBy(locked.cpu, platform.cpu) &&
    (platform.os !== "linux" || isAllowedBy(locked.libc, platform.libc))
  );
}

/** The lockfile path npm places `name` at for a dependent at `from`: the nearest `node_modules/<name>` walking up. */
export function resolveLockedPath(
  packages: Record<string, LockedPackage>,
  from: string,
  name: string,
): string | null {
  let base = from;
  for (;;) {
    const candidate = base === "" ? `${NODE_MODULES}${name}` : `${base}/${NODE_MODULES}${name}`;
    if (packages[candidate] !== undefined) return candidate;
    if (base === "") return null;
    const cut = base.lastIndexOf(`/${NODE_MODULES}`);
    base = cut === -1 ? "" : base.slice(0, cut);
  }
}

/** The version in `<cwd>/<path>/package.json`, or `null` when it is not installed. */
export function readInstalledVersion(cwd: string, path: string): string | null {
  const manifest = join(cwd, path, "package.json");
  if (!existsSync(manifest)) return null;
  try {
    const parsed: unknown = JSON.parse(readFileSync(manifest, "utf8"));
    return isRecord(parsed) && typeof parsed.version === "string" ? parsed.version : null;
  } catch {
    return null;
  }
}

// A link entry carries no dependencies of its own (its target's entry does), so only real folders are read.
function isInstalled(cwd: string, path: string): boolean {
  return path === "" || readInstalledVersion(cwd, path) !== null;
}

export interface FindMissingOptions {
  cwd: string;
  packages: Record<string, LockedPackage>;
  platform: Platform;
}

/** Every optional package this platform needs, whose dependent is installed, that is absent or at another version. */
export function findMissingOptionalPackages(options: FindMissingOptions): MissingPackage[] {
  const { cwd, packages, platform } = options;
  const missing = new Map<string, MissingPackage>();
  for (const [from, dependent] of Object.entries(packages)) {
    const names = Object.keys(dependent.optionalDependencies ?? {});
    if (names.length === 0 || !isInstalled(cwd, from)) continue;
    for (const name of names) {
      const path = resolveLockedPath(packages, from, name);
      const locked = path === null ? undefined : packages[path];
      if (path === null || locked === undefined || missing.has(path)) continue;
      if (locked.link === true || locked.version === undefined || !isForPlatform(locked, platform)) continue;
      const found = readInstalledVersion(cwd, path);
      if (found !== locked.version) missing.set(path, { path, version: locked.version, found });
    }
  }
  return [...missing.values()].sort((a, b) => a.path.localeCompare(b.path));
}

export interface CheckInstallOptions {
  cwd: string;
  platform?: Platform;
  log?: (line: string) => void;
}

const USAGE = "usage: softure-check-install";

/** The bin: exit code 0 when every optional package is installed, 1 when some are missing, 2 for a usage error. */
export function runCheckInstall(argv: readonly string[], options: CheckInstallOptions): number {
  const { cwd, platform = getCurrentPlatform(), log = console.error } = options;
  if (argv.length > 0) {
    log(`softure-check-install: unknown argument ${argv[0] ?? ""}`);
    log(USAGE);
    return 2;
  }
  const lockfile = readLockfile(cwd);
  if ("error" in lockfile) {
    log(`softure-check-install: ${lockfile.error}`);
    return 2;
  }
  const missing = findMissingOptionalPackages({ cwd, packages: lockfile.packages, platform });
  if (missing.length === 0) return 0;
  const where = `${platform.os}-${platform.cpu}${platform.libc === null ? "" : `-${platform.libc}`}`;
  log(`softure-check-install: ${missing.length} optional package(s) for ${where} missing after the install:`);
  for (const item of missing) {
    log(`  ${item.path}@${item.version} (${item.found === null ? "not installed" : `found ${item.found}`})`);
  }
  log("npm skips an optional package whose download failed without failing; run the install again.");
  return 1;
}
