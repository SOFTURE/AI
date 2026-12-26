import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { benchBrowser, type BenchContext, type BrowserSectionOptions } from "@softure-ai/testing/bench";
import { CHROMIUM_PATH, hasChromium } from "./chromium.js";

// The screen marks itself busy until its script finishes, so "drawn" has to wait for it.
const SCRIPT = 'document.body.setAttribute("aria-busy", "true"); setTimeout(() => document.body.removeAttribute("aria-busy"), 30);';
const STYLE = "body { font-family: sans-serif; margin: 0; }";
const PAGES: Readonly<Record<string, string>> = {
  "/": '<!doctype html><title>Start</title><a href="/screen?tab=1">Screen</a><a href="/missing-link-target">Other</a>',
  "/menu": '<!doctype html><title>Menu</title><details><summary id="menu">Menu</summary><nav><a href="/screen?tab=1">Screen</a></nav></details>',
  "/screen": '<!doctype html><title>Screen</title><link rel="stylesheet" href="/app.css"><body><h1>Screen</h1><script src="/app.js"></script></body>',
};

let server: Server;
let baseURL: string;
const cookies: string[] = [];

beforeAll(async () => {
  server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    cookies.push(request.headers.cookie ?? "");
    // A strict policy: no inline script, no evaluated strings.
    response.setHeader("content-security-policy", "default-src 'self'");
    // A length, not chunks: the transferred bytes are then exactly the bodies.
    const send = (type: string, body: string): void => void response.writeHead(200, { "content-type": type, "content-length": Buffer.byteLength(body) }).end(body);
    if (url.pathname === "/app.js") return send("text/javascript", SCRIPT);
    if (url.pathname === "/app.css") return send("text/css", STYLE);
    const page = PAGES[url.pathname];
    if (page === undefined) return void response.writeHead(404).end("missing");
    response.writeHead(200, { "content-type": "text/html" }).end(page);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseURL = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

function context(runs: number): BenchContext {
  return {
    options: { only: [], runs, reportOnly: false, json: false, build: false, port: 0 },
    client: { baseURL, request: () => Promise.reject(new Error("the browser section sends no client requests")) },
    readStatements: undefined,
    now: () => performance.now(),
    includes: () => true,
  };
}

function section(options: Partial<BrowserSectionOptions<"browser">> = {}) {
  return benchBrowser({
    section: "browser",
    device: "desktop",
    scenarios: [{ name: "screen", path: "/screen?tab=1" }],
    executablePath: CHROMIUM_PATH,
    ...options,
  });
}

describe.skipIf(!hasChromium)("benchBrowser (#2072)", () => {
  it("measures the full load and the tap to the drawn screen under a strict CSP, with the script and style bytes", async () => {
    let touches = 0;
    const measurements = await section({ cookie: "session=a; theme=dark", touch: () => void (touches += 1) }).run(context(2));
    expect(measurements).toHaveLength(1);
    const [screen] = measurements;
    expect([screen?.section, screen?.name, screen?.bytes]).toEqual(["browser", "screen", SCRIPT.length + STYLE.length]);
    expect([screen?.coldMs?.samples, screen?.warmMs?.samples]).toEqual([2, 2]);
    // The busy flag holds the screen for 30 ms after its script runs.
    expect(screen?.coldMs?.min).toBeGreaterThanOrEqual(30);
    expect(screen?.warmMs?.min).toBeGreaterThanOrEqual(30);
    expect(touches).toBe(2);
    expect(cookies.at(-1)).toBe("session=a; theme=dark");
  });

  it("opens the phone's menu sheet before the tap on a link inside it (#2084)", async () => {
    const [screen] = await section({ device: "phone", cpuSlowdown: 1, startPath: "/menu", menu: "#menu" }).run(context(1));
    expect([screen?.name, screen?.warmMs?.samples]).toEqual(["screen", 1]);
  });

  it("fails naming a menu button the start screen does not have (#2084)", async () => {
    await expect(
      section({ startPath: "/menu", scenarios: [{ name: "screen", path: "/screen?tab=1", menu: "#missing" }] }).run(context(1)),
    ).rejects.toThrow("browser screen: /menu has no menu button #missing.");
  });

  it("taps on a phone with the processor slowed", async () => {
    const [screen] = await section({ device: "phone", cpuSlowdown: 2 }).run(context(1));
    expect([screen?.bytes, screen?.coldMs?.samples, screen?.warmMs?.samples]).toEqual([SCRIPT.length + STYLE.length, 1, 1]);
  });

  it("fails naming the scenario when the start screen has no link to it", async () => {
    await expect(section({ scenarios: [{ name: "screen", path: "/screen", link: "a.absent" }] }).run(context(1))).rejects.toThrow(
      "browser screen: / has no link a.absent.",
    );
  });

  it("fails naming the screen when the server answers an error", async () => {
    await expect(section({ scenarios: [{ name: "gone", path: "/gone" }] }).run(context(1))).rejects.toThrow("browser gone: the server answered 404.");
  });
});

describe("benchBrowser without a server origin", () => {
  it("fails before it launches a browser", async () => {
    const run = section().run({ ...context(1), client: { request: () => Promise.reject(new Error("unused")) } });
    await expect(run).rejects.toThrow("browser: the benchmarked server has no baseURL for the browser.");
  });
});
