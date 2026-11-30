// A `fetch` for requests to an address someone else chose (a bucket endpoint a user typed, a feed, a webhook target)
// that a client library sends itself: its own headers (a signature), its own body, and the response's body streamed
// back, unlike `sendGuardedRequest`, which answers only a status. Same guard: on Node the address check runs inside
// the socket's lookup, so the address checked is the one connected to (no DNS rebinding window); on Cloudflare
// Workers, whose `node:http` refuses a `lookup`, the host's addresses are checked just before the runtime's `fetch`,
// which leaves from Cloudflare's network and reaches no private network (docs/07-runtime-providers.md).
// Redirects are never followed: a 3xx comes back as it is.
// Namespace imports: the agents are built on Node only, so a runtime whose `node:http` lacks `Agent` still links.
import * as nodeHttp from "node:http";
import type { ClientRequest, IncomingMessage, RequestOptions } from "node:http";
import * as nodeHttps from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { Readable } from "node:stream";
import type { FetchFunction } from "@softure-ai/core";
import { GuardedFetchError } from "./guarded-get.js";
import {
  assertPorts,
  BlockedAddressError,
  checkGuardedUrl,
  GUARDED_REQUEST_DEFAULT_PORTS,
  guardLookup,
  isWorkersRuntime,
  resolveWithDns,
  type ResolveHost,
} from "./guarded-request.js";
import { isPublicAddress } from "./public-address.js";

/** Whether every address of a host is public (`public`), any is not (`private`), or it has none (`unresolved`). */
export type HostReach = "public" | "private" | "unresolved";

export interface GuardedFetchOptions {
  /** Ports the URL may name, explicitly or through its scheme's default. Default: 443. */
  readonly allowedPorts?: readonly number[];
  /** Whether `http:` is sent too. Default: `false`, only `https:`. */
  readonly allowHttp?: boolean;
  /**
   * Hosts the caller has just found public (`findHostReach`). Where the check runs before the request (Workers),
   * they are not resolved again; on Node the socket's lookup checks every connection anyway.
   */
  readonly knownPublicHosts?: Iterable<string>;
  /** How long a host found public is not resolved again where the check runs before the request. Default: 60 000. */
  readonly rememberPublicHostMs?: number;
}

/** Test seam: replace the runtime's pieces, e.g. to reach a fake server on loopback or a recorded `fetch`. */
export interface GuardedFetchSeam {
  /** The `fetch` sent through where the check runs before the request. Default: the runtime's. */
  readonly fetch?: FetchFunction;
  /** The transport where the check runs in the lookup. Default: `node:http`/`node:https`. */
  readonly request?: (url: URL, options: RequestOptions) => ClientRequest;
  readonly isAllowedAddress?: (address: string) => boolean;
  readonly resolveHost?: ResolveHost;
  /** `true`: check inside the socket's lookup (default on Node). `false`: check before the request (default on Workers). */
  readonly pinLookup?: boolean;
  /** The clock for `rememberPublicHostMs`. Default: `Date.now`. */
  readonly now?: () => number;
}

const DEFAULT_REMEMBER_PUBLIC_HOST_MS = 60_000;
/** Statuses whose response has no body by definition. */
const NULL_BODY_STATUSES = new Set([204, 205, 304]);

/**
 * Resolves a host and tells whether every address is public; an IP literal (bracketed IPv6 too) is checked as it is.
 * For a screen that names the reason a typed host is refused, before any request.
 */
export async function findHostReach(
  hostname: string,
  seam: { readonly resolveHost?: ResolveHost; readonly isAllowedAddress?: (address: string) => boolean } = {},
): Promise<HostReach> {
  const isAllowed = seam.isAllowedAddress ?? isPublicAddress;
  const host = hostname.startsWith("[") ? hostname.slice(1, -1) : hostname;
  if (isIP(host) !== 0) return isAllowed(host) ? "public" : "private";
  const resolveHost = seam.resolveHost ?? resolveWithDns;
  const addresses = await new Promise<readonly string[] | null>((resolve) => {
    resolveHost(host, 0, (error, found) => {
      resolve(error === null ? found.map((entry) => entry.address) : null);
    });
  });
  if (addresses === null || addresses.length === 0) return "unresolved";
  return addresses.every((address) => isAllowed(address)) ? "public" : "private";
}

