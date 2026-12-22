import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { downloadClip, MAX_DOWNLOAD_REDIRECTS, type ClipDownloadOptions } from "./download.js";

const PUBLIC_HOSTS: Record<string, string[]> = { "cdn.example.com": ["93.184.215.14"], "mirror.example.com": ["2606:4700::6810:84e5"] };

/** A fake `fetch` answering by URL; records every URL it was asked for. */
function createFetch(answer: (url: string, init: RequestInit) => Response | Promise<Response>): { fetch: typeof globalThis.fetch; urls: string[] } {
  const urls: string[] = [];
  const fetch = ((input: string | URL | Request, init: RequestInit = {}) => {
    const url = input instanceof Request ? input.url : input.toString();
    urls.push(url);
    return Promise.resolve(answer(url, init));
  }) as typeof globalThis.fetch;
  return { fetch, urls };
}

function redirect(location: string, status = 302): Response {
  return new Response(null, { status, headers: { location } });
}

describe("downloadClip", () => {
  let dir: string;
  let file: string;
  let lines: string[];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "clip-download-"));
    file = join(dir, "sources", "clip.mp4");
    lines = [];
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function options(changes: Partial<ClipDownloadOptions>): ClipDownloadOptions {
    return {
      log: (line) => lines.push(line),
      resolveHost: (hostname) => Promise.resolve(PUBLIC_HOSTS[hostname] ?? ["10.0.0.7"]),
      ...changes,
    };
  }

  it("downloads a file from a public host into the folder", async () => {
    const { fetch, urls } = createFetch(() => new Response("clip bytes"));
    expect(await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch }))).toEqual({ ok: true, value: file });
    expect(readFileSync(file, "utf8")).toBe("clip bytes");
    expect(urls).toEqual(["https://cdn.example.com/talk.mp4"]);
    expect(readdirSync(join(dir, "sources"))).toEqual(["clip.mp4"]);
  });

  it("asks the transport not to follow redirects itself", async () => {
    const inits: RequestInit[] = [];
    const { fetch } = createFetch((_, init) => {
      inits.push(init);
      return new Response("clip bytes");
    });
    await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch }));
    expect(inits[0]?.redirect).toBe("manual");
  });

  it("follows a redirect to another public host", async () => {
    const { fetch, urls } = createFetch((url) => (url.includes("cdn.") ? redirect("https://mirror.example.com/talk.mp4", 301) : new Response("moved bytes")));
    expect(await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch }))).toEqual({ ok: true, value: file });
    expect(urls).toEqual(["https://cdn.example.com/talk.mp4", "https://mirror.example.com/talk.mp4"]);
    expect(readFileSync(file, "utf8")).toBe("moved bytes");
  });

  it("refuses a redirect to a link-local address and never fetches it", async () => {
    const { fetch, urls } = createFetch(() => redirect("http://169.254.169.254/latest/"));
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch }));
    expect(result).toEqual({
      ok: false,
      error: "downloading https://cdn.example.com/talk.mp4: http://169.254.169.254/latest/ is not a public address",
      failure: { kind: "input" },
    });
    expect(urls).toEqual(["https://cdn.example.com/talk.mp4"]);
    expect(existsSync(file)).toBe(false);
  });

  it("refuses a host name with a private address before any request", async () => {
    const { fetch, urls } = createFetch(() => new Response("secret"));
    const result = await downloadClip("http://intranet.example.com/talk.mp4", file, options({ fetch }));
    expect(result).toEqual({
      ok: false,
      error: "downloading http://intranet.example.com/talk.mp4: intranet.example.com resolves to an address that is not public",
      failure: { kind: "input" },
    });
    expect(urls).toEqual([]);
  });

  it("refuses a host when any one of its addresses is not public", async () => {
    const { fetch, urls } = createFetch(() => new Response("bytes"));
    const resolveHost = () => Promise.resolve(["93.184.215.14", "127.0.0.1"]);
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch, resolveHost }));
    expect(result.ok ? null : result.failure).toEqual({ kind: "input" });
    expect(urls).toEqual([]);
  });

  it("refuses an IPv6 loopback literal", async () => {
    const { fetch, urls } = createFetch(() => new Response("bytes"));
    const result = await downloadClip("http://[::1]:8080/talk.mp4", file, options({ fetch }));
    expect(result).toEqual({ ok: false, error: "downloading http://[::1]:8080/talk.mp4: http://[::1]:8080/talk.mp4 is not a public address", failure: { kind: "input" } });
    expect(urls).toEqual([]);
  });

  it("refuses a redirect to a scheme other than http or https", async () => {
    const { fetch, urls } = createFetch(() => redirect("file:///etc/hosts"));
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch }));
    expect(result).toEqual({ ok: false, error: "downloading https://cdn.example.com/talk.mp4: file:///etc/hosts is not an http or https URL without credentials", failure: { kind: "input" } });
    expect(urls).toHaveLength(1);
  });

  it("refuses a URL with credentials", async () => {
    const { fetch, urls } = createFetch(() => new Response("bytes"));
    const result = await downloadClip("https://user:pass@cdn.example.com/talk.mp4", file, options({ fetch }));
    expect(result.ok ? null : result.failure).toEqual({ kind: "input" });
    expect(urls).toEqual([]);
  });

  it(`stops after ${String(MAX_DOWNLOAD_REDIRECTS)} redirects`, async () => {
    let hop = 0;
    const { fetch, urls } = createFetch(() => redirect(`https://cdn.example.com/hop-${String(++hop)}`));
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch }));
    expect(result).toEqual({ ok: false, error: `downloading https://cdn.example.com/talk.mp4: more than ${String(MAX_DOWNLOAD_REDIRECTS)} redirects`, failure: { kind: "input" } });
    expect(urls).toHaveLength(MAX_DOWNLOAD_REDIRECTS + 1);
  });

  it("refuses a redirect without a location", async () => {
    const { fetch } = createFetch(() => new Response(null, { status: 302 }));
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch }));
    expect(result).toEqual({ ok: false, error: "downloading https://cdn.example.com/talk.mp4: the server answered 302 without a location", failure: { kind: "process" } });
  });

  it("reports an answer that is not a success", async () => {
    const { fetch } = createFetch(() => new Response("gone", { status: 404 }));
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch }));
    expect(result).toEqual({ ok: false, error: "downloading https://cdn.example.com/talk.mp4: the server answered 404", failure: { kind: "process" } });
  });

  it("refuses a declared length over the cap before reading the body", async () => {
    let isPulled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        isPulled = true;
        controller.enqueue(new Uint8Array(4));
        controller.close();
      },
    }, { highWaterMark: 0 });
    const { fetch } = createFetch(() => new Response(body, { headers: { "content-length": "11" } }));
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch, maxBytes: 10 }));
    expect(result).toEqual({ ok: false, error: "downloading https://cdn.example.com/talk.mp4: the file is larger than 10 bytes", failure: { kind: "input" } });
    expect(isPulled).toBe(false);
  });

  it("stops a streamed body at the cap without reading the rest or leaving a file", async () => {
    let pulls = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(new Uint8Array(4));
      },
    });
    const { fetch } = createFetch(() => new Response(body));
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch, maxBytes: 10 }));
    expect(result).toEqual({ ok: false, error: "downloading https://cdn.example.com/talk.mp4: the file is larger than 10 bytes", failure: { kind: "input" } });
    expect(pulls).toBeLessThan(10);
    expect(readdirSync(join(dir, "sources"))).toEqual([]);
  });

  it("gives up on a body that never ends after the time limit", async () => {
    const body = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array(1)); } });
    const { fetch } = createFetch((_, init) => {
      init.signal?.addEventListener("abort", () => {
        void body.cancel().catch(() => undefined);
      });
      return new Response(body);
    });
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch, timeoutMs: 50 }));
    expect(result).toEqual({ ok: false, error: "downloading https://cdn.example.com/talk.mp4: no whole file within 0.05 s", failure: { kind: "process" } });
    expect(readdirSync(join(dir, "sources"))).toEqual([]);
  });

  it("gives up on a server that never answers after the time limit", async () => {
    const { fetch } = createFetch((_, init) => new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => { reject(init.signal?.reason as Error); });
    }));
    const result = await downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch, timeoutMs: 50 }));
    expect(result).toEqual({ ok: false, error: "downloading https://cdn.example.com/talk.mp4: no whole file within 0.05 s", failure: { kind: "process" } });
  });

  it("rejects with the caller's reason when the caller aborts", async () => {
    const controller = new AbortController();
    const reason = new Error("stopped by the caller");
    const { fetch } = createFetch((_, init) => new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => { reject(init.signal?.reason as Error); });
      controller.abort(reason);
    }));
    await expect(downloadClip("https://cdn.example.com/talk.mp4", file, options({ fetch, signal: controller.signal }))).rejects.toBe(reason);
  });
});
