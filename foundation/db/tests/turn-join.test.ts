import { asc, eq, sql } from "drizzle-orm";
import { integer, pgTable, text } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool, QueryResult } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createDatabase,
  createJoinedDatabase,
  createJoiningPool,
  withRequestDatabase,
  getRequestDatabase,
  type DatabaseHandle,
} from "@softure-ai/db";
import { buildJoinedStatement, findParameterSpans } from "../src/turn-join.js";
import { createPgliteHandle } from "../src/client.js";
import { PGlite } from "@electric-sql/pglite";
import { POSTGRES_ADMIN_URL, createPostgresDatabaseUrl } from "./support/postgres.js";

/** Asks `pool` for one read in the promise form drizzle uses: `query(config, values)`. */
function ask(pool: Pool, config: { text: string; rowMode?: string; name?: string }, values: unknown[] = []): Promise<QueryResult> {
  return (pool.query as unknown as (config: unknown, values: unknown[]) => Promise<QueryResult>).call(pool, config, values);
}

const JOINED_PREFIX = "select (select coalesce(json_agg(";

interface Call {
  readonly text: string;
  readonly values: readonly unknown[];
}

/** A pool that answers every statement from `answer` and records what it was asked. */
function createFakePool(answer: (call: Call) => unknown): { pool: Pool; calls: Call[] } {
  const calls: Call[] = [];
  const pool = {
    query: (first: unknown, second?: unknown) => {
      const config = typeof first === "string" ? { text: first, values: undefined } : (first as { text: string; values?: unknown[] });
      const values: unknown[] = (Array.isArray(second) ? (second as unknown[]) : config.values) ?? [];
      const call = { text: config.text, values };
      calls.push(call);
      return Promise.resolve().then(() => answer(call));
    },
    connect: () => Promise.resolve("own client"),
  } as unknown as Pool;
  return { pool, calls };
}

const fields = [{ name: "id", dataTypeID: 23, format: "text" }];

function answerAlone(call: Call): unknown {
  if (call.text.startsWith(JOINED_PREFIX)) {
    const reads = (call.text.match(/as "p\d+"/g) ?? []).length;
    return { rows: [Object.fromEntries(Array.from({ length: reads }, (_unused, index) => [`p${index}`, `[["${index + 1}"]]`]))] };
  }
  return { rows: [{ id: 7 }], fields };
}

describe("findParameterSpans", () => {
  it("finds the parameters outside quoted literals and identifiers", () => {
    const text = `select "a$1", 'it''s $2' from t where x = $1 and y = $12`;
    expect(findParameterSpans(text)?.map((span) => span.index)).toEqual([1, 12]);
  });

  it.each([
    ["a line comment", "select 1 -- $1"],
    ["a block comment", "select /* x */ 1"],
    ["a semicolon", "select 1; select 2"],
    ["a dollar quote", "select $$x$$"],
    ["a tagged dollar quote", "select $tag$x$tag$"],
    ["an escape string", "select E'\\''"],
    ["an unclosed literal", "select 'x"],
  ])("refuses %s", (_name, text) => {
    expect(findParameterSpans(text)).toBeNull();
  });

  it("keeps a dollar inside an identifier", () => {
    expect(findParameterSpans("select a$1 from t where b = $1")?.map((span) => span.index)).toEqual([1]);
  });
});

describe("buildJoinedStatement", () => {
  it("nests rows wider than 100 columns and holds no literal", () => {
    const text = buildJoinedStatement([{ text: "select 1", fieldCount: 101 }]);
    expect(text).toContain("json_build_array(json_build_array(");
    expect(text).not.toContain("'");
  });
});

