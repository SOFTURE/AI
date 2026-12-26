import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ok } from "@softure-ai/core";
import { defineCrawlSources, type CrawlSource } from "@softure-ai/crawler";
import { checkBrowserUrl, createPlaywrightFetcher, scrollLikePerson, startGuardedProxy, type GuardedProxy, type PlaywrightFetcherSeam } from "@softure-ai/crawler/browser";
import { loopbackHttpSeam, startFixtureServer, type FixtureServer } from "@softure-ai/crawler/testing";
import { chromium } from "playwright";
import { afterEach, describe, expect, it } from "vitest";

/**
 * The Chromium the browser test drives: `PLAYWRIGHT_CHROMIUM_PATH` (CI sets it to the runner's Chrome) or Playwright's
 * own build. Without either the test skips; a configured path that does not exist fails it.
 */
const CHROMIUM_PATH = process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined;
const hasChromium = CHROMIUM_PATH !== undefined || existsSync(chromium.executablePath());

const PAGE = `<!doctype html><html><body>
<img src="/photo.png" alt="">
<ul id="list"></ul>
<script>
  document.getElementById("list").innerHTML = "<li>Hair clinic</li><li>Barber</li>";
</script>
</body></html>`;

describe("scrollLikePerson", () => {
  it("turns the wheel the asked number of times with pauses around the delay", async () => {
    const wheel: number[] = [];
    const waits: number[] = [];
    const page = {
      mouse: {
        wheel: (_x: number, y: number) => {
          wheel.push(y);
          return Promise.resolve();
        },
      },
      waitForTimeout: (ms: number) => {
        waits.push(ms);
        return Promise.resolve();
      },
    };

    await scrollLikePerson(page, { steps: 3, delayMs: 1000, random: () => 0.5 });

    expect(wheel).toEqual([600, 600, 600]);
    expect(waits).toEqual([1000, 1000, 1000]);
  });
});

/**
 * Names resolved by the tests: `public.test` is the fixture server on loopback, allowed; `internal.test` stands for a
 * private address (never connected to, so no such host has to exist).
 */
const namedHostsSeam: PlaywrightFetcherSeam = {
  isAllowedAddress: (address) => address === "127.0.0.1",
  resolveHost: (hostname, _family, callback) => {
    const addresses: Record<string, string> = { "public.test": "127.0.0.1", "internal.test": "10.0.0.1" };
    const address = addresses[hostname];
    if (address === undefined) callback(new Error(`no address for ${hostname}`), []);
    else callback(null, [{ address, family: 4 }]);
  },
};

/** Sends `CONNECT target` and then a GET through the tunnel; answers the raw text the client read. */
async function tunnelGet(proxy: GuardedProxy, target: string): Promise<string> {
  const { port } = new URL(proxy.url);
  const socket = connect({ host: "127.0.0.1", port: Number(port) });
  const chunks: Buffer[] = [];
  socket.on("data", (chunk: Buffer) => {
    chunks.push(chunk);
    if (Buffer.concat(chunks).toString().includes("200 Connection Established\r\n\r\n") && chunks.length === 1) {
      socket.write(`GET /list HTTP/1.1\r\nhost: ${target}\r\nconnection: close\r\n\r\n`);
    }
  });
  socket.write(`CONNECT ${target} HTTP/1.1\r\nhost: ${target}\r\n\r\n`);
  await new Promise<void>((resolve) => socket.on("close", () => resolve()));
  return Buffer.concat(chunks).toString();
}

describe("the browser's address guard", () => {
  let server: FixtureServer | undefined;
  let proxy: GuardedProxy | undefined;
  afterEach(async () => {
    await proxy?.close();
    await server?.close();
    proxy = undefined;
    server = undefined;
  });

  it("allows a public host on an allowed port and refuses private hosts, address literals and other ports", async () => {
    const guard = { allowedPorts: [80, 443], ...namedHostsSeam };

    expect(await checkBrowserUrl("https://public.test/page", guard)).toBe("allowed");
    expect(await checkBrowserUrl("https://internal.test/page", guard)).toBe("blocked");
    expect(await checkBrowserUrl("http://169.254.169.254/latest/meta-data/", guard)).toBe("blocked");
    expect(await checkBrowserUrl("http://[::1]/", guard)).toBe("blocked");
    expect(await checkBrowserUrl("https://public.test:8443/page", guard)).toBe("blocked");
    expect(await checkBrowserUrl("https://user:secret@public.test/page", guard)).toBe("blocked");
    expect(await checkBrowserUrl("file:///etc/passwd", guard)).toBe("blocked");
    expect(await checkBrowserUrl("https://nowhere.test/page", guard)).toBe("unresolved");
  });

  it("refuses loopback without a seam", async () => {
    expect(await checkBrowserUrl("http://127.0.0.1/", { allowedPorts: [80] })).toBe("blocked");
    expect(await checkBrowserUrl("http://localhost/", { allowedPorts: [80] })).toBe("blocked");
  });

  it("tunnels to a public host and refuses a tunnel to a private one before connecting", async () => {
    server = await startFixtureServer({ "/list": { body: "<li>Barber</li>" } });
    proxy = await startGuardedProxy({ allowedPorts: [server.port], ...namedHostsSeam });

    const allowed = await tunnelGet(proxy, `public.test:${String(server.port)}`);
    const refused = await tunnelGet(proxy, `internal.test:${String(server.port)}`);
    const otherPort = await tunnelGet(proxy, "public.test:22");

    expect(allowed).toContain("<li>Barber</li>");
    expect(refused).toBe("HTTP/1.1 403 Forbidden\r\nconnection: close\r\n\r\n");
    expect(otherPort).toBe("HTTP/1.1 403 Forbidden\r\nconnection: close\r\n\r\n");
    expect(server.requests).toEqual(["/list"]);
  });
});

