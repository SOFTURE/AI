import { readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { config, z } from "zod";

type ZodGlobalConfig = { jitless?: boolean };

function readZodConfig(): ZodGlobalConfig {
  return (globalThis as { __zod_globalConfig?: ZodGlobalConfig }).__zod_globalConfig ?? {};
}

describe("@softure-ai/security/csp-client", () => {
  beforeEach(() => {
    vi.resetModules();
    delete readZodConfig().jitless;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete readZodConfig().jitless;
  });

  it("turns zod's JIT off when it loads in a browser", async () => {
    vi.stubGlobal("window", {});
    await import("./csp-client.js");
    expect(readZodConfig().jitless).toBe(true);
  });

  it("leaves zod's JIT on when it loads on the server", async () => {
    await import("./csp-client.js");
    expect(readZodConfig().jitless).toBeUndefined();
  });

  // Importing zod here sent its core to every page of an app, also to those that parse nothing.
  it("imports nothing: the flag is written where zod reads it", () => {
    const source = readFileSync(new URL("./csp-client.ts", import.meta.url), "utf8");
    expect(source.match(/^\s*import\b.*$/gm) ?? []).toEqual([]);
    expect(source).not.toMatch(/\b(import|require)\s*\(/);
  });

  it("writes the flag zod's own config reads", async () => {
    vi.stubGlobal("window", {});
    await import("./csp-client.js");
    expect(config().jitless).toBe(true);
  });

  it("sets the flag for a zod that loads after it, which adopts the settings already there", async () => {
    vi.stubGlobal("window", {});
    const kept = (globalThis as { __zod_globalConfig?: ZodGlobalConfig }).__zod_globalConfig;
    delete (globalThis as { __zod_globalConfig?: ZodGlobalConfig }).__zod_globalConfig;
    try {
      await import("./csp-client.js");
      const created = readZodConfig();
      expect(created).toEqual({ jitless: true });
      // What zod's core does when it loads: `globalThis.__zod_globalConfig ??= {}`.
      const adopted = ((globalThis as { __zod_globalConfig?: ZodGlobalConfig }).__zod_globalConfig ??= {});
      expect(adopted).toBe(created);
    } finally {
      (globalThis as { __zod_globalConfig?: ZodGlobalConfig }).__zod_globalConfig = kept;
    }
  });

  it("renders nothing", async () => {
    const { CspCompat } = await import("./csp-client.js");
    expect(CspCompat()).toBeNull();
  });

  it("keeps zod from probing Function on a parse after loading in a browser", async () => {
    vi.stubGlobal("window", {});
    await import("./csp-client.js");
    const probe = vi.fn(() => {
      throw new EvalError("blocked by the policy");
    });
    vi.stubGlobal("Function", probe);
    expect(z.object({ email: z.string() }).parse({ email: "a@example.com" })).toEqual({ email: "a@example.com" });
    expect(probe).not.toHaveBeenCalled();
  });
});
