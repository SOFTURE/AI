// The upload store in a real browser: a file and its session saved by a page are listed, whole and readable, by the
// same page after a reload, which is what a phone that killed the installed app does.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { chromium, type Browser } from "@playwright/test";
import { build } from "esbuild";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CHROMIUM_PATH, hasChromium } from "./chromium.js";

const STORE_ENTRY = fileURLToPath(new URL("../src/client/upload-store.ts", import.meta.url));

const PAGE = `<!doctype html><meta charset="utf-8"><title>store</title><script src="/store.js"></script>`;

interface Listed {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  readonly size: number;
  readonly lastModified: number;
  readonly text: string;
  readonly session: unknown;
}

describe.skipIf(!hasChromium)("the upload store in a browser", () => {
  let server: Server;
  let origin: string;
  let browser: Browser;

  beforeAll(async () => {
    const bundled = await build({
      entryPoints: [STORE_ENTRY],
      bundle: true,
      format: "iife",
      globalName: "uploadStore",
      platform: "browser",
      target: "es2022",
      write: false,
      logLevel: "silent",
    });
    const script = bundled.outputFiles[0]?.text ?? "";
    server = createServer((request, response) => {
      if (request.url === "/store.js") {
        response.writeHead(200, { "content-type": "text/javascript" });
        response.end(script);
        return;
      }
      response.writeHead(200, { "content-type": "text/html" });
      response.end(PAGE);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    browser = await chromium.launch({ executablePath: CHROMIUM_PATH });
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("lists a saved file and its session after the page reloads", async () => {
    const page = await browser.newPage();
    await page.goto(`${origin}/`);

    const saved = await page.evaluate(async () => {
      const api = (window as unknown as { uploadStore: typeof import("../src/client/upload-store.js") }).uploadStore;
      const store = api.createUploadStore({ database: "browser-uploads" });
      const file = new File([new Uint8Array(3 * 1024 * 1024).fill(7), "end"], "IMG_1908.mov", { type: "video/quicktime", lastModified: 1_765_000_000_000 });
      const first = await store.save({ id: "a", file, session: null, addedAt: 1 });
      const second = await store.setSession("a", { uploadId: "u-1", uploadUrl: "/u/u-1/sig" });
      return [first, second];
    });
    expect(saved).toEqual([true, true]);

    await page.reload();

    const listed = await page.evaluate(async (): Promise<Listed[]> => {
      const api = (window as unknown as { uploadStore: typeof import("../src/client/upload-store.js") }).uploadStore;
      const store = api.createUploadStore({ database: "browser-uploads" });
      const uploads = await store.list();
      return Promise.all(
        uploads.map(async (upload) => ({
          id: upload.id,
          name: upload.file.name,
          type: upload.file.type,
          size: upload.file.size,
          lastModified: upload.file.lastModified,
          text: (await upload.file.slice(upload.file.size - 3).text()),
          session: upload.session,
        })),
      );
    });

    expect(listed).toEqual([
      {
        id: "a",
        name: "IMG_1908.mov",
        type: "video/quicktime",
        size: 3 * 1024 * 1024 + 3,
        lastModified: 1_765_000_000_000,
        text: "end",
        session: { uploadId: "u-1", uploadUrl: "/u/u-1/sig" },
      },
    ]);

    // What an uploader does with a restored file: open a new session for it, store that, then send the file.
    const readAfterSession = await page.evaluate(async () => {
      const api = (window as unknown as { uploadStore: typeof import("../src/client/upload-store.js") }).uploadStore;
      const store = api.createUploadStore({ database: "browser-uploads" });
      const [restored] = await store.list();
      if (restored === undefined) return null;
      const isSet = await store.setSession(restored.id, { uploadId: "u-2", uploadUrl: "/u/u-2/sig" });
      const bytes = new Uint8Array(await restored.file.slice(0, 512 * 1024).arrayBuffer());
      const tail = await restored.file.slice(restored.file.size - 3).text();
      return { isSet, firstByte: bytes[0], length: bytes.length, tail, session: (await store.list())[0]?.session };
    });
    expect(readAfterSession).toEqual({ isSet: true, firstByte: 7, length: 512 * 1024, tail: "end", session: { uploadId: "u-2", uploadUrl: "/u/u-2/sig" } });

    const cleared = await page.evaluate(async () => {
      const api = (window as unknown as { uploadStore: typeof import("../src/client/upload-store.js") }).uploadStore;
      const store = api.createUploadStore({ database: "browser-uploads" });
      await store.remove("a");
      return (await store.list()).length;
    });
    expect(cleared).toBe(0);
    await page.close();
  });
});