/**
 * A `fetch` that sends a request only to a public address. Rejects, as a fetch does on a network failure, with a
 * `GuardedFetchError` whose `code` is `security.outbound_invalid_url` (a URL that does not parse, carries credentials
 * or is not `https:`, or `http:` with `allowHttp`), `security.outbound_blocked` (a port outside `allowedPorts`, or a
 * host with an address that is not public) or `security.outbound_failed` (a host that does not resolve, any other
 * network or TLS failure); an abort of `init.signal` rejects with the signal's reason. The response streams its body;
 * a redirect is returned, never followed.
 */
export function createGuardedFetch(options: GuardedFetchOptions = {}, seam: GuardedFetchSeam = {}): FetchFunction {
  const allowedPorts = options.allowedPorts ?? GUARDED_REQUEST_DEFAULT_PORTS;
  assertPorts("createGuardedFetch", allowedPorts);
  const isAllowedAddress = seam.isAllowedAddress ?? isPublicAddress;
  const resolveHost = seam.resolveHost ?? resolveWithDns;
  const rememberMs = options.rememberPublicHostMs ?? DEFAULT_REMEMBER_PUBLIC_HOST_MS;
  const now = seam.now ?? Date.now;
  const publicUntil = new Map<string, number>();
  for (const host of options.knownPublicHosts ?? []) publicUntil.set(host, now() + rememberMs);
  let pinned: PinnedTransport | undefined;

  return async (input, init) => {
    const target = checkTarget(input, allowedPorts, options.allowHttp === true, isAllowedAddress);
    init.signal?.throwIfAborted();
    if (seam.pinLookup ?? !isWorkersRuntime()) {
      pinned ??= createPinnedTransport(guardLookup(isAllowedAddress, resolveHost), seam.request);
      return sendPinned(pinned, target, init);
    }
    const host = target.hostname.startsWith("[") ? target.hostname.slice(1, -1) : target.hostname;
    if (isIP(host) === 0 && (publicUntil.get(host) ?? 0) <= now()) {
      const reach = await findHostReach(host, { resolveHost, isAllowedAddress });
      if (reach === "private") throw new GuardedFetchError("security.outbound_blocked");
      if (reach === "unresolved") throw new GuardedFetchError("security.outbound_failed");
      publicUntil.set(host, now() + rememberMs);
    }
    const send: FetchFunction = seam.fetch ?? ((url, sent) => fetch(url, sent));
    try {
      return await send(target, { ...init, redirect: "manual" });
    } catch (error) {
      throw toFetchFailure(error, init.signal);
    }
  };
}

/** The checks before any connection; throws `GuardedFetchError`. */
function checkTarget(input: string | URL, allowedPorts: readonly number[], allowHttp: boolean, isAllowedAddress: (address: string) => boolean): URL {
  // The scheme first, so plain http is refused as such rather than by its port.
  if (!allowHttp && URL.parse(input.toString())?.protocol === "http:") throw new GuardedFetchError("security.outbound_invalid_url");
  const checked = checkGuardedUrl(input.toString(), allowedPorts, isAllowedAddress);
  if (!checked.ok) throw new GuardedFetchError(checked.error);
  return checked.value;
}

/** The signal's reason as an `Error` (a `TimeoutError` or `AbortError` `DOMException` for the runtime's own aborts). */
function abortReason(signal: AbortSignal): Error {
  const reason: unknown = signal.reason;
  return reason instanceof Error ? reason : new Error("guarded fetch: aborted", { cause: reason });
}

