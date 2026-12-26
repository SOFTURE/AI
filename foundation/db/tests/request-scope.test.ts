import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { findRequestScope } from "@softure-ai/db/request-scope";

const runFile = promisify(execFile);
const RENDER_SCRIPT = fileURLToPath(new URL("./fixtures/request-scope-render.ts", import.meta.url));

describe("findRequestScope", () => {
  it("answers null outside a render", () => {
    expect(findRequestScope()).toBeNull();
  });

  // The react-server condition cannot be switched per Vitest file, so a real React Server Components render runs in
  // a child process.
  it("gives every caller in one render the same store, a new store to the next render, and null outside", async () => {
    const { stdout } = await runFile(process.execPath, ["--conditions=react-server", "--experimental-strip-types", "--no-warnings", RENDER_SCRIPT]);
    const sharing = { inside: { isMap: true, isSame: true, visits: 1 }, nextRenderIsNew: true, outside: null };

    expect(JSON.parse(stdout)).toEqual({
      packageDefault: sharing,
      // An app hands in the cache it imports in its own (bundled) server code: issue #2083.
      appServerCache: sharing,
      // React's client cache, what an external package gets, keeps no store: the case createRequestScope is for.
      clientCache: { inside: { isMap: false, isSame: true, visits: undefined }, nextRenderIsNew: false, outside: null },
    });
  });
});

describe("findRequestScope on React's client build", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("warns once, naming createRequestScope, when it runs in a Next.js server", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.resetModules();
    const scope = await import("@softure-ai/db/request-scope");

    expect([scope.findRequestScope(), scope.findRequestScope()]).toEqual([null, null]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain("createRequestScope");
  });

  it("stays quiet outside Next.js (a script, a test)", async () => {
    vi.stubEnv("NEXT_RUNTIME", "");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.resetModules();
    const scope = await import("@softure-ai/db/request-scope");

    expect(scope.findRequestScope()).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });
});
