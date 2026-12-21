// A Google Photos Picker in memory, answered over `fetch` (or `handle` behind a local HTTP server, `serve`): the
// sessions API (create, get, delete), the paged `mediaItems` listing and each item's bytes at its base URL with `=d` or
// `=dv`, answered only to the one bearer token it knows. The picking itself is a call (`pick`) or, when served, a small
// page at the session's `pickerUri` whose form picks the ticked items, so an end-to-end test can pick in a browser.
// Base URLs can be made stale (`expireBaseUrls`), a video's processing set, and any operation made to fail.
import { once } from "node:events";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface FakePhotosPickerOptions {
  /** The only access token the fake accepts (unless `isAccessTokenValid` decides). */
  readonly accessToken: string;
  /** Decides which bearer tokens the fake accepts, e.g. those an OAuth fake issued; only `accessToken` by default. */
  readonly isAccessTokenValid?: (token: string) => boolean;
  /** The origin its URLs name before `serve` gives it one; `https://photos.fake.test` by default. */
  readonly origin?: string;
  /** The `pollInterval` it answers, in seconds; 1 by default. */
  readonly pollIntervalSeconds?: number;
  /** How long a session lives, in milliseconds from its creation; 30 minutes by default. */
  readonly sessionTtlMs?: number;
  /** The clock of the sessions' expiry; `Date.now` by default. */
  readonly now?: () => number;
  /** Items per listing page; 100 by default. */
  readonly pageSize?: number;
}

export interface FakePhotosItemInput {
  readonly id: string;
  readonly type: "PHOTO" | "VIDEO";
  readonly filename: string;
  readonly mimeType: string;
  /** The bytes its base URL serves. */
  readonly content: string | Uint8Array;
  /** The type the download answers; `mimeType` by default. */
  readonly servedType?: string;
  readonly createTime?: string;
  readonly width?: number;
  readonly height?: number;
  readonly fps?: number;
  /** A video's processing; `READY` by default. */
  readonly processingStatus?: "READY" | "PROCESSING" | "FAILED";
}

export type FakePhotosOperation = "create" | "get" | "delete" | "list" | "download";