describe("createJoiningPool (rules)", () => {
  it("sends a text's first run alone, then joins the reads of one turn", async () => {
    const { pool, calls } = createFakePool(answerAlone);
    const joining = createJoiningPool(pool);
    await joining.query("select id from a where x = $1", [1]);
    await joining.query("select id from b where y = $1", [2]);
    calls.length = 0;

    const [first, second] = await Promise.all([
      ask(joining, { text: "select id from a where x = $1", rowMode: "array" }, [3]),
      joining.query("select id from b where y = $1", [4]),
    ]);

    expect(calls).toHaveLength(1);
    expect(calls[0]!.text).toContain("from (select id from a where x = $1)");
    expect(calls[0]!.text).toContain("from (select id from b where y = $2)");
    expect(calls[0]!.values).toEqual([3, 4]);
    expect(first.rows).toEqual([[1]]);
    expect(second.rows).toEqual([{ id: 2 }]);
  });

  it("sends a read alone when it is the only one of its turn", async () => {
    const { pool, calls } = createFakePool(answerAlone);
    const joining = createJoiningPool(pool);
    await joining.query("select id from only_one");
    await joining.query("select id from only_one");
    expect(calls.map((call) => call.text)).toEqual(["select id from only_one", "select id from only_one"]);
  });

  it.each([
    ["a write", "update t set x = 1"],
    ["a with", "with x as (select 1) select * from x"],
    ["a locking clause", "select id from t for update"],
    ["select into", "select id into other from t"],
    ["a comment", "select id from t -- note"],
  ])("never joins %s", async (_name, text) => {
    const { pool, calls } = createFakePool(answerAlone);
    const joining = createJoiningPool(pool);
    for (let round = 0; round < 2; round += 1) await Promise.all([joining.query(text), joining.query(text)]);
    expect(calls.every((call) => !call.text.startsWith(JOINED_PREFIX))).toBe(true);
  });

  it("never joins a named statement, another row mode or a callback", async () => {
    const { pool, calls } = createFakePool(answerAlone);
    const joining = createJoiningPool(pool);
    const text = "select id from t";
    await Promise.all([joining.query(text), joining.query(text)]);
    calls.length = 0;
    await Promise.all([
      joining.query({ text, name: "named" }),
      ask(joining, { text, rowMode: "object" }),
      joining.query(text),
    ]);
    expect(calls.every((call) => !call.text.startsWith(JOINED_PREFIX))).toBe(true);
  });

  it("sends alone a text whose last answer was long", async () => {
    const { pool, calls } = createFakePool((call) =>
      call.text.startsWith(JOINED_PREFIX) ? answerAlone(call) : { rows: Array.from({ length: 401 }, (_unused, id) => ({ id })), fields },
    );
    const joining = createJoiningPool(pool);
    await joining.query("select id from big");
    await joining.query("select id from small");
    calls.length = 0;
    await Promise.all([joining.query("select id from big"), joining.query("select id from small")]);
    expect(calls.every((call) => !call.text.startsWith(JOINED_PREFIX))).toBe(true);
  });

  it("splits a turn at 40 reads", async () => {
    const { pool, calls } = createFakePool(answerAlone);
    const joining = createJoiningPool(pool);
    const text = "select id from t";
    await joining.query(text);
    calls.length = 0;
    await Promise.all(Array.from({ length: 81 }, () => joining.query(text)));
    expect(calls.map((call) => (call.text.match(/as "p\d+"/g) ?? []).length).sort((a, b) => a - b)).toEqual([0, 40, 40]);
  });

  it("runs each read alone when the joined statement fails, reports it, and stops joining after two failures", async () => {
    const { pool, calls } = createFakePool((call) => {
      if (call.text.startsWith(JOINED_PREFIX)) throw new Error("joined failed");
      return { rows: [{ id: 1 }], fields };
    });
    const onJoinFailure = vi.fn();
    const joining = createJoiningPool(pool, { onJoinFailure });
    await joining.query("select id from t");
    calls.length = 0;

    for (let round = 0; round < 3; round += 1) {
      const results = await Promise.all([ask(joining, { text: "select id from t" }), ask(joining, { text: "select id from t" })]);
      expect(results.map((result) => result.rows as unknown)).toEqual([[{ id: 1 }], [{ id: 1 }]]);
    }

    expect(onJoinFailure).toHaveBeenCalledTimes(2);
    expect(calls.filter((call) => call.text.startsWith(JOINED_PREFIX))).toHaveLength(2);
  });

  it("gives each caller its own error when a read fails alone", async () => {
    const { pool } = createFakePool((call) => {
      if (call.text.startsWith(JOINED_PREFIX) || call.values[0] === "bad") throw new Error(`failed ${String(call.values[0])}`);
      return { rows: [{ id: 1 }], fields };
    });
    const joining = createJoiningPool(pool, { onJoinFailure: () => undefined });
    await joining.query("select id from t where x = $1", ["good"]);
    const [good, bad] = await Promise.allSettled([
      joining.query("select id from t where x = $1", ["good"]),
      joining.query("select id from t where x = $1", ["bad"]),
    ]);
    expect(good.status).toBe("fulfilled");
    expect(bad).toMatchObject({ status: "rejected", reason: { message: "failed bad" } });
  });

  it("leaves connect to the pool", async () => {
    const { pool } = createFakePool(answerAlone);
    expect(await createJoiningPool(pool).connect()).toBe("own client");
  });
});

