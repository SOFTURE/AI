import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  benchJobs,
  benchWrites,
  formatReport,
  openUndoJournal,
  runBench,
  type BenchConfig,
  type JobRunReport,
  type UndoJournal,
} from "@softure-ai/testing/bench";

/** A clock that advances by `step` ms on every read. */
function steppingClock(step: number): () => number {
  let time = 0;
  return () => (time += step);
}

let database: PGlite;
let journal: UndoJournal;
let statements: number;

beforeEach(async () => {
  database = await PGlite.create();
  await database.exec(`
    CREATE TABLE items (id serial PRIMARY KEY, title text NOT NULL);
    CREATE TABLE queued (id serial PRIMARY KEY, kind text NOT NULL, payload jsonb NOT NULL);
    INSERT INTO items (title) VALUES ('seed one'), ('seed two');
  `);
  journal = await openUndoJournal(database);
  statements = 0;
});

afterEach(async () => {
  await database.close();
});

async function query(sql: string, params?: unknown[]): Promise<unknown[]> {
  statements += 1;
  return (await database.query(sql, params)).rows;
}

interface Run {
  code: number;
  out: string;
  err: string;
}

async function run<S extends string>(config: Pick<BenchConfig<S>, "sections" | "budgets">, argv: string[] = ["--runs", "2"]): Promise<Run> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runBench(
    {
      checkDatabase: false,
      measureCpuReference: () => 42,
      now: steppingClock(5),
      readStatements: () => statements,
      journal,
      ...config,
      write: (text) => out.push(text),
      writeError: (text) => err.push(text),
    },
    argv,
  );
  return { code, out: out.join("\n"), err: err.join("\n") };
}

async function titles(): Promise<string[]> {
  return (await database.query<{ title: string }>("SELECT title FROM items ORDER BY id")).rows.map((row) => row.title);
}

describe("benchWrites with an undo journal", () => {
  it("checks one call, counts rows written, undoes every sample and budgets rows", async () => {
    const answers: unknown[] = [];
    const result = await run({
      sections: [
        benchWrites({
          writes: [
            {
              name: "add-two",
              prepare: "INSERT INTO items (title) VALUES ('prepared')",
              run: async () => {
                await query("INSERT INTO items (title) VALUES ('a'), ('b')");
                return Response.json({ ok: true });
              },
              check: (answer) => {
                answers.push(answer);
              },
            },
            {
              name: "rename-all",
              setup: () => query("INSERT INTO items (title) VALUES ('set up')"),
              run: () => query("UPDATE items SET title = upper(title)"),
            },
          ],
        }),
      ],
      budgets: [{ id: "W1", title: "rows written", section: "write", metric: "rows", limit: 2 }],
    });
    expect(result.err).toBe("");
    expect(result.code).toBe(1);
    expect(answers).toEqual(['{"ok":true}']);
    expect(result.out).toMatch(/write\s+add-two\s+.*\s1\s+2\s+ok/);
    expect(result.out).toMatch(/write\s+rename-all\s+.*\s1\s+3\s+W1 rows 3 > 2/);
    expect(await titles()).toEqual(["seed one", "seed two"]);
    const next = await query("INSERT INTO items (title) VALUES ('next') RETURNING id");
    expect(next).toEqual([{ id: 3 }]);
  });

  it("fails every scenario that wrote nothing or was refused, reported together, and still restores", async () => {
    const result = await run({
      sections: [
        benchWrites({
          writes: [
            { name: "refused", run: () => Promise.resolve(new Response("refused", { status: 200 })) },
            { name: "read", writes: false, run: () => query("SELECT count(*) FROM items") },
            { name: "error-answer", run: () => query("DELETE FROM items WHERE id = 1").then(() => ({ isError: true })), check: (answer) => ((answer as { isError: boolean }).isError ? "isError" : undefined) },
            { name: "throws", run: () => Promise.reject(new Error("input shape changed")) },
          ],
        }),
      ],
      budgets: [],
    });
    expect(result.code).toBe(2);
    expect(result.err).toBe(
      [
        "Benchmark could not measure: 3 scenarios failed:",
        "- write refused: the call wrote no row (a refused input, a missing seed row); pass writes: false for a read.",
        "- write error-answer: the check refused the answer: isError",
        "- write throws: the call threw: input shape changed",
      ].join("\n"),
    );
    expect(await titles()).toEqual(["seed one", "seed two"]);
  });

  it("refuses SQL prepare without a journal", async () => {
    const out: string[] = [];
    const err: string[] = [];
    const code = await runBench(
      {
        checkDatabase: false,
        measureCpuReference: () => 42,
        readStatements: () => statements,
        sections: [benchWrites({ writes: [{ name: "w", prepare: "SELECT 1", run: () => query("SELECT 1") }] })],
        budgets: [],
        write: (text) => out.push(text),
        writeError: (text) => err.push(text),
      },
      [],
    );
    expect(code).toBe(2);
    expect(err.join("\n")).toBe("Benchmark could not measure: write w: prepare is SQL and the run has no undo journal to run it on.");
    await journal.finish();
  });

  it("exits 2 naming a table the run left changed", async () => {
    await database.exec("ALTER TABLE queued DISABLE TRIGGER ALL; INSERT INTO queued (kind, payload) VALUES ('untracked', '{}'); ALTER TABLE queued ENABLE TRIGGER ALL;");
    const result = await run({ sections: [benchWrites({ writes: [{ name: "w", run: () => query("INSERT INTO items (title) VALUES ('x')") }] })], budgets: [] });
    expect(result.code).toBe(2);
    expect(result.err).toBe("Benchmark could not measure: the data was not restored: public.queued (content) differ from the start.");
    expect(await titles()).toEqual(["seed one", "seed two"]);
  });
});

