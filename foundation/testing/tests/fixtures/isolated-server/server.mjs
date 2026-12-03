// A stand-in for `next start` in the isolated server tests: listens on PORT and answers with its port and environment.
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { createServer } from "node:http";

if (process.env.EXIT_EARLY) {
  console.error("database migration failed");
  process.exit(3);
}

if (process.env.CHILD_PID_FILE) {
  // A grandchild that ignores SIGTERM, like a worker process the app forks: only the group kill reaches it.
  const child = spawn(process.execPath, ["-e", "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);"], { stdio: "ignore" });
  writeFileSync(process.env.CHILD_PID_FILE, String(child.pid));
}

const startedAt = Date.now();
const startDelay = Number(process.env.START_DELAY_MS ?? 0);

createServer((request, response) => {
  if (Date.now() - startedAt < startDelay) {
    response.writeHead(503).end();
    return;
  }
  if (request.url === "/redirect") {
    response.writeHead(307, { location: "/login" }).end();
    return;
  }
  const body = JSON.stringify({ port: process.env.PORT, marker: process.env.WORKER_MARKER ?? null, extra: process.env.EXTRA ?? null });
  response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(`<pre id="answer">${body}</pre>`);
}).listen(Number(process.env.PORT), "127.0.0.1");
