import { defaultClientConditions, defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";
import { removeRepositoryGitVariables } from "./tests/git-env.js";
import { StalledFileReporter } from "./tests/stalled-file-reporter.js";

// Both pins run in the main process before any worker starts, so they hold in every pool.
//
// Time zone: a zone with a negative offset makes a missing explicit zone in code change the
// calendar date, so date tests cannot pass by construction (docs/02-module-standard.md §10,
// FIRE_TRACKER precedent). One-off probe in another zone: `TEST_TZ=Europe/Warsaw npm test`.
process.env.TZ = process.env.TEST_TZ || "America/New_York";
// NODE_ENV: Vitest keeps the shell's value, and the owner's shell exports `production`
// (measured: a test asserting "test" received "production"). React and friends switch builds on it.
process.env.NODE_ENV = "test";
// Git: a worktree's pre-push hook exports GIT_DIR (and friends), and every `git` a test runs in a temporary
// repository, directly or through a workflow's shell step, then committed, tagged and set `core.bare` in the real
// repository (issue #1292). Removing them here cleans every worker and child process at once.
removeRepositoryGitVariables(process.env);
// The email key secret of mailing and privacy (issue #1418): every test that keys an address reads it. A test of the
// missing secret passes its own `env`.
process.env.SOFTURE_EMAIL_KEY_SECRET = "test-email-key-secret-not-for-production";

// Workspace packages export `@softure-ai/source` -> `src/*.ts` first, so tests (and `tsc`, through
// `customConditions` in tsconfig.base.json) read sources without building `dist/`.
const SOURCE_CONDITION = "@softure-ai/source";

export default defineConfig({
  resolve: {
    conditions: [SOURCE_CONDITION, ...defaultClientConditions],
  },
  ssr: {
    resolve: {
      // Without `module`: it picks @opentelemetry's ESM build, whose imports have no file extensions, and Node
      // refuses it once Vitest externalizes the package (measured: "Cannot find module .../build/esm/baggage/utils";
      // `server.deps.inline` and `ssr.noExternal` did not change it). Node itself never reads `module`.
      conditions: [SOURCE_CONDITION, ...defaultServerConditions.filter((condition) => condition !== "module")],
    },
  },
  test: {
    environment: "node",
    // The default output, plus a line every minute for each test file running past 5 minutes: a blocked worker
    // outlives `testTimeout` and would otherwise leave no trace of its file (issue #1791).
    reporters: ["default", new StalledFileReporter()],
    // One migrated template per module set for the whole run, not per test file (issue #641).
    globalSetup: ["./foundation/db/src/testing/global-setup.ts"],
    include: [
      "tests/**/*.test.ts",
      "{foundation,modules,tools,themes,templates}/*/{src,tests}/**/*.test.{ts,tsx}",
    ],
    // Random order: no test may depend on running after another.
    sequence: { shuffle: true },
    // A percentage, not a number: CI runners have 2-4 cores, dev machines many more.
    maxWorkers: "50%",
    // Global, not per test: some repository tests spawn `tsc` or run ESLint. The slowest test takes
    // about 2.5 s today (the ESLint boundary test); a wide margin keeps a loaded CI runner from
    // failing a test that measures nothing about speed.
    testTimeout: 60_000,
    // Hooks get the same limit: Vitest's default is 10 s. The Chromium launch in the `beforeAll` of the testing
    // package's browser tests (measured 2026-10-06) takes 0.10-0.24 s in a 4-CPU cloud container, idle or beside the
    // full suite, and 0.16 s in a CI run, yet passed 10 s on the 4-core CI runner three times that day while the
    // marketing-kit browser tests launched Chrome beside it (testing-browser-hook-timeout).
    hookTimeout: 60_000,
  },
});
