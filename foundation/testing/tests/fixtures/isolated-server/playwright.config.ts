// The config the runner test starts: two workers, each with its own server from server.mjs.
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";
import type { IsolatedServerWorkerFixtures } from "../../../src/playwright/index.js";
import { softurePlaywrightUse } from "../../../src/playwright/index.js";

const portBase = Number(process.env.PORT_BASE);

export default defineConfig<object, IsolatedServerWorkerFixtures>({
  testDir: import.meta.dirname,
  testMatch: "isolated.spec.ts",
  fullyParallel: true,
  workers: 2,
  reporter: "json",
  outputDir: join(tmpdir(), "softure-testing-isolated-server-results"),
  use: {
    ...softurePlaywrightUse(),
    baseURL: "http://127.0.0.1:1",
    isolatedServer: {
      portBase,
      start: [process.execPath, join(import.meta.dirname, "server.mjs")],
      prepare: ({ parallelIndex }) => ({ WORKER_MARKER: `worker-${String(parallelIndex)}` }),
      healthPath: "/redirect",
      timeout: 10_000,
    },
  },
});
