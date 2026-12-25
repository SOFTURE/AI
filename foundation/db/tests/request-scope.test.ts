import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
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

    expect(JSON.parse(stdout)).toEqual({
      inside: { isMap: true, isSame: true, visits: 1 },
      nextRenderIsNew: true,
      outside: null,
    });
  });
});
