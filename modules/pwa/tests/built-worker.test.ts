// The worker runs from its function's text, so the text tsc emits for the package must run on its own: no import, no
// helper outside the function's body. The file is compiled as the build compiles it and its source evaluated.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { runInThisContext } from "node:vm";

import type { ServiceWorkerConfig, WorkerScope } from "@softure-ai/pwa/worker";
import ts from "typescript";
import { afterAll, describe, expect, it } from "vitest";

import { answer, FakeWorkerScope, navigation, ORIGIN } from "@softure-ai/pwa/testing";

const SOURCE = new URL("../src/worker/service-worker.ts", import.meta.url);
const outDir = mkdtempSync(join(tmpdir(), "softure-pwa-worker-"));

async function loadBuiltWorker(): Promise<(scope: WorkerScope, config: ServiceWorkerConfig) => void> {
  const configPath = ts.findConfigFile(new URL("..", import.meta.url).pathname, (path) => ts.sys.fileExists(path), "tsconfig.build.json");
  if (configPath === undefined) throw new Error("no tsconfig.build.json for the pwa package");
  const { config } = ts.readConfigFile(configPath, (path) => ts.sys.readFile(path)) as { config: unknown };
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, join(configPath, ".."));
  const output = ts.transpileModule(readFileSync(SOURCE, "utf8"), { compilerOptions: { ...options, sourceMap: false } });
  const file = join(outDir, "service-worker.mjs");
  writeFileSync(file, output.outputText);
  const built = (await import(pathToFileURL(file).href)) as { serviceWorker: (scope: WorkerScope, config: ServiceWorkerConfig) => void };
  return built.serviceWorker;
}

describe("the built worker", () => {
  afterAll(() => rmSync(outDir, { recursive: true, force: true }));

  it("runs from its own text, as /sw.js runs it", async () => {
    const serviceWorker = await loadBuiltWorker();
    const config: ServiceWorkerConfig = {
      app: "fire",
      build: "b1",
      offlinePath: "/offline",
      excludedPrefixes: ["/sw.js"],
      staticPrefixes: ["/_next/static/"],
      assetPrefixes: ["/_next/static/"],
      // The lazy chunks and the instant opening of the installed app run from the text too (pwa-instant-reopen).
      keepLazyChunks: true,
      openInstalledAppFromKeptPage: true,
      navigationTimeoutMs: 20,
      navigationMaxWaitMs: 80,
      assetTimeoutMs: 40,
      // The start page kept at install runs from the text too (#924).
      startPath: "/tasks",
      maxPages: 60,
      // The extra origin's key rule and strategy run from the text too (#920).
      extraOrigins: [
        {
          origin: "https://tiles.example.com",
          pathPrefixes: ["/planet/"],
          pathPattern: "\\.pbf$",
          cache: "map",
          maxEntries: null,
          strategy: { kind: "network-first", timeoutMs: 20 },
          cacheKey: { pattern: "^/planet/[^/]+/", replacement: "/planet/" },
          store: true,
        },
      ],
      // The kept files run from the text too (MR-344 of an adopting app, #1255).
      keptFiles: { cache: "documents", pathPrefixes: ["/api/documents/"] },
    };
    const scope = new FakeWorkerScope();
    scope.route("/offline", answer('<html><script src="/_next/static/chunks/main.js"></script>offline</html>'));
    scope.route("/_next/static/chunks/main.js", answer('load("static/chunks/lazy.js")', { contentType: "text/javascript" }));
    scope.route("/_next/static/chunks/lazy.js", answer("/* lazy */", { contentType: "text/javascript" }));
    scope.route("/tasks", answer("<p>tasks</p>"));

    // A fresh script from the text alone: anything it reached outside its body would be undefined here.
    const run = runInThisContext(`(function (self, config) { (${serviceWorker.toString()})(self, config); })`) as (
      self: WorkerScope,
      workerConfig: ServiceWorkerConfig,
    ) => void;
    run(scope.asScope(), config);
    await scope.dispatchLifecycle("install");
    expect(scope.caches.get("fire-pages-b1").getPaths()).toEqual(["/tasks"]);
    expect(scope.caches.get("fire-shell-b1").getPaths()).toContain("/_next/static/chunks/lazy.js");
    const dispatched = scope.dispatchFetch(navigation("/tasks"));

    expect(await (await dispatched.response)?.text()).toBe("<p>tasks</p>");
    await dispatched.settled();
    expect(scope.caches.get("fire-pages-b1").getPaths()).toEqual(["/tasks"]);

    scope.route("https://tiles.example.com/planet/b7/1/2/3.pbf", answer("tile", { type: "cors" }));
    expect(await (await scope.dispatchFetch(new Request("https://tiles.example.com/planet/b7/1/2/3.pbf")).response)?.text()).toBe("tile");
    expect(scope.caches.get("fire-map").getPaths()).toEqual(["https://tiles.example.com/planet/1/2/3.pbf"]);

    expect(scope.dispatchFetch(new Request(`${ORIGIN}/tasks?_rsc=1`)).response).toBeNull();
    await scope.dispatchMessage({ type: "installed-app" });
    scope.route("/tasks", () => new Promise(() => undefined));
    const opened = await scope.dispatchFetch(navigation("/tasks")).response;
    expect(await opened?.text()).toBe("<p>tasks</p>");
    expect(opened?.headers.get("server-timing")).toBe("kept-page");

    await (await scope.caches.open("fire-documents")).put("/api/documents/d1", answer("%PDF kept", { contentType: "application/pdf" }));
    expect(await (await scope.dispatchFetch(new Request(`${ORIGIN}/api/documents/d1`)).response)?.text()).toBe("%PDF kept");
  });
});
