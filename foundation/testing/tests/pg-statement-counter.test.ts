import { fork, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  installStatementCounter,
  readProcessStatements,
  startStatementCountService,
  STATEMENT_COUNT_MESSAGE,
  type StatementCountAnswer,
  type StatementCountHost,
} from "@softure-ai/testing/pg";

const PACKAGE_DIR = join(import.meta.dirname, "..");
const REPOSITORY_DIR = join(PACKAGE_DIR, "../..");
const SERVER_SCRIPT = join(import.meta.dirname, "fixtures/statement-counter/server.mjs");

interface WireDatabase {
  readonly port: number;
  close(): Promise<void>;
}

/** A real Postgres for node-postgres without an install: PGlite answering the wire protocol on a local port. */
async function startWireDatabase(): Promise<WireDatabase> {
  const database = await PGlite.create();
  let queue = Promise.resolve();
  const server: Server = createServer((socket) => {
    socket.on("data", (data: Buffer) => {
      queue = queue.then(async () => {
        const answer = await database.execProtocolRaw(new Uint8Array(data));
        if (answer.length > 0) socket.write(answer);
      });
    });
    socket.on("error", () => undefined);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("the wire database has no port");
  return {
    port: address.port,
    async close() {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await database.close();
    },
  };
}

let wire: WireDatabase;
let bundleDir: string;

beforeAll(async () => {
  wire = await startWireDatabase();
  bundleDir = mkdtempSync(join(tmpdir(), "softure-statement-counter-"));
  // The preload from source, as a file Node can --import: bundled with `pg` left external, as the package ships it.
  await build({
    entryPoints: [join(PACKAGE_DIR, "src/pg/preload.ts")],
    outfile: join(bundleDir, "preload.mjs"),
    bundle: true,
    platform: "node",
    format: "esm",
    external: ["pg"],
    logLevel: "silent",
  });
});

afterAll(async () => {
  await wire.close();
  rmSync(bundleDir, { recursive: true, force: true });
});

function connect(): pg.Pool {
  return new pg.Pool({ host: "127.0.0.1", port: wire.port, user: "postgres", database: "postgres", max: 1 });
}

describe("installStatementCounter (#2050)", () => {
  it("counts a pool query and every statement of a transaction, begin and commit included", async () => {
    const read = installStatementCounter({ pg });
    const pool = connect();
    try {
      const before = read();
      await pool.query("select 1");
      const client = await pool.connect();
      await client.query("begin");
      await client.query("select 2");
      await client.query("select 3");
      await client.query("commit");
      client.release();
      expect(read() - before).toBe(5);
    } finally {
      await pool.end();
    }
  });

  it("counts once when installed twice on the same pg, and resolves pg from the working directory by default", async () => {
    const first = installStatementCounter({ pg });
    const second = installStatementCounter({ from: REPOSITORY_DIR });
    const pool = connect();
    try {
      const before = [first(), second()];
      await pool.query("select 1");
      expect([first() - (before[0] ?? 0), second() - (before[1] ?? 0)]).toEqual([1, 1]);
    } finally {
      await pool.end();
    }
  });

  it("names the folder when pg cannot be resolved, and refuses a module without Client.prototype.query", () => {
    const empty = mkdtempSync(join(tmpdir(), "softure-no-pg-"));
    try {
      expect(() => installStatementCounter({ from: empty })).toThrow(
        `installStatementCounter: pg could not be resolved from ${empty}; install pg or pass the module as { pg }`,
      );
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
    expect(() => installStatementCounter({ pg: { Client: { prototype: {} } } })).toThrow(
      "installStatementCounter: pg.Client.prototype.query is not a function; pass the pg module the app uses",
    );
  });
});

describe("startStatementCountService (#2050)", () => {
  it("answers count questions with the current total, ignores other messages and exits on disconnect", () => {
    const listeners: { message?: (message: unknown) => void; disconnect?: () => void } = {};
    const sent: StatementCountAnswer[] = [];
    const exits: (number | undefined)[] = [];
    const host = {
      on(event: "message" | "disconnect", listener: (message?: unknown) => void) {
        if (event === "message") listeners.message = listener;
        else listeners.disconnect = listener;
      },
      send: (message: StatementCountAnswer) => sent.push(message),
      exit: (code?: number) => exits.push(code),
    } satisfies StatementCountHost;
    let total = 3;
    startStatementCountService(() => total, host);
    listeners.message?.({ type: STATEMENT_COUNT_MESSAGE, id: 7 });
    total = 5;
    listeners.message?.({ type: STATEMENT_COUNT_MESSAGE, id: 8 });
    listeners.message?.({ type: "other", id: 9 });
    listeners.message?.("text");
    expect(sent).toEqual([
      { type: STATEMENT_COUNT_MESSAGE, id: 7, statements: 3 },
      { type: STATEMENT_COUNT_MESSAGE, id: 8, statements: 5 },
    ]);
    expect(exits).toEqual([]);
    listeners.disconnect?.();
    expect(exits).toEqual([0]);
  });
});

describe("the preload in a spawned server (#2050)", () => {
  function startServer(): Promise<ChildProcess> {
    const child = fork(SERVER_SCRIPT, [], {
      cwd: REPOSITORY_DIR,
      execArgv: ["--import", pathToFileURL(join(bundleDir, "preload.mjs")).href],
      stdio: ["ignore", "inherit", "inherit", "ipc"],
    });
    return waitForMessage(child, "fixture:ready").then(() => child);
  }

  function waitForMessage(child: ChildProcess, type: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const onMessage = (message: unknown): void => {
        if ((message as { type?: unknown } | null)?.type === type) {
          child.off("message", onMessage);
          resolve();
        }
      };
      child.on("message", onMessage);
      child.once("exit", (code) => reject(new Error(`the server exited with ${String(code)} before ${type}`)));
    });
  }

  function waitForExit(child: ChildProcess): Promise<number | null> {
    return new Promise((resolve) => {
      if (child.exitCode !== null) resolve(child.exitCode);
      else child.once("exit", (code) => resolve(code));
    });
  }

  it("answers the server's count over IPC, read before and after one request", async () => {
    const child = await startServer();
    try {
      const before = await readProcessStatements(child);
      child.send({ type: "fixture:save", port: wire.port });
      await waitForMessage(child, "fixture:saved");
      const after = await readProcessStatements(child);
      expect(after - before).toBe(4);
    } finally {
      child.kill();
      await waitForExit(child);
    }
  });

  it("exits when the parent disconnects, and a read without the channel rejects", async () => {
    const child = await startServer();
    const exited = waitForExit(child);
    child.disconnect();
    expect(await exited).toBe(0);
    await expect(readProcessStatements(child)).rejects.toThrow("readProcessStatements: the child has no IPC channel");
  });

  it("rejects when a child without the preload does not answer in time", async () => {
    const child = fork(SERVER_SCRIPT, [], { cwd: REPOSITORY_DIR, stdio: ["ignore", "inherit", "inherit", "ipc"] });
    try {
      await waitForMessage(child, "fixture:ready");
      await expect(readProcessStatements(child, { timeoutMs: 200 })).rejects.toThrow(
        "readProcessStatements: no answer within 200 ms; was the child started with --import @softure-ai/testing/pg/preload?",
      );
    } finally {
      child.kill();
      await waitForExit(child);
    }
  });
});
