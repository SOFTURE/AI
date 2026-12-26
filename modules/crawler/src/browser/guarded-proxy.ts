// A local forward proxy that every connection of the crawler's browser goes through. Chromium resolves no host itself
// behind a proxy, so the proxy sees each navigation, redirect hop, subresource and WebSocket. It lets one through only
// to an allowed port on a host whose every address is public, and connects to the address it checked, so a host that
// answers a public address to the check and a private one later (DNS rebinding) never reaches the private one.
import { lookup } from "node:dns";
import { createServer, request as sendHttpRequest, type IncomingMessage, type ServerResponse } from "node:http";
import { connect, isIP, type AddressInfo, type Socket } from "node:net";
import type { Duplex } from "node:stream";
import { isPublicAddress, type ResolveHost } from "@softure-ai/security/server";

/** Test seam: reach a fixture server on loopback (`isAllowedAddress: () => true`) or answer names from a table. */
export interface GuardedProxySeam {
  readonly isAllowedAddress?: (address: string) => boolean;
  readonly resolveHost?: ResolveHost;
}

export interface GuardedProxyOptions extends GuardedProxySeam {
  /** Ports a request may name, explicitly or through its scheme's default. */
  readonly allowedPorts: readonly number[];
}

export interface GuardedProxy {
  /** The proxy's URL for the browser: `http://127.0.0.1:<port>`. */
  readonly url: string;
  readonly close: () => Promise<void>;
}

/** Where a host may be reached: `address` (checked, connect there), `blocked` (not public) or `unresolved`. */
export type HostTarget = { readonly kind: "address"; readonly address: string } | { readonly kind: "blocked" } | { readonly kind: "unresolved" };

/** The check of a URL before the browser opens it: `allowed`, `blocked` (scheme, port or address) or `unresolved`. */
export type UrlReach = "allowed" | "blocked" | "unresolved";

const resolveWithDns: ResolveHost = (hostname, family, callback) => {
  lookup(hostname, { all: true, family }, (error, addresses) => {
    callback(error, addresses);
  });
};

/** Resolves `hostname` (an IP literal, bracketed IPv6 too, is checked as it is) and tells where it may be reached. */
export async function findHostTarget(hostname: string, seam: GuardedProxySeam = {}): Promise<HostTarget> {
  const isAllowed = seam.isAllowedAddress ?? isPublicAddress;
  const host = hostname.startsWith("[") ? hostname.slice(1, -1) : hostname;
  if (isIP(host) !== 0) return isAllowed(host) ? { kind: "address", address: host } : { kind: "blocked" };
  const resolveHost = seam.resolveHost ?? resolveWithDns;
  const addresses = await new Promise<readonly string[]>((resolve) => {
    resolveHost(host, 0, (error, found) => {
      resolve(error === null ? found.map((entry) => entry.address) : []);
    });
  });
  const first = addresses[0];
  if (first === undefined) return { kind: "unresolved" };
  return addresses.every((address) => isAllowed(address)) ? { kind: "address", address: first } : { kind: "blocked" };
}

/** Whether the browser may open `url`: an `http:`/`https:` URL without credentials, on an allowed port, to a public host. */
export async function checkBrowserUrl(url: string, options: GuardedProxyOptions): Promise<UrlReach> {
  const target = URL.parse(url);
  if (target === null || (target.protocol !== "http:" && target.protocol !== "https:")) return "blocked";
  if (target.username !== "" || target.password !== "") return "blocked";
  if (!options.allowedPorts.includes(portOf(target))) return "blocked";
  const reach = await findHostTarget(target.hostname, options);
  return reach.kind === "address" ? "allowed" : reach.kind;
}

/** Starts the proxy on `127.0.0.1` at a free port. */
export async function startGuardedProxy(options: GuardedProxyOptions): Promise<GuardedProxy> {
  const sockets = new Set<Socket | Duplex>();
  const track = (socket: Socket | Duplex): void => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  };
  const server = createServer((request, response) => {
    void forwardHttp(request, response, options, track);
  });
  server.on("connection", track);
  server.on("connect", (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    void openTunnel({ request, socket, head }, options, track);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}

/** `CONNECT host:port`: an HTTPS page or a WebSocket. A refusal answers 403 and closes, which the browser shows as a failed tunnel. */
async function openTunnel(tunnel: { readonly request: IncomingMessage; readonly socket: Duplex; readonly head: Buffer }, options: GuardedProxyOptions, track: (socket: Socket) => void): Promise<void> {
  const { request, socket: client, head } = tunnel;
  client.on("error", () => client.destroy());
  const target = URL.parse(`http://${request.url ?? ""}`);
  const port = target === null || target.port === "" ? NaN : Number(target.port);
  if (target === null || !options.allowedPorts.includes(port)) {
    client.end("HTTP/1.1 403 Forbidden\r\nconnection: close\r\n\r\n");
    return;
  }
  const reach = await findHostTarget(target.hostname, options);
  if (reach.kind !== "address") {
    client.end(`HTTP/1.1 ${reach.kind === "blocked" ? "403 Forbidden" : "502 Bad Gateway"}\r\nconnection: close\r\n\r\n`);
    return;
  }
  const upstream = connect({ host: reach.address, port });
  track(upstream);
  upstream.on("error", () => {
    client.end("HTTP/1.1 502 Bad Gateway\r\nconnection: close\r\n\r\n");
  });
  upstream.on("connect", () => {
    client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    if (head.length > 0) upstream.write(head);
    upstream.pipe(client);
    client.pipe(upstream);
  });
  client.on("close", () => upstream.destroy());
}

/** A plain `http:` request in absolute form. A refusal drops the connection, so no answer of the proxy is read as the page. */
async function forwardHttp(request: IncomingMessage, response: ServerResponse, options: GuardedProxyOptions, track: (socket: Socket) => void): Promise<void> {
  const target = URL.parse(request.url ?? "");
  if (target === null || target.protocol !== "http:" || !options.allowedPorts.includes(portOf(target))) {
    request.socket.destroy();
    return;
  }
  const reach = await findHostTarget(target.hostname, options);
  if (reach.kind !== "address") {
    request.socket.destroy();
    return;
  }
  const headers = { ...request.headers };
  delete headers["proxy-connection"];
  delete headers["proxy-authorization"];
  const upstream = sendHttpRequest({ host: reach.address, port: portOf(target), method: request.method, path: `${target.pathname}${target.search}`, headers, setHost: false });
  upstream.on("socket", track);
  upstream.on("error", () => request.socket.destroy());
  upstream.on("response", (answer) => {
    response.writeHead(answer.statusCode ?? 502, answer.rawHeaders);
    answer.pipe(response);
  });
  request.pipe(upstream);
}

function portOf(url: URL): number {
  if (url.port !== "") return Number(url.port);
  return url.protocol === "https:" ? 443 : 80;
}
