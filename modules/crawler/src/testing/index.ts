// Test helpers: a fake browser fetcher that answers pages from a map, a local HTTP fixture server, and the seam that
// lets the guarded HTTP fetcher reach it on loopback.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { CrawlFetcher, CrawlFetchOutcome, CrawlFetchRequest } from "../fetcher.js";
import type { CrawlerHttpSeam } from "../server/http-fetcher.js";

/** A page the fake browser answers, or a failure it plays: `timeout` and `crash` are transient, `hang` never answers. */
export type FakeBrowserPage =
  | { readonly status?: number; readonly html: string; readonly finalUrl?: string }
  | { readonly fail: "timeout" | "crash" | "hang" };

export interface FakeBrowserFetcher extends CrawlFetcher {
  /** Every URL asked for, in order. */
  readonly requests: string[];
  /** Replaces the answer for a URL. */
  readonly setPage: (url: string, page: FakeBrowserPage | ((request: CrawlFetchRequest) => FakeBrowserPage)) => void;
  readonly isClosed: () => boolean;
}

/** A browser fetcher without a browser: answers each URL from `pages`; an unknown URL is a 404. */
export function createFakeBrowserFetcher(pages: Readonly<Record<string, FakeBrowserPage | ((request: CrawlFetchRequest) => FakeBrowserPage)>> = {}): FakeBrowserFetcher {
  const answers = new Map(Object.entries(pages));
  const requests: string[] = [];
  let isClosed = false;
  return {
    requests,
    setPage: (url, page) => {
      answers.set(url, page);
    },
    isClosed: () => isClosed,
    close: async () => {
      isClosed = true;
      await Promise.resolve();
    },
    fetch: async (request) => {
      requests.push(request.url);
      const entry = answers.get(request.url);
      const page = typeof entry === "function" ? entry(request) : (entry ?? { status: 404, html: "<h1>Not found</h1>" });
      return play(page, request);
    },
  };
}

async function play(page: FakeBrowserPage, request: CrawlFetchRequest): Promise<CrawlFetchOutcome> {
  if ("fail" in page) {
    if (page.fail === "timeout") return { kind: "failed", error: "crawler.timeout", isTransient: true };
    if (page.fail === "crash") return { kind: "failed", error: "crawler.fetch_failed", isTransient: true };
    // `hang`: never answers; the crawler's hard limit has to end it.
    return new Promise<CrawlFetchOutcome>(() => undefined);
  }
  await Promise.resolve();
  return { kind: "page", status: page.status ?? 200, finalUrl: page.finalUrl ?? request.url, html: page.html };
}

/** What a fixture route answers. */
export interface FixtureRoute {
  readonly status?: number;
  readonly body?: string;
  readonly contentType?: string;
  /** Answers a redirect to this path or URL (302). */
  readonly redirect?: string;
  /** Waits before answering. */
  readonly delayMs?: number;
}

export interface FixtureServer {
  /** `http://127.0.0.1:<port>`. */
  readonly origin: string;
  readonly port: number;
  /** Every path asked for (path and query), in order. */
  readonly requests: string[];
  readonly setRoute: (path: string, route: FixtureRoute) => void;
  readonly close: () => Promise<void>;
}

/** A local HTTP server answering fixed routes on 127.0.0.1; an unknown path is a 404. */
export async function startFixtureServer(routes: Readonly<Record<string, FixtureRoute>> = {}): Promise<FixtureServer> {
  const table = new Map(Object.entries(routes));
  const requests: string[] = [];
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    const path = request.url ?? "/";
    requests.push(path);
    const route = table.get(path) ?? { status: 404, body: "<h1>Not found</h1>" };
    const answer = () => {
      if (route.redirect !== undefined) {
        response.writeHead(302, { location: route.redirect });
        response.end();
        return;
      }
      response.writeHead(route.status ?? 200, { "content-type": route.contentType ?? "text/html; charset=utf-8" });
      response.end(route.body ?? "");
    };
    if (route.delayMs === undefined) answer();
    else setTimeout(answer, route.delayMs);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${String(port)}`,
    port,
    requests,
    setRoute: (path, route) => {
      table.set(path, route);
    },
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => server.close((error) => (error === undefined ? resolve() : reject(error))));
    },
  };
}

/** The HTTP fetcher's seam for a fixture server: loopback addresses allowed. Never in production. */
export const loopbackHttpSeam: CrawlerHttpSeam = { isAllowedAddress: () => true };