describe("createJoinedDatabase on PGlite", () => {
  it("answers the handle's own database", async () => {
    const handle = await createPgliteHandle(new PGlite());
    try {
      expect(await createJoinedDatabase(handle)).toBe(handle.db);
    } finally {
      await handle.close();
    }
  });
});

// Every column type an app is likely to read, so joined and alone can be compared value by value.
const TYPE_COLUMNS = `
  id int primary key, small int2, big int8, num numeric(30, 5), real4 float4, double8 float8, flag bool, words text,
  short varchar(10), padded char(6), raw bytea, day date, clock time(6), clock_tz timetz, moment timestamp(6),
  moment_tz timestamptz(6), span interval, uid uuid, doc json, docb jsonb, address inet, network cidr, mac macaddr,
  ints int[], texts text[], mood mood, spot point, cash money, bits bit varying(8), range int4range, nested_null text`;

const TYPE_ROWS = `
  (1, 2, 9007199254740993, 12345678901234567890.12345, 1.5, 0.1, true, 'a "quoted", \\ word', 'short', 'pad',
    '\\x00ff', '2026-12-24', '10:00:00.000001', '10:00:00+02', '2026-12-25 10:00:00.000001',
    '2026-12-25 10:00:00.000001+00', '1 day 02:03:04.5', '2f1c6b8e-6c2d-4b8a-9a55-0e6e7e1f3a44', '{"b": 1, "a": [1, 2]}',
    '{"b": 1, "a": [1, 2]}', '10.0.0.1/8', '10.0.0.0/8', '08:00:2b:01:02:03', '{1,NULL,3}', '{"x y",NULL,"z"}',
    'happy', '(1.5,2)', 12.34, B'1010', '[1,5)', null),
  (2, null, null, null, 'NaN', '-Infinity', false, '', null, null, '\\x', 'infinity', null, null, null, null, null,
    null, 'null', '[]', null, null, null, '{}', '{}', null, null, null, null, 'empty', null),
  (3, -1, -1, -0.00001, null, null, null, 'naïve café ☕', 'x', 'p', null, '0001-01-01 BC', '00:00', '23:59:59-12',
    '1999-01-01', '1999-01-01 00:00:00+05:30', '-1 mon', null, '"text"', '"text"', '::1', '::/0', null,
    '{{1,2},{3,4}}', '{"\\"q\\""}', 'sad', null, -1, B'', '(,)', null)`;