export interface FakePhotosPicker {
  readonly fetch: (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
  /** Answers one request (for an HTTP server that hands its requests over). */
  readonly handle: (request: Request) => Promise<Response>;
  /** The API root to hand a client: `<origin>/v1`. */
  readonly apiUrl: () => string;
  /** Starts a loopback HTTP server that answers through `handle`; the fake's URLs then name its origin. */
  serve(): Promise<{ readonly origin: string; close(): Promise<void> }>;
  /** Adds an item the user can pick. */
  addItem(item: FakePhotosItemInput): void;
  /** The user picks these items in the session (in this order) and finishes: `mediaItemsSet` turns true. */
  pick(sessionId: string, itemIds: readonly string[]): void;
  /** Changes a video's processing on Google's side. */
  setProcessing(itemId: string, status: "READY" | "PROCESSING" | "FAILED"): void;
  /** Every base URL handed out so far answers 403 from now on; a new listing gives fresh ones. */
  expireBaseUrls(): void;
  /** Answers every following request of `operation` with this status until cleared with null. */
  fail(operation: FakePhotosOperation, status: number | null): void;
  /** The ids of the sessions created, oldest first. */
  readonly sessionIds: () => readonly string[];
  /** Whether the session still exists (not deleted). */
  hasSession(sessionId: string): boolean;
  readonly calls: Readonly<Record<FakePhotosOperation, number>>;
}

interface FakeSession {
  readonly id: string;
  readonly createdAt: number;
  picked: string[] | null;
}

const DEFAULT_ORIGIN = "https://photos.fake.test";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function googleError(status: number, state: string): Response {
  return json(status, { error: { code: status, message: state, status: state } });
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${String(char.charCodeAt(0))};`);
}

/** A fake Google Photos Picker for tests: hand `fetch` and `apiUrl()` to the client, or `serve()` it for a browser. */
export function createFakePhotosPicker(options: FakePhotosPickerOptions): FakePhotosPicker {
  const items = new Map<string, FakePhotosItemInput & { processingStatus: "READY" | "PROCESSING" | "FAILED" }>();
  const sessions = new Map<string, FakeSession>();
  const created: string[] = [];
  const failures = new Map<FakePhotosOperation, number>();
  const calls: Record<FakePhotosOperation, number> = { create: 0, get: 0, delete: 0, list: 0, download: 0 };
  const now = options.now ?? Date.now;
  const ttlMs = options.sessionTtlMs ?? 30 * 60_000;
  const pageSize = options.pageSize ?? 100;
  let origin = options.origin ?? DEFAULT_ORIGIN;
  let generation = 0;
  let counter = 0;

  function isAuthorized(request: Request): boolean {
    const header = request.headers.get("authorization") ?? "";
    if (!header.startsWith("Bearer ")) return false;
    const token = header.slice("Bearer ".length);
    return options.isAccessTokenValid === undefined ? token === options.accessToken : options.isAccessTokenValid(token);
  }

  function findLiveSession(id: string): FakeSession | null {
    const session = sessions.get(id);
    if (session === undefined || now() >= session.createdAt + ttlMs) return null;
    return session;
  }

  function describeSession(session: FakeSession): unknown {
    return {
      id: session.id,
      // Google leaves the page out once the user finished picking.
      ...(session.picked === null ? { pickerUri: `${origin}/pick/${session.id}` } : {}),
      mediaItemsSet: session.picked !== null,
      expireTime: new Date(session.createdAt + ttlMs).toISOString(),
      pollingConfig: { pollInterval: `${String(options.pollIntervalSeconds ?? 1)}s`, timeoutIn: `${String(Math.max(0, Math.round((session.createdAt + ttlMs - now()) / 1000)))}s` },
    };
  }

  function describeItem(id: string): unknown {
    const item = items.get(id);
    if (item === undefined) return null;
    return {
      id: item.id,
      type: item.type,
      ...(item.createTime === undefined ? {} : { createTime: item.createTime }),
      mediaFile: {
        baseUrl: `${origin}/media/${String(generation)}/${encodeURIComponent(item.id)}`,
        mimeType: item.mimeType,
        filename: item.filename,
        mediaFileMetadata: {
          ...(item.width === undefined ? {} : { width: item.width }),
          ...(item.height === undefined ? {} : { height: item.height }),
          ...(item.type === "VIDEO" ? { videoMetadata: { ...(item.fps === undefined ? {} : { fps: item.fps }), processingStatus: item.processingStatus } } : {}),
        },
      },
    };
  }

  function count(operation: FakePhotosOperation): Response | null {
    calls[operation] += 1;
    const status = failures.get(operation);
    return status === undefined ? null : googleError(status, "INTERNAL");
  }

  function list(request: Request, url: URL): Response {
    const failed = count("list");
    if (failed !== null) return failed;
    if (!isAuthorized(request)) return googleError(401, "UNAUTHENTICATED");
    const session = findLiveSession(url.searchParams.get("sessionId") ?? "");
    if (session === null) return googleError(404, "NOT_FOUND");
    if (session.picked === null) return googleError(400, "FAILED_PRECONDITION");
    const start = Number(url.searchParams.get("pageToken") ?? "0");
    const page = session.picked.slice(start, start + pageSize);
    const next = start + pageSize < session.picked.length ? String(start + pageSize) : undefined;
    return json(200, { mediaItems: page.map(describeItem).filter((item) => item !== null), ...(next === undefined ? {} : { nextPageToken: next }) });
  }

  function download(request: Request, path: string): Response {
    const failed = count("download");
    if (failed !== null) return failed;
    if (!isAuthorized(request)) return new Response("unauthorized", { status: 401 });
    const match = /^\/media\/(\d+)\/([^/=]+)=(dv?)$/.exec(path);
    if (match === null) return new Response("not found", { status: 404 });
    const [, gen, rawId, suffix] = match as unknown as [string, string, string, string];
    if (Number(gen) !== generation) return new Response("forbidden", { status: 403 });
    const item = items.get(decodeURIComponent(rawId));
    if (item === undefined) return new Response("not found", { status: 404 });
    const isVideoSuffix = suffix === "dv";
    if (isVideoSuffix !== (item.type === "VIDEO")) return new Response("wrong suffix", { status: 400 });
    if (item.type === "VIDEO" && item.processingStatus !== "READY") return new Response("not ready", { status: 404 });
    const body = typeof item.content === "string" ? new TextEncoder().encode(item.content) : item.content;
    return new Response(new Uint8Array(body), { status: 200, headers: { "content-type": item.servedType ?? item.mimeType, "content-length": String(body.byteLength) } });
  }

  function pickerPage(session: FakeSession, closes: boolean): Response {
    const rows = [...items.values()]
      .map((item) => `<label><input type="checkbox" name="item" value="${escapeHtml(item.id)}"> ${escapeHtml(item.filename)}</label><br>`)
      .join("");
    const html = `<!doctype html><html><head><title>Fake Google Photos</title></head><body><form method="post" action="/pick/${session.id}${closes ? "/autoclose" : ""}">${rows}<button type="submit">Done</button></form></body></html>`;
    return new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
  }

  async function pickPage(request: Request, path: string): Promise<Response> {
    const match = /^\/pick\/([^/]+)(\/autoclose)?$/.exec(path);
    const session = match === null ? null : findLiveSession(match[1] as string);
    if (match === null || session === null) return new Response("not found", { status: 404 });
    if (request.method === "GET") return pickerPage(session, match[2] !== undefined);
    const form = new URLSearchParams(await request.text());
    session.picked = form.getAll("item").filter((id) => items.has(id));
    return new Response("<!doctype html><title>Done</title><p>Done</p>", { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
  }

  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path.startsWith("/pick/")) return pickPage(request, path);
    if (path.startsWith("/media/")) return download(request, path);
    if (path === "/v1/sessions" && request.method === "POST") {
      const failed = count("create");
      if (failed !== null) return failed;
      if (!isAuthorized(request)) return googleError(401, "UNAUTHENTICATED");
      counter += 1;
      const session: FakeSession = { id: `fake-session-${String(counter)}`, createdAt: now(), picked: null };
      sessions.set(session.id, session);
      created.push(session.id);
      return json(200, describeSession(session));
    }
    const sessionMatch = /^\/v1\/sessions\/([^/]+)$/.exec(path);
    if (sessionMatch !== null) {
      const operation: FakePhotosOperation = request.method === "DELETE" ? "delete" : "get";
      const failed = count(operation);
      if (failed !== null) return failed;
      if (!isAuthorized(request)) return googleError(401, "UNAUTHENTICATED");
      const id = decodeURIComponent(sessionMatch[1] as string);
      const session = findLiveSession(id);
      if (session === null) return googleError(404, "NOT_FOUND");
      if (operation === "delete") {
        sessions.delete(id);
        return json(200, {});
      }
      return json(200, describeSession(session));
    }
    if (path === "/v1/mediaItems" && request.method === "GET") return list(request, url);
    return googleError(404, "NOT_FOUND");
  }

  async function fakeFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
    const request = input instanceof Request ? input : new Request(input, init);
    const response = await handle(request);
    // A fetch answers the request's own URL, as a real one does.
    Object.defineProperty(response, "url", { value: request.url });
    return response;
  }

  async function serve(): Promise<{ readonly origin: string; close(): Promise<void> }> {
    const server: Server = createServer((incoming, outgoing) => {
      void forward(incoming, outgoing);
    });
    async function forward(incoming: IncomingMessage, outgoing: ServerResponse): Promise<void> {
      const chunks: Buffer[] = [];
      for await (const chunk of incoming) chunks.push(chunk as Buffer);
      const headers = new Headers();
      for (const [name, value] of Object.entries(incoming.headers)) if (typeof value === "string") headers.set(name, value);
      const method = incoming.method ?? "GET";
      const request = new Request(`${origin}${incoming.url ?? "/"}`, { method, headers, ...(method === "GET" || method === "HEAD" ? {} : { body: Buffer.concat(chunks) }) });
      const response = await handle(request);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    }
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    return {
      origin,
      async close() {
        server.closeAllConnections();
        server.close();
        await once(server, "close");
      },
    };
  }

  return {
    fetch: fakeFetch,
    handle,
    apiUrl: () => `${origin}/v1`,
    serve,
    addItem(item) {
      items.set(item.id, { ...item, processingStatus: item.processingStatus ?? "READY" });
    },
    pick(sessionId, itemIds) {
      const session = sessions.get(sessionId);
      if (session === undefined) throw new Error(`fake photos picker: no session ${sessionId}`);
      session.picked = itemIds.filter((id) => items.has(id));
    },
    setProcessing(itemId, status) {
      const item = items.get(itemId);
      if (item === undefined) throw new Error(`fake photos picker: no item ${itemId}`);
      item.processingStatus = status;
    },
    expireBaseUrls() {
      generation += 1;
    },
    fail(operation, status) {
      if (status === null) failures.delete(operation);
      else failures.set(operation, status);
    },
    sessionIds: () => [...created],
    hasSession: (sessionId) => sessions.has(sessionId),
    calls,
  };
}