describe.skipIf(!hasChromium)("createPlaywrightFetcher", () => {
  let server: FixtureServer | undefined;
  let profiles: string | undefined;
  afterEach(async () => {
    await server?.close();
    if (profiles !== undefined) rmSync(profiles, { recursive: true, force: true });
    server = undefined;
    profiles = undefined;
  });

  it("renders a local page with its scripts, follows a redirect and skips blocked resources", async () => {
    server = await startFixtureServer({ "/start": { redirect: "/list" }, "/list": { body: PAGE }, "/photo.png": { body: "png", contentType: "image/png" } });
    profiles = mkdtempSync(join(tmpdir(), "crawler-profiles-"));
    const sources = defineCrawlSources({ maps: { fetcher: "browser", browser: { blockResources: ["image"], scroll: { steps: 2, delayMs: 10 } }, parse: () => ok(null) } });
    const source = sources.maps;
    if (source === undefined) throw new Error("source missing");
    const fetcher = createPlaywrightFetcher(
      { profilesDir: profiles, allowedPorts: [server.port], ...(CHROMIUM_PATH === undefined ? {} : { executablePath: CHROMIUM_PATH }) },
      loopbackHttpSeam,
    );

    try {
      const outcome = await fetcher.fetch({ url: `${server.origin}/start`, source, userAgent: "test-crawler", timeoutMs: 20_000, signal: new AbortController().signal });

      expect(outcome.kind).toBe("page");
      if (outcome.kind !== "page") return;
      expect(outcome.status).toBe(200);
      expect(outcome.finalUrl).toBe(`${server.origin}/list`);
      expect(outcome.html).toContain("<li>Hair clinic</li><li>Barber</li>");
      expect(server.requests).toEqual(["/start", "/list"]);
      expect(existsSync(join(profiles, "maps"))).toBe(true);
    } finally {
      await fetcher.close();
    }
  }, 60_000);

  // `load`: the navigation waits for every image, so a subresource the guard let through has reached the server.
  const openFetcher = (fixture: FixtureServer, seam?: PlaywrightFetcherSeam) => {
    profiles = mkdtempSync(join(tmpdir(), "crawler-profiles-"));
    return createPlaywrightFetcher(
      { profilesDir: profiles, allowedPorts: [fixture.port], waitUntil: "load", ...(CHROMIUM_PATH === undefined ? {} : { executablePath: CHROMIUM_PATH }) },
      seam,
    );
  };
  const plainSource = (): CrawlSource => {
    const source = defineCrawlSources({ plain: { fetcher: "browser", browser: { blockResources: [] }, parse: () => ok(null) } }).plain;
    if (source === undefined) throw new Error("source missing");
    return source;
  };
  const fetchOnce = (fetcher: ReturnType<typeof createPlaywrightFetcher>, url: string) =>
    fetcher.fetch({ url, source: plainSource(), userAgent: "test-crawler", timeoutMs: 20_000, signal: new AbortController().signal });

  it("refuses a loopback page by default without sending it a request", async () => {
    server = await startFixtureServer({ "/list": { body: PAGE } });
    const fetcher = openFetcher(server);

    try {
      const outcome = await fetchOnce(fetcher, `${server.origin}/list`);

      expect(outcome).toEqual({ kind: "failed", error: "crawler.invalid_url", isTransient: false });
      expect(server.requests).toEqual([]);
    } finally {
      await fetcher.close();
    }
  }, 60_000);

  it("refuses a redirect to a private host or an address literal as an invalid URL", async () => {
    server = await startFixtureServer();
    const port = String(server.port);
    server.setRoute("/to-internal", { redirect: `http://internal.test:${port}/secret` });
    server.setRoute("/to-metadata", { redirect: `http://169.254.169.254:${port}/latest/meta-data/` });
    server.setRoute("/secret", { body: "secret" });
    const fetcher = openFetcher(server, namedHostsSeam);

    try {
      const toInternal = await fetchOnce(fetcher, `http://public.test:${port}/to-internal`);
      const toMetadata = await fetchOnce(fetcher, `http://public.test:${port}/to-metadata`);

      expect(toInternal).toEqual({ kind: "failed", error: "crawler.invalid_url", isTransient: false });
      expect(toMetadata).toEqual({ kind: "failed", error: "crawler.invalid_url", isTransient: false });
      expect(server.requests).toEqual(["/to-internal", "/to-metadata"]);
    } finally {
      await fetcher.close();
    }
  }, 60_000);

  it("loads a public page but none of its subresources on a private host", async () => {
    server = await startFixtureServer();
    const port = String(server.port);
    server.setRoute("/page", {
      body: `<!doctype html><html><body><img src="http://internal.test:${port}/pixel.png" alt=""><img src="https://internal.test:${port}/tls.png" alt=""><img src="http://public.test:${port}/photo.png" alt=""><p>Barber</p></body></html>`,
    });
    server.setRoute("/photo.png", { body: "png", contentType: "image/png" });
    server.setRoute("/pixel.png", { body: "png", contentType: "image/png" });
    const fetcher = openFetcher(server, namedHostsSeam);

    try {
      const outcome = await fetchOnce(fetcher, `http://public.test:${port}/page`);

      expect(outcome.kind).toBe("page");
      if (outcome.kind !== "page") return;
      expect(outcome.html).toContain("<p>Barber</p>");
      // Chromium asks the page's own origin for a favicon too, unblockable like an image.
      expect(server.requests.filter((path) => path !== "/favicon.ico").sort()).toEqual(["/page", "/photo.png"]);
    } finally {
      await fetcher.close();
    }
  }, 60_000);
});
