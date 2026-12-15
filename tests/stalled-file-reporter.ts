import { relative } from "node:path";
import type { Reporter } from "vitest/node";

// A test file that blocks its worker (a `spawnSync` with no timeout, a busy loop, an import that never settles)
// outlives `testTimeout`, and Vitest's default reporter prints a file only once it finishes: a shard that hung for
// 49 minutes on master left no trace of the file (issue #1791). This reporter runs in the main process, whose event
// loop stays free while a worker hangs, and names every file that has run past a threshold, with its current test.
// A worker that blocks synchronously may not get its "test ready" event out first: the file name is the sure part.

/** The fields of Vitest's `TestModule` the reporter reads. */
interface ModuleRef {
  moduleId: string;
}

/** The fields of Vitest's `TestCase` the reporter reads. */
interface CaseRef {
  module: ModuleRef;
  fullName: string;
}

export interface StalledFileReporterOptions {
  /** How long a file runs before it is reported. Default: 5 minutes. */
  thresholdMs?: number;
  /** How often running files are checked. Default: 1 minute. */
  intervalMs?: number;
  /** Where a report line goes. Default: standard error. */
  write?: (line: string) => void;
  /** The directory file paths are shown relative to. Default: the working directory. */
  rootDir?: string;
}

interface RunningFile {
  startedAt: number;
  currentTest: string | null;
}

const MINUTE_MS = 60_000;

export class StalledFileReporter implements Reporter {
  private readonly thresholdMs: number;
  private readonly intervalMs: number;
  private readonly write: (line: string) => void;
  private readonly rootDir: string;
  private readonly running = new Map<string, RunningFile>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(options: StalledFileReporterOptions = {}) {
    this.thresholdMs = options.thresholdMs ?? 5 * MINUTE_MS;
    this.intervalMs = options.intervalMs ?? MINUTE_MS;
    this.write = options.write ?? ((line) => process.stderr.write(`${line}\n`));
    this.rootDir = options.rootDir ?? process.cwd();
  }

  onTestRunStart(): void {
    this.stopTimer();
    this.running.clear();
    this.timer = setInterval(() => {
      this.reportStalledFiles();
    }, this.intervalMs);
    // The timer must never keep a finished run's process alive.
    this.timer.unref();
  }

  onTestModuleQueued(testModule: ModuleRef): void {
    this.running.set(testModule.moduleId, { startedAt: Date.now(), currentTest: null });
  }

  onTestCaseReady(testCase: CaseRef): void {
    const file = this.running.get(testCase.module.moduleId);
    if (file) file.currentTest = testCase.fullName;
  }

  onTestCaseResult(testCase: CaseRef): void {
    const file = this.running.get(testCase.module.moduleId);
    if (file) file.currentTest = null;
  }

  onTestModuleEnd(testModule: ModuleRef): void {
    this.running.delete(testModule.moduleId);
  }

  onTestRunEnd(): void {
    this.stopTimer();
    this.running.clear();
  }

  private reportStalledFiles(): void {
    const now = Date.now();
    for (const [moduleId, file] of this.running) {
      const elapsedMs = now - file.startedAt;
      if (elapsedMs < this.thresholdMs) continue;
      const minutes = Math.floor(elapsedMs / MINUTE_MS);
      const test = file.currentTest === null ? "no test reported" : `test: ${file.currentTest}`;
      this.write(`Still running after ${minutes} min: ${relative(this.rootDir, moduleId)} (${test})`);
    }
  }

  private stopTimer(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }
}
