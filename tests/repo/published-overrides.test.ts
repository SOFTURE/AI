// The root `overrides` fix only this repository's lockfile: an app that installs a published package resolves that
// package's declared ranges itself. So no published package may need an override to be safe: every package in its
// production closure must declare, for each overridden dependency, a range that admits the override's versions.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import semver from "semver";
import { describe, expect, it } from "vitest";
import { findWorkspaces } from "../../scripts/build-workspaces.mjs";
import { REPO_ROOT } from "./repo-files.js";

interface LockEntry {
  version?: string;
  dev?: boolean;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

interface Manifest {
  name?: string;
  private?: boolean;
  dependencies?: Record<string, string>;
  overrides?: Record<string, unknown>;
}

type OverrideMap = ReadonlyMap<string, string>;

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(join(REPO_ROOT, path), "utf8")) as T;
}

/** Every leaf of the `overrides` object, keyed by the package it replaces: `{ a: { b: "^2" } }` gives `b -> ^2`. */
function collectOverrides(overrides: Record<string, unknown>, into = new Map<string, string>()): Map<string, string> {
  for (const [key, value] of Object.entries(overrides)) {
    if (typeof value === "string") {
      if (key !== ".") into.set(key, value);
    } else if (value !== null && typeof value === "object") {
      collectOverrides(value as Record<string, unknown>, into);
    }
  }
  return into;
}

/** Node's resolution over lockfile paths: the nearest `node_modules/<name>` from `from` up to the root. */
function resolveInLock(packages: Record<string, LockEntry>, from: string, name: string): string | null {
  let dir = from;
  for (;;) {
    const candidate = dir === "" ? `node_modules/${name}` : `${dir}/node_modules/${name}`;
    if (packages[candidate] !== undefined) return candidate;
    if (dir === "") return null;
    const index = dir.lastIndexOf("/node_modules/");
    dir = index === -1 ? "" : dir.slice(0, index);
  }
}

/** The declared ranges in a published package's production closure that no override version satisfies. */
function findOverrideDependents(workspace: string, packages: Record<string, LockEntry>, overrides: OverrideMap): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const queue: string[] = [workspace];
  while (queue.length > 0) {
    const path = queue.shift() ?? "";
    if (seen.has(path)) continue;
    seen.add(path);
    const entry = packages[path];
    if (entry === undefined) continue;
    const declared = { ...entry.dependencies, ...entry.optionalDependencies };
    for (const [name, range] of Object.entries(declared)) {
      const override = overrides.get(name);
      if (override !== undefined && semver.validRange(range) !== null && !semver.intersects(range, override)) {
        problems.push(`${path === workspace ? workspace : path} declares ${name}@${range}, override ${override}`);
      }
      // A workspace dependency (`@softure-ai/*`) is published on its own and checked as its own workspace.
      if (name.startsWith("@softure-ai/")) continue;
      const resolved = resolveInLock(packages, path, name);
      if (resolved !== null) queue.push(resolved);
    }
  }
  return problems;
}

const lock = readJson<{ packages: Record<string, LockEntry> }>("package-lock.json");
const overrides = collectOverrides(readJson<Manifest>("package.json").overrides ?? {});
const published = findWorkspaces(REPO_ROOT).map((workspace) => workspace.dir).filter((dir) => readJson<Manifest>(join(dir, "package.json")).private !== true);

describe("published packages and the root overrides", () => {
  it("has overrides and published packages to check", () => {
    expect(overrides.size).toBeGreaterThan(0);
    expect(published.length).toBeGreaterThan(0);
  });

  it.each(published)("%s does not depend on a root override to be safe", (dir) => {
    expect(findOverrideDependents(dir, lock.packages, overrides)).toEqual([]);
  });
});
