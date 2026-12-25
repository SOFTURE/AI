// Runs the command line in-process, collecting its output.
import { runCli, type CliIo } from "../../src/cli/run.js";
import type { RunRecord } from "../../src/offsite/upload.js";

export interface CliResult {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

export async function runBackupCli(args: string[], options: {
    cwd: string;
    env: Record<string, string | undefined>;
    stdin?: string;
    now?: Date;
    recordRun?: (url: string, record: RunRecord) => Promise<void>;
    /** No test reaches a database: no derived tables unless a test names its own lookup. */
    listDerivedTables?: (url: string) => Promise<string[]>;
  }): Promise<CliResult> {
  let stdout = "";
  let stderr = "";
  const io: CliIo = {
    cwd: options.cwd,
    env: options.env,
    stdout: (text) => {
      stdout += text;
    },
    stderr: (text) => {
      stderr += text;
    },
    readStdin: () => Promise.resolve(options.stdin ?? ""),
    ...(options.now === undefined ? {} : { now: () => options.now as Date }),
    ...(options.recordRun === undefined ? {} : { recordRun: options.recordRun }),
    listDerivedTables: options.listDerivedTables ?? (() => Promise.resolve([])),
  };
  const status = await runCli(args, io);
  return { status, stdout, stderr };
}
