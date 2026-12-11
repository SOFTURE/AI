// A slow, far-away network link in front of an upload route, for tests: a local HTTP server that adds a round trip
// to every request, reads each request body no faster than a set rate (TCP back-pressure slows the real sender, as a
// thin phone link does), answers `502` and closes the connection when a body is not in after the read timeout (as a
// reverse proxy with a read timeout does), can cut chosen PUTs halfway through their body (a dropped link), and can
// take chosen PUTs whole and never answer them (a request a suspended phone page left in flight, which never settles).
// Everything that arrives whole is handed to the route as a `Request`, with the origin the route expects.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface SlowLinkOptions {
  /** The route behind the link, e.g. `(request) => serveUpload(ctx, request)`. */
  readonly handle: (request: Request) => Promise<Response>;
  /** Milliseconds of each round trip: half before the route sees a request, half before its answer leaves. 0 by default. */
  readonly roundTripMs?: number;
  /** Bytes per second each request body is read at; unlimited by default. */
  readonly bytesPerSecond?: number;
  /**
   * Bytes per second the whole link carries, shared by every body in flight (a thin uplink: two requests at once each
   * get half); unlimited by default.
   */
  readonly linkBytesPerSecond?: number;
  /** Milliseconds a request body may take to arrive; past that it is answered `502` and its connection closed. None by default. */
  readonly readTimeoutMs?: number;
  /** PUTs (counted from 1 in arrival order) whose connection is cut after half their body. */
  readonly dropPuts?: readonly number[];
  /** PUTs (counted from 1 in arrival order) read whole and never answered: the connection stays open until the sender gives up. */
  readonly stallPuts?: readonly number[];
}

export interface SlowLinkStats {
  /** PUTs that reached the link, cut or not. */
  readonly puts: number;
  /** PUTs answered `502` because their body was not in within the read timeout. */
  readonly timedOut: number;
  /** PUTs whose connection the link cut halfway (`dropPuts`). */
  readonly dropped: number;
  /** PUTs the sender gave up on before their body was in (an abort). */
  readonly abandoned: number;
  /** PUTs the link read whole and left unanswered (`stallPuts`); the route never saw them. */
  readonly stalled: number;
  /** The most requests the link carried at the same time. */
  readonly mostInFlight: number;
}

export interface SlowLink {
  /** `url` with its origin replaced by the link's, so a sender reaches the route through the link. */
  through(url: string): string;
  readonly stats: SlowLinkStats;
  close(): Promise<void>;
}