/** An abort keeps the signal's reason (a caller's timeout); anything else is a failure of the guarded request. */
function toFetchFailure(error: unknown, signal: AbortSignal | null | undefined): Error {
  if (signal?.aborted === true) return abortReason(signal);
  if (error instanceof GuardedFetchError) return error;
  if (error instanceof BlockedAddressError) return new GuardedFetchError("security.outbound_blocked");
  return new GuardedFetchError("security.outbound_failed", { cause: error });
}

interface PinnedTransport {
  readonly send: (url: URL, options: RequestOptions) => ClientRequest;
  readonly agentFor: (url: URL) => nodeHttp.Agent;
  /** Passed on each request too, so a `request` seam that ignores the agent's options still checks the address. */
  readonly lookup: LookupFunction;
}

/**
 * One keep-alive agent per scheme whose every socket was opened through the guarded lookup, so a pooled connection
 * is one whose address was checked; the global agent is never used, since its sockets skip the lookup.
 */
function createPinnedTransport(lookup: LookupFunction, request: GuardedFetchSeam["request"]): PinnedTransport {
  const https = new nodeHttps.Agent({ keepAlive: true, lookup });
  const http = new nodeHttp.Agent({ keepAlive: true, lookup });
  return {
    send: request ?? ((url, sent) => (url.protocol === "https:" ? nodeHttps.request(url, sent) : nodeHttp.request(url, sent))),
    agentFor: (url) => (url.protocol === "https:" ? https : http),
    lookup,
  };
}

/** Sends one request through the pinned transport and answers a `Response` whose body streams from the socket. */
async function sendPinned(transport: PinnedTransport, target: URL, init: RequestInit): Promise<Response> {
  // `Request` reads every body kind fetch accepts and sets its content type, as fetch would.
  const prepared = new Request(target, { method: init.method ?? "GET", headers: init.headers ?? {}, body: init.body ?? null });
  const headers: Record<string, string> = {};
  prepared.headers.forEach((value, name) => {
    headers[name] = value;
  });
  const body = prepared.body === null ? undefined : Buffer.from(await prepared.arrayBuffer());
  if (body !== undefined) headers["content-length"] = String(body.byteLength);
  const signal = init.signal ?? undefined;

  return new Promise<Response>((resolve, reject) => {
    let request: ClientRequest;
    try {
      request = transport.send(target, { method: prepared.method, headers, agent: transport.agentFor(target), lookup: transport.lookup });
    } catch (error) {
      reject(toFetchFailure(error, signal));
      return;
    }
    let response: IncomingMessage | undefined;
    const onAbort = (): void => {
      const error = signal === undefined ? new Error("guarded fetch: aborted") : abortReason(signal);
      request.destroy(error);
      response?.destroy(error);
      reject(error);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    request.on("error", (error) => {
      signal?.removeEventListener("abort", onAbort);
      reject(toFetchFailure(error, signal));
    });
    request.on("response", (incoming) => {
      response = incoming;
      incoming.on("close", () => signal?.removeEventListener("abort", onAbort));
      resolve(toResponse(incoming));
    });
    request.end(body);
  });
}

/** A `Response` over the incoming message: its status, every header (repeated ones joined) and its body as a stream. */
function toResponse(incoming: IncomingMessage): Response {
  const headers = new Headers();
  for (let index = 0; index + 1 < incoming.rawHeaders.length; index += 2) {
    headers.append(incoming.rawHeaders[index] ?? "", incoming.rawHeaders[index + 1] ?? "");
  }
  const status = incoming.statusCode ?? 0;
  const statusText = incoming.statusMessage ?? "";
  if (NULL_BODY_STATUSES.has(status)) {
    incoming.resume();
    return new Response(null, { status, statusText, headers });
  }
  return new Response(Readable.toWeb(incoming) as ReadableStream<Uint8Array>, { status, statusText, headers });
}
