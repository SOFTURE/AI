// A stand-in for a benchmarked server: started with the statement counter preload and an IPC channel, it runs the
// statements its parent asks for through `pg`. Started from the repository root, this is the instance the preload
// resolves from the working directory.
import pg from "pg";

/** @param {number} port */
async function save(port) {
  const pool = new pg.Pool({ host: "127.0.0.1", port, user: "postgres", database: "postgres", max: 1 });
  await pool.query("select 1");
  const client = await pool.connect();
  await client.query("begin");
  await client.query("select 2");
  await client.query("commit");
  client.release();
  await pool.end();
}

/** @param {unknown} message */
function readSavePort(message) {
  if (typeof message !== "object" || message === null) return null;
  const { type, port } = /** @type {{ type?: unknown, port?: unknown }} */ (message);
  return type === "fixture:save" && typeof port === "number" ? port : null;
}

/** @param {object} message */
function reply(message) {
  if (process.send !== undefined) process.send(message);
}

process.on("message", (message) => {
  const port = readSavePort(message);
  if (port === null) return;
  save(port).then(
    () => reply({ type: "fixture:saved" }),
    (error) => {
      console.error(error);
      process.exit(1);
    },
  );
});

reply({ type: "fixture:ready" });
