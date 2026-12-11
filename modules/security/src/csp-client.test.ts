import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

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