describe.skipIf(POSTGRES_ADMIN_URL === undefined)("createJoiningPool on Postgres", () => {
  let handle: DatabaseHandle & { kind: "postgres" };
  let drop: () => Promise<void> = () => Promise.resolve();

  afterEach(async () => {
    await handle.close();
    await drop();
  });

  async function open(): Promise<Pool> {
    const created = await createPostgresDatabaseUrl();
    drop = created.drop;
    handle = (await createDatabase(created.url, { max: 4 })) as DatabaseHandle & { kind: "postgres" };
    await handle.pool.query("create type mood as enum ('happy', 'sad')");
    await handle.pool.query(`create table kinds (${TYPE_COLUMNS})`);
    await handle.pool.query(`insert into kinds values ${TYPE_ROWS}`);
    return handle.pool;
  }

  function countStatements(pool: Pool): { texts: string[] } {
    const seen = { texts: [] as string[] };
    const original = pool.query.bind(pool) as (...args: unknown[]) => unknown;
    (pool as unknown as { query: unknown }).query = (...args: unknown[]) => {
      const first = args[0];
      seen.texts.push(typeof first === "string" ? first : (first as { text: string }).text);
      return original(...args);
    };
    return seen;
  }

  const READS: readonly { text: string; values: unknown[] }[] = [
    { text: "select * from kinds order by id", values: [] },
    { text: "select * from kinds where id = $1", values: [1] },
    { text: "select id, words, padded from kinds where id > $1 order by id desc", values: [1] },
    { text: "select * from kinds where false", values: [] },
    { text: "select id, id, words as id from kinds order by 1 limit $1", values: [2] },
    { text: "select $1::text as echoed, $2::int + 1 as next", values: ["$1 'x'", 41] },
  ];

  it("gives every read, in both row modes, exactly the rows it gives alone", async () => {
    const pool = await open();
    for (const rowMode of [undefined, "array"] as const) {
      const alone: QueryResult[] = [];
      for (const read of READS) alone.push(await ask(pool, { text: read.text, rowMode }, read.values));
      const joining = createJoiningPool(pool, { onJoinFailure: (error) => expect.fail(String(error)) });
      const seen = countStatements(pool);
      await Promise.all(READS.map((read) => ask(joining, { text: read.text, rowMode }, read.values)));
      seen.texts.length = 0;
      const joined = await Promise.all(READS.map((read) => ask(joining, { text: read.text, rowMode }, read.values)));
      expect(seen.texts).toHaveLength(1);
      expect(seen.texts[0]!.startsWith(JOINED_PREFIX)).toBe(true);
      joined.forEach((result, index) => {
        expect(result.rows).toEqual(alone[index]!.rows);
        expect(result.fields.map((field) => [field.name, field.dataTypeID])).toEqual(
          alone[index]!.fields.map((field) => [field.name, field.dataTypeID]),
        );
      });
      delete (pool as unknown as { query?: unknown }).query;
    }
  });

  it("decodes through drizzle as a plain select does, and leaves transactions alone", async () => {
    const pool = await open();
    const kinds = pgTable("kinds", { id: integer("id").primaryKey(), words: text("words") });
    const plain = drizzle({ client: pool });
    const joined = await createJoinedDatabase(handle);
    const read = (db: typeof plain) =>
      Promise.all([
        db.select().from(kinds).orderBy(asc(kinds.id)),
        db.select({ id: kinds.id }).from(kinds).where(eq(kinds.id, 2)),
        db.execute(sql`select moment, moment_tz, day, span, num, big from kinds order by id`),
      ]);
    const expected = await read(plain);
    await read(joined as typeof plain);
    const seen = countStatements(pool);
    const actual = await read(joined as typeof plain);
    expect(actual[0]).toEqual(expected[0]);
    expect(actual[1]).toEqual(expected[1]);
    expect(actual[2].rows).toEqual(expected[2].rows);
    expect(seen.texts).toHaveLength(1);

    seen.texts.length = 0;
    await (joined as typeof plain).transaction(async (tx) => {
      await Promise.all([tx.select().from(kinds), tx.select().from(kinds)]);
    });
    expect(seen.texts).toHaveLength(0);
  });

  it("reads rows wider than 100 columns", async () => {
    const pool = await open();
    const columns = Array.from({ length: 130 }, (_unused, index) => `${index} as n${index}`).join(", ");
    const text = `select ${columns}, words from kinds order by id`;
    const alone = await pool.query({ text, rowMode: "array" });
    const joining = createJoiningPool(pool, { onJoinFailure: (error) => expect.fail(String(error)) });
    await joining.query(text);
    const [result] = await Promise.all([ask(joining, { text, rowMode: "array" }), joining.query(text)]);
    expect(result.rows).toEqual(alone.rows);
  });

  it("joins the reads of a request opened with joinReads", async () => {
    const pool = await open();
    const url = (pool as unknown as { options: { connectionString: string } }).options.connectionString;
    const kinds = pgTable("kinds", { id: integer("id").primaryKey() });
    await withRequestDatabase({ url, joinReads: true }, async () => {
      const request = await getRequestDatabase()!;
      const db = request.db as ReturnType<typeof drizzle>;
      await Promise.all([db.select().from(kinds), db.select().from(kinds)]);
      const seen = countStatements((request as DatabaseHandle & { kind: "postgres" }).pool);
      const [first, second] = await Promise.all([db.select().from(kinds), db.select().from(kinds)]);
      expect(first).toEqual(second);
      expect(seen.texts).toHaveLength(1);
    });
  });
});
