// A stand-in for an app's production build: an HTTP server on PORT that runs the statements a page asks for through
// the `pg` of the repository root (the instance the preload counts) on the database at WIRE_PORT.
import { createServer } from "node:http";
import pg from "pg";

const pool = new pg.Pool({ host: "127.0.0.1", port: Number(process.env.WIRE_PORT), user: "postgres", database: "postgres", max: 1 });

/**
 * A whole number from the query, bounded so a request cannot make the fixture build a huge body or loop for long.
 * @param {string | null} value
 * @param {number} fallback
 * @param {number} max
 */
function readCount(value, fallback, max) {
  const parsed = value === null ? fallback : Number.parseInt(value, 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? Math.min(parsed, max) : fallback;
}

let copyVersion = 1;

const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", "http://localhost");
  if (url.pathname === "/echo" && request.method === "POST") {
    /** @type {Buffer[]} */
    const chunks = [];
    request.on("data", (/** @type {Buffer} */ chunk) => chunks.push(chunk));
    request.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ action: request.headers["next-action"] ?? null, body }));
    });
    return;
  }
  if (url.pathname === "/stream") {
    // A streamed page: the head and a frame at once, the content after a delay.
    const delay = readCount(url.searchParams.get("delay"), 50, 2_000);
    response.writeHead(200, { "content-type": "text/html" });
    response.write("<frame>");
    setTimeout(() => response.end("<content>"), delay);
    return;
  }
  if (url.pathname === "/copy") {
    // A copy with an ETag that changes with every POST; a client holding the current one gets 304.
    if (request.method === "POST") copyVersion += 1;
    const etag = `"v${String(copyVersion)}"`;
    if (request.method === "GET" && request.headers["if-none-match"] === etag) {
      response.writeHead(304, { etag }).end();
      return;
    }
    response.writeHead(200, { etag, "content-type": "application/json" }).end(JSON.stringify({ version: copyVersion }));
    return;
  }
  if (url.pathname === "/allocate") {
    // Short-lived objects, so the server's young generation is collected (#2111).
    const count = readCount(url.searchParams.get("objects"), 1_000, 5_000_000);
    /** @type {object[]} */
    let kept = [];
    for (let index = 0; index < count; index += 1) {
      kept.push({ index });
      if (kept.length > 50_000) kept = [];
    }
    response.writeHead(200).end(String(kept.length));
    return;
  }
  if (url.pathname === "/exit") {
    // The process dies with the request unanswered, as a server that crashed.
    process.exit(3);
  }
  if (url.pathname === "/fail") {
    response.writeHead(500).end("failed");
    return;
  }
  const queries = readCount(url.searchParams.get("queries"), 0, 100);
  const size = readCount(url.searchParams.get("bytes"), 10, 65_536);
  const run = async () => {
    for (let index = 0; index < queries; index += 1) await pool.query("select $1::int as n", [index]);
  };
  run().then(
    () => {
      response.setHeader("x-cookie", request.headers.cookie ?? "");
      response.writeHead(200, { "content-type": "text/html" }).end("x".repeat(size));
    },
    (error) => {
      console.error(error);
      response.writeHead(500).end();
    },
  );
});

server.listen(Number(process.env.PORT), "127.0.0.1");
