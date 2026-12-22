// The config the runner test starts: the package's `test` fixtures against a fake Next.js page (hydration.spec.ts).
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";
import { softurePlaywrightUse } from "../../../src/playwright/index.js";

export default defineConfig({
  testDir: import.meta.dirname,
  testMatch: "hydration.spec.ts",
  workers: 1,
  reporter: "json",
  outputDir: join(tmpdir(), "softure-testing-hydration-results"),
  use: { ...softurePlaywrightUse() },
});