describe("benchJobs", () => {
  /** A queue in the database and a runner in the shape of runDueJobs. */
  function jobRunner(handler: (payload: { count: number }) => Promise<void>) {
    return async ({ logger }: { logger: { error(message: string, fields?: Record<string, unknown>): void } }): Promise<JobRunReport> => {
      const report = { succeeded: 0, retried: 0, failed: 0 };
      for (const row of (await query("DELETE FROM queued RETURNING payload")) as { payload: { count: number } }[]) {
        try {
          await handler(row.payload);
          report.succeeded += 1;
        } catch (error) {
          logger.error("job handler threw", { error });
          report.failed += 1;
        }
      }
      return report;
    };
  }

  it("queues, runs and measures a job with its statements and rows, and undoes it", async () => {
    let resolveWait: ((value: string) => void) | undefined;
    const result = await run({
      sections: [
        benchJobs({
          bookkeepingTables: ["public.queued"],
          run: jobRunner(async ({ count }) => {
            for (let index = 0; index < count; index += 1) await query("INSERT INTO items (title) VALUES ($1)", [`job ${String(index)}`]);
            resolveWait?.("done");
          }),
          jobs: [
            { name: "rewrite", queue: () => query("INSERT INTO queued (kind, payload) VALUES ('rewrite', '{\"count\": 3}')") },
            {
              name: "waits",
              queue: async () => {
                await query("INSERT INTO queued (kind, payload) VALUES ('waits', '{\"count\": 1}')");
                return new Promise<string>((resolve) => (resolveWait = resolve));
              },
              check: (answer) => (answer === "done" ? undefined : "not done"),
            },
          ],
        }),
      ],
      budgets: [{ id: "J1", title: "rows", section: "job", metric: "rows", limit: 100 }],
    });
    expect(result.err).toBe("");
    expect(result.code).toBe(0);
    // statements: the DELETE of the runner plus one INSERT per row; rows: the inserts (the queue table is bookkeeping).
    expect(result.out).toMatch(/job\s+rewrite\s+.*\s4\s+3\s+ok/);
    expect(result.out).toMatch(/job\s+waits\s+.*\s2\s+1\s+ok/);
    expect(await titles()).toEqual(["seed one", "seed two"]);
  });

  it("fails a job that throws, one never queued and one that writes nothing, together", async () => {
    const result = await run({
      sections: [
        benchJobs({
          bookkeepingTables: ["queued"],
          run: jobRunner(({ count }) => (count < 0 ? Promise.reject(new Error("payload refused")) : Promise.resolve())),
          timeoutMs: 1_000,
          jobs: [
            { name: "throws", queue: () => query("INSERT INTO queued (kind, payload) VALUES ('x', '{\"count\": -1}')") },
            { name: "never", queue: () => Promise.resolve() },
            { name: "idle", queue: () => query("INSERT INTO queued (kind, payload) VALUES ('x', '{\"count\": 0}')") },
            { name: "reads", writes: false, queue: () => query("INSERT INTO queued (kind, payload) VALUES ('x', '{\"count\": 0}')") },
          ],
        }),
      ],
      budgets: [],
    });
    expect(result.code).toBe(2);
    expect(result.err).toBe(
      [
        "Benchmark could not measure: 3 scenarios failed:",
        "- job throws: the job did not succeed (1 failed, 0 retried, 0 cancelled): job handler threw: payload refused",
        "- job never: queue() finished and no job became due.",
        "- job idle: the job wrote no row; pass writes: false for a job that only reads.",
      ].join("\n"),
    );
    expect(await titles()).toEqual(["seed one", "seed two"]);
  });
});

describe("rows in the report", () => {
  it("prints a rows column", () => {
    const text = formatReport({
      cpuReferenceMs: 1,
      measurements: [{ section: "job", name: "j", ms: { median: 12, min: 12, max: 12, samples: 1 }, statements: 3, rows: 400 }],
      violations: [],
    });
    expect(text.split("\n")[2]).toMatch(/^section\s+name\s+cold ms\s+warm ms\s+ms\s+statements\s+rows\s+bytes\s+budgets$/);
    expect(text.split("\n")[4]).toMatch(/^job\s+j\s+12\s+3\s+400\s+ok$/);
  });
});