/** Starts a slow link on a free local port; `close` it after the test. */
export async function startSlowLink(options: SlowLinkOptions): Promise<SlowLink> {
  const halfTripMs = (options.roundTripMs ?? 0) / 2;
  const drops = new Set(options.dropPuts ?? []);
  const stalls = new Set(options.stallPuts ?? []);
  const stats = { puts: 0, timedOut: 0, dropped: 0, abandoned: 0, stalled: 0, mostInFlight: 0 };
  const origins = new Map<string, string>();
  let inFlight = 0;
  // When the shared link is free again: each piece read takes its turn on it.
  let linkFreeAt = 0;
  const linkRate = options.linkBytesPerSecond ?? Number.POSITIVE_INFINITY;
  const takeLink = (bytes: number): number => {
    linkFreeAt = Math.max(linkFreeAt, Date.now()) + (bytes / linkRate) * 1000;
    return linkFreeAt;
  };

  async function serve(incoming: IncomingMessage, outgoing: ServerResponse): Promise<void> {
    // Kept here: node detaches `incoming.socket` once the exchange ends.
    const socket = incoming.socket;
    inFlight += 1;
    stats.mostInFlight = Math.max(stats.mostInFlight, inFlight);
    try {
      await sleep(halfTripMs);
      const isPut = incoming.method === "PUT";
      const putNumber = isPut ? (stats.puts += 1) : 0;
      const body = await readBody(incoming, {
        bytesPerSecond: options.bytesPerSecond ?? Number.POSITIVE_INFINITY,
        readTimeoutMs: options.readTimeoutMs ?? Number.POSITIVE_INFINITY,
        takeLink,
        dropAt: drops.has(putNumber) ? Number(incoming.headers["content-length"] ?? 0) / 2 : null,
      });
      if (body.kind === "dropped") {
        stats.dropped += 1;
        socket.destroy();
        return;
      }
      if (body.kind === "abandoned") {
        stats.abandoned += 1;
        return;
      }
      if (body.kind === "timed_out") {
        stats.timedOut += 1;
        outgoing.writeHead(502, { connection: "close" }).end(() => socket.destroy());
        return;
      }
      if (stalls.has(putNumber)) {
        stats.stalled += 1;
        // No answer ever leaves: the exchange ends only when the sender (or `close`) drops the connection.
        if (!socket.destroyed) await new Promise((resolve) => socket.once("close", resolve));
        return;
      }
      const response = await options.handle(toRequest(incoming, body.bytes, origins));
      await sleep(halfTripMs);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } finally {
      inFlight -= 1;
    }
  }

  const server = createServer((incoming, outgoing) => {
    serve(incoming, outgoing).catch((error: unknown) => {
      outgoing.destroy(error instanceof Error ? error : new Error(String(error)));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const linkOrigin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;

  return {
    through(url) {
      const target = new URL(url);
      const path = `${target.pathname}${target.search}`;
      origins.set(path, target.origin);
      return `${linkOrigin}${path}`;
    },
    stats,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections();
        server.close((error) => (error === undefined ? resolve() : reject(error)));
      }),
  };
}

type BodyResult =
  | { readonly kind: "whole"; readonly bytes: Buffer }
  | { readonly kind: "timed_out" }
  | { readonly kind: "dropped" }
  | { readonly kind: "abandoned" };

interface ReadBodyOptions {
  readonly bytesPerSecond: number;
  readonly readTimeoutMs: number;
  /** Books `bytes` on the shared link and answers when they have crossed it. */
  readonly takeLink: (bytes: number) => number;
  readonly dropAt: number | null;
}

async function readBody(incoming: IncomingMessage, options: ReadBodyOptions): Promise<BodyResult> {
  const startedAt = Date.now();
  const deadline = startedAt + options.readTimeoutMs;
  const parts: Buffer[] = [];
  let received = 0;
  try {
    for await (const part of incoming) {
      const piece = part as Buffer;
      parts.push(piece);
      received += piece.length;
      if (options.dropAt !== null && received >= options.dropAt) return { kind: "dropped" };
      // Hold the next read until the rate (and the shared link) allows it: the unread bytes push back on the sender.
      const dueAt = Math.max(startedAt + (received / options.bytesPerSecond) * 1000, options.takeLink(piece.length));
      if (dueAt > deadline) {
        await sleep(deadline - Date.now());
        return { kind: "timed_out" };
      }
      await sleep(dueAt - Date.now());
    }
  } catch {
    return { kind: "abandoned" };
  }
  if (!incoming.complete) return { kind: "abandoned" };
  if (Date.now() > deadline) return { kind: "timed_out" };
  return { kind: "whole", bytes: Buffer.concat(parts) };
}

function toRequest(incoming: IncomingMessage, body: Buffer, origins: ReadonlyMap<string, string>): Request {
  const path = incoming.url ?? "/";
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (value === undefined || name === "host" || name === "connection" || name === "content-length") continue;
    headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  const hasBody = incoming.method !== "GET" && incoming.method !== "HEAD";
  return new Request(`${origins.get(path) ?? "http://localhost"}${path}`, {
    method: incoming.method ?? "GET",
    headers,
    body: hasBody ? new Uint8Array(body) : null,
  });
}

function sleep(ms: number): Promise<void> {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}
