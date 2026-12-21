// The Google Photos Picker client and the save of a picked item, against the package's fake Picker: sessions, polling,
// the paged listing, each item's bytes streamed into saveFile with the bearer token, a video still processing, a base
// URL past its 60 minutes, the token kept to Google's media hosts, and every refusal as a code.
import {
  createPickerSession,
  deletePickerSession,
  getPickedItemDownloadUrl,
  getPickerSession,
  isGoogleMediaUrl,
  listPickedMediaItems,
  openFile,
  parseGoogleDuration,
  PICKED_ITEM_DEFAULT_NAME,
  savePickedMediaItem,
  type PhotosPickerClient,
  type PickedItemProgress,
  type PickedMediaItem,
} from "@softure-ai/files/server";
import { createFakePhotosPicker, type FakePhotosPicker } from "@softure-ai/files/testing";
import { afterEach, describe, expect, it } from "vitest";
import { ALICE, closeTestFiles, createTestFiles, listRows, NOW, readText, sha256 } from "./support.js";

const TOKEN = "fictional-access-token";
const FAKE_HOST = "photos.fake.test";

afterEach(async () => {
  await closeTestFiles();
});

function createPicker(options: { readonly now?: () => number; readonly pageSize?: number } = {}): { readonly picker: FakePhotosPicker; readonly client: PhotosPickerClient } {
  const picker = createFakePhotosPicker({ accessToken: TOKEN, now: options.now ?? (() => NOW.getTime()), ...(options.pageSize === undefined ? {} : { pageSize: options.pageSize }) });
  return { picker, client: { accessToken: TOKEN, apiUrl: picker.apiUrl(), fetch: picker.fetch } };
}

const VIDEO = { id: "video-1", type: "VIDEO", filename: "IMG_0001.MOV", mimeType: "video/quicktime", servedType: "video/mp4", content: "fictional video bytes", createTime: "2026-12-10T04:12:33Z", width: 1920, height: 1080, fps: 30 } as const;
const PHOTO = { id: "photo-1", type: "PHOTO", filename: "IMG_0002.JPG", mimeType: "image/jpeg", content: "fictional photo bytes", createTime: "2026-12-10T05:00:00Z", width: 4032, height: 3024 } as const;

/** A session with the video and the photo picked, and the listed items. */
async function pickBoth(picker: FakePhotosPicker, client: PhotosPickerClient): Promise<{ readonly sessionId: string; readonly items: PickedMediaItem[] }> {
  picker.addItem(VIDEO);
  picker.addItem(PHOTO);
  const created = await createPickerSession(client);
  if (!created.ok) throw new Error(created.error);
  picker.pick(created.value.id, [VIDEO.id, PHOTO.id]);
  const listed = await listPickedMediaItems(client, created.value.id);
  if (!listed.ok) throw new Error(listed.error);
  return { sessionId: created.value.id, items: listed.value };
}

const allowFake = (url: URL): boolean => url.hostname === FAKE_HOST;

describe("parseGoogleDuration", () => {
  it("reads whole and fractional seconds, and nothing else", () => {
    expect(parseGoogleDuration("5s")).toBe(5000);
    expect(parseGoogleDuration("1.5s")).toBe(1500);
    expect(parseGoogleDuration(undefined)).toBeNull();
    expect(parseGoogleDuration("5m")).toBeNull();
    expect(parseGoogleDuration("")).toBeNull();
  });
});

describe("isGoogleMediaUrl", () => {
  it("lets through https on Google's media hosts only", () => {
    expect(isGoogleMediaUrl(new URL("https://lh3.googleusercontent.com/abc"))).toBe(true);
    expect(isGoogleMediaUrl(new URL("https://googleusercontent.com/abc"))).toBe(true);
    expect(isGoogleMediaUrl(new URL("http://lh3.googleusercontent.com/abc"))).toBe(false);
    expect(isGoogleMediaUrl(new URL("https://lh3.googleusercontent.com:8443/abc"))).toBe(false);
    expect(isGoogleMediaUrl(new URL("https://evilgoogleusercontent.com/abc"))).toBe(false);
    expect(isGoogleMediaUrl(new URL("https://example.com/abc"))).toBe(false);
  });
});

describe("Picker sessions", () => {
  it("creates a session with its picker page, expiry and polling, and reads it again once picked", async () => {
    const { picker, client } = createPicker();
    picker.addItem(VIDEO);

    const created = await createPickerSession(client, { maxItemCount: 50 });

    expect(created).toEqual({
      ok: true,
      value: {
        id: "fake-session-1",
        pickerUri: `https://${FAKE_HOST}/pick/fake-session-1`,
        mediaItemsSet: false,
        expireTime: new Date(NOW.getTime() + 30 * 60_000),
        pollIntervalMs: 1000,
        pollTimeoutMs: 1_800_000,
      },
    });
    picker.pick("fake-session-1", [VIDEO.id]);
    const polled = await getPickerSession(client, "fake-session-1");
    // Google leaves the page out of a picked session's answer.
    expect(polled.ok && polled.value.mediaItemsSet).toBe(true);
    expect(polled.ok && polled.value.pickerUri).toBeNull();
    expect(picker.calls.create).toBe(1);
    expect(picker.calls.get).toBe(1);
  });

  it("reads a picked session the way Google answers it, without the page to pick on (2026-12-21)", async () => {
    // Google's answer after the user tapped Done, field for field (values fictional).
    const answer = { id: "s", mediaItemsSet: true, expireTime: "2026-12-21T03:55:00Z", pickingConfig: { maxItemCount: "50" } };
    const picked: PhotosPickerClient = { accessToken: TOKEN, fetch: () => Promise.resolve(Response.json(answer)) };
    expect(await getPickerSession(picked, "s")).toEqual({
      ok: true,
      value: { id: "s", pickerUri: null, mediaItemsSet: true, expireTime: new Date("2026-12-21T03:55:00Z"), pollIntervalMs: null, pollTimeoutMs: null },
    });
  });

  it("refuses a new session without the page to pick on", async () => {
    const pageless: PhotosPickerClient = { accessToken: TOKEN, fetch: () => Promise.resolve(Response.json({ id: "s", mediaItemsSet: false })) };
    expect(await createPickerSession(pageless)).toEqual({ ok: false, error: "files.picker_failed" });
    const broken: PhotosPickerClient = { accessToken: TOKEN, fetch: () => Promise.resolve(Response.json({ pickerUri: "not a url" })) };
    expect(await createPickerSession(broken)).toEqual({ ok: false, error: "files.picker_failed" });
  });

  it("sends the item cap as Google's picking config", async () => {
    const bodies: unknown[] = [];
    const { picker } = createPicker();
    const client: PhotosPickerClient = {
      accessToken: TOKEN,
      apiUrl: `${picker.apiUrl()}//`,
      fetch: async (input, init) => {
        bodies.push(JSON.parse(typeof init?.body === "string" ? init.body : ""));
        return picker.fetch(input, init);
      },
    };

    await createPickerSession(client, { maxItemCount: 7 });
    await createPickerSession(client);

    expect(bodies).toEqual([{ pickingConfig: { maxItemCount: "7" } }, {}]);
  });

  it("refuses an item cap outside 1 to 2000 without calling Google", async () => {
    const { picker, client } = createPicker();
    for (const maxItemCount of [0, 2001, 1.5]) expect(await createPickerSession(client, { maxItemCount })).toEqual({ ok: false, error: "files.invalid_input" });
    expect(await createPickerSession(client, { maxItemCount: 2000 })).toMatchObject({ ok: true });
    expect(picker.calls.create).toBe(1);
  });

  it("answers a refused token, a gone session and a server error as codes", async () => {
    const { picker, client } = createPicker();
    expect(await createPickerSession({ ...client, accessToken: "wrong" })).toEqual({ ok: false, error: "files.picker_unauthorized" });
    expect(await getPickerSession(client, "missing")).toEqual({ ok: false, error: "files.picker_session_not_found" });
    picker.fail("get", 500);
    expect(await getPickerSession(client, "missing")).toEqual({ ok: false, error: "files.picker_failed" });
    picker.fail("get", null);
    expect(await getPickerSession(client, "missing")).toEqual({ ok: false, error: "files.picker_session_not_found" });
  });

  it("treats an expired session as gone", async () => {
    let time = NOW.getTime();
    const { client } = createPicker({ now: () => time });
    const created = await createPickerSession(client);
    time += 30 * 60_000;
    expect(await getPickerSession(client, created.ok ? created.value.id : "")).toEqual({ ok: false, error: "files.picker_session_not_found" });
  });

  it("deletes a session, and counts one already gone as deleted", async () => {
    const { picker, client } = createPicker();
    const created = await createPickerSession(client);
    const id = created.ok ? created.value.id : "";

    expect(await deletePickerSession(client, id)).toEqual({ ok: true, value: undefined });
    expect(picker.hasSession(id)).toBe(false);
    expect(await deletePickerSession(client, id)).toEqual({ ok: true, value: undefined });
    picker.fail("delete", 503);
    expect(await deletePickerSession(client, id)).toEqual({ ok: false, error: "files.picker_failed" });
  });

  it("answers a broken connection, a timeout and an answer that does not read as codes", async () => {
    const broken: PhotosPickerClient = { accessToken: TOKEN, fetch: () => Promise.reject(new TypeError("fetch failed")) };
    expect(await getPickerSession(broken, "s")).toEqual({ ok: false, error: "files.picker_failed" });

    const hanging: PhotosPickerClient = {
      accessToken: TOKEN,
      timeoutMs: 20,
      fetch: (_input, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))),
    };
    expect(await getPickerSession(hanging, "s")).toEqual({ ok: false, error: "files.picker_timeout" });

    const answering = (body: string, status = 200): PhotosPickerClient => ({ accessToken: TOKEN, fetch: () => Promise.resolve(new Response(body, { status })) });
    expect(await getPickerSession(answering("not json"), "s")).toEqual({ ok: false, error: "files.picker_failed" });
    expect(await getPickerSession(answering(JSON.stringify({ id: "" })), "s")).toEqual({ ok: false, error: "files.picker_failed" });
    expect(await getPickerSession(answering(JSON.stringify({ id: "s", pickerUri: "not a url" })), "s")).toEqual({ ok: false, error: "files.picker_failed" });
    expect(await getPickerSession(answering(""), "s")).toEqual({ ok: false, error: "files.picker_failed" });
    expect(await getPickerSession(answering("{}", 400), "s")).toEqual({ ok: false, error: "files.picker_failed" });

    const unreadable: PhotosPickerClient = {
      accessToken: TOKEN,
      fetch: () => Promise.resolve({ ok: true, status: 200, text: () => Promise.reject(new Error("body lost")) } as unknown as Response),
    };
    expect(await getPickerSession(unreadable, "s")).toEqual({ ok: false, error: "files.picker_failed" });
  });

  it("reads a session Google describes without polling or expiry", async () => {
    const minimal: PhotosPickerClient = { accessToken: TOKEN, fetch: () => Promise.resolve(Response.json({ id: "s", pickerUri: "https://photos.google.com/picker/s", expireTime: "not a time" })) };
    expect(await getPickerSession(minimal, "s")).toEqual({
      ok: true,
      value: { id: "s", pickerUri: "https://photos.google.com/picker/s", mediaItemsSet: false, expireTime: null, pollIntervalMs: null, pollTimeoutMs: null },
    });
  });
});

describe("listPickedMediaItems", () => {
  it("lists the picked items, page after page, with their metadata", async () => {
    const { picker, client } = createPicker({ pageSize: 1 });

    const { items } = await pickBoth(picker, client);

    expect(items).toEqual([
      {
        id: VIDEO.id,
        type: "VIDEO",
        createTime: new Date(VIDEO.createTime),
        baseUrl: `https://${FAKE_HOST}/media/0/video-1`,
        mimeType: "video/quicktime",
        filename: "IMG_0001.MOV",
        width: 1920,
        height: 1080,
        cameraMake: null,
        cameraModel: null,
        video: { fps: 30, status: "READY" },
      },
      {
        id: PHOTO.id,
        type: "PHOTO",
        createTime: new Date(PHOTO.createTime),
        baseUrl: `https://${FAKE_HOST}/media/0/photo-1`,
        mimeType: "image/jpeg",
        filename: "IMG_0002.JPG",
        width: 4032,
        height: 3024,
        cameraMake: null,
        cameraModel: null,
        video: null,
      },
    ]);
    expect(picker.calls.list).toBe(2);
  });

  it("refuses a listing before the user finished picking", async () => {
    const { client } = createPicker();
    const created = await createPickerSession(client);
    expect(await listPickedMediaItems(client, created.ok ? created.value.id : "")).toEqual({ ok: false, error: "files.picker_not_picked" });
  });

  it("reads Google's numbers given as strings, camera names, and an empty listing", async () => {
    const pages = [
      { mediaItems: [{ id: "a", type: "VIDEO", mediaFile: { baseUrl: "https://lh3.googleusercontent.com/a", mediaFileMetadata: { width: "1080", height: "1920", cameraMake: "Apple", cameraModel: "iPhone", videoMetadata: { fps: "59.94", processingStatus: "PROCESSING" } } } }], nextPageToken: "" },
      {},
    ];
    const answering = (body: unknown): PhotosPickerClient => ({ accessToken: TOKEN, fetch: () => Promise.resolve(Response.json(body)) });

    const listed = await listPickedMediaItems(answering(pages[0]), "s");
    expect(listed).toEqual({
      ok: true,
      value: [{ id: "a", type: "VIDEO", createTime: null, baseUrl: "https://lh3.googleusercontent.com/a", mimeType: null, filename: null, width: 1080, height: 1920, cameraMake: "Apple", cameraModel: "iPhone", video: { fps: 59.94, status: "PROCESSING" } }],
    });
    expect(await listPickedMediaItems(answering(pages[1]), "s")).toEqual({ ok: true, value: [] });
    const odd = await listPickedMediaItems(answering({ mediaItems: [{ id: "b", type: "SOMETHING", mediaFile: { baseUrl: "https://lh3.googleusercontent.com/b", mediaFileMetadata: { width: "wide" } } }] }), "s");
    expect(odd).toMatchObject({ ok: true, value: [{ id: "b", type: "TYPE_UNSPECIFIED", width: null, video: null }] });
  });

  it("fails a listing whose page or item does not read", async () => {
    const answering = (body: unknown): PhotosPickerClient => ({ accessToken: TOKEN, fetch: () => Promise.resolve(Response.json(body)) });
    expect(await listPickedMediaItems(answering({ mediaItems: "many" }), "s")).toEqual({ ok: false, error: "files.picker_failed" });
    expect(await listPickedMediaItems(answering({ mediaItems: [{ id: "c" }] }), "s")).toEqual({ ok: false, error: "files.picker_failed" });
    const { picker, client } = createPicker();
    picker.fail("list", 500);
    expect(await listPickedMediaItems(client, "s")).toEqual({ ok: false, error: "files.picker_failed" });
  });

  it("stops at Google's 2000 items", async () => {
    let calls = 0;
    const endless: PhotosPickerClient = {
      accessToken: TOKEN,
      fetch: () => {
        calls += 1;
        const mediaItems = Array.from({ length: 100 }, (_, index) => ({ id: `${String(calls)}-${String(index)}`, type: "PHOTO", mediaFile: { baseUrl: "https://lh3.googleusercontent.com/x" } }));
        return Promise.resolve(Response.json({ mediaItems, nextPageToken: "more" }));
      },
    };
    const listed = await listPickedMediaItems(endless, "s");
    expect(listed.ok && listed.value.length).toBe(2000);
    expect(calls).toBe(20);
  });
});

describe("savePickedMediaItem", () => {
  it("streams a video's transcode (=dv) and a photo (=d) into storage with the bearer token", async () => {
    const test = await createTestFiles();
    const { picker, client } = createPicker();
    const { items } = await pickBoth(picker, client);
    const [video, photo] = items as [PickedMediaItem, PickedMediaItem];

    expect(getPickedItemDownloadUrl(video)).toBe(`https://${FAKE_HOST}/media/0/video-1=dv`);
    expect(getPickedItemDownloadUrl(photo)).toBe(`https://${FAKE_HOST}/media/0/photo-1=d`);
    const savedVideo = await savePickedMediaItem(test.ctx, { ownerId: ALICE, item: video, accessToken: TOKEN, kind: "clip", fetch: picker.fetch, isAllowedMediaUrl: allowFake });
    const savedPhoto = await savePickedMediaItem(test.ctx, { ownerId: ALICE, item: photo, accessToken: TOKEN, fetch: picker.fetch, isAllowedMediaUrl: allowFake, ttlSeconds: 3600 });

    expect(savedVideo).toMatchObject({ ok: true, value: { ownerId: ALICE, name: "IMG_0001.MOV", contentType: "video/mp4", kind: "clip", size: VIDEO.content.length, sha256: sha256(VIDEO.content) } });
    expect(savedPhoto).toMatchObject({ ok: true, value: { name: "IMG_0002.JPG", contentType: "image/jpeg", expiresAt: new Date(NOW.getTime() + 3600_000) } });
    const opened = await openFile(test.ctx, savedVideo.ok ? savedVideo.value.id : "", { ownerId: ALICE });
    expect(opened.ok && (await readText(opened.value.body))).toBe(VIDEO.content);
    expect(picker.calls.download).toBe(2);
  });

  it("reports each arriving chunk with the announced length, and null without a usable length", async () => {
    const test = await createTestFiles();
    const item: PickedMediaItem = { id: "v", type: "VIDEO", createTime: null, baseUrl: "https://lh3.googleusercontent.com/v", mimeType: "video/mp4", filename: "clip.mp4", width: null, height: null, cameraMake: null, cameraModel: null, video: { fps: null, status: "READY" } };
    const chunked = (length: string | null) => (): Promise<Response> => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("abcd"));
          controller.enqueue(new TextEncoder().encode("efghij"));
          controller.close();
        },
      });
      const headers = new Headers({ "content-type": "video/mp4" });
      if (length !== null) headers.set("content-length", length);
      return Promise.resolve(new Response(body, { status: 200, headers }));
    };
    const heard: PickedItemProgress[] = [];
    const saved = await savePickedMediaItem(test.ctx, { ownerId: ALICE, item, accessToken: TOKEN, fetch: chunked("10"), onProgress: (progress) => heard.push(progress) });
    expect(saved).toMatchObject({ ok: true, value: { size: 10 } });
    expect(heard).toEqual([
      { receivedBytes: 4, totalBytes: 10 },
      { receivedBytes: 10, totalBytes: 10 },
    ]);

    for (const length of [null, "ten", "99999999999999999999"]) {
      const unknown: PickedItemProgress[] = [];
      await savePickedMediaItem(test.ctx, { ownerId: ALICE, item, accessToken: TOKEN, fetch: chunked(length), onProgress: (progress) => unknown.push(progress) });
      expect(unknown.at(-1)).toEqual({ receivedBytes: 10, totalBytes: null });
    }
  });

  it("stops the download and keeps no file when the progress listener throws", async () => {
    const test = await createTestFiles();
    const { picker, client } = createPicker();
    const { items } = await pickBoth(picker, client);
    const failure = new Error("listener broke");
    const saving = savePickedMediaItem(test.ctx, {
      ownerId: ALICE,
      item: items[0] as PickedMediaItem,
      accessToken: TOKEN,
      fetch: picker.fetch,
      isAllowedMediaUrl: allowFake,
      onProgress: () => {
        throw failure;
      },
    });
    await expect(saving).rejects.toBe(failure);
    expect(await listRows(test.database)).toEqual([]);
  });

  it("keeps an expiry date and falls back to the item's type and a default name", async () => {
    const test = await createTestFiles();
    const expiresAt = new Date(NOW.getTime() + 86_400_000);
    const item: PickedMediaItem = { id: "x", type: "PHOTO", createTime: null, baseUrl: "https://lh3.googleusercontent.com/x", mimeType: "image/png", filename: null, width: null, height: null, cameraMake: null, cameraModel: null, video: null };
    const bare = (): Promise<Response> => Promise.resolve(new Response("png bytes", { status: 200 }));
    const saved = await savePickedMediaItem(test.ctx, { ownerId: ALICE, item, accessToken: TOKEN, expiresAt, fetch: () => bare().then((response) => (response.headers.delete("content-type"), response)) });
    expect(saved).toMatchObject({ ok: true, value: { name: PICKED_ITEM_DEFAULT_NAME, contentType: "image/png", expiresAt } });

    const untyped = await savePickedMediaItem(test.ctx, { ownerId: ALICE, item: { ...item, mimeType: null }, accessToken: TOKEN, fetch: () => bare().then((response) => (response.headers.delete("content-type"), response)) });
    expect(untyped).toMatchObject({ ok: true, value: { contentType: "application/octet-stream" } });
  });

  it("waits for a video Google is still processing, and gives up on one it failed", async () => {
    const test = await createTestFiles();
    const { picker, client } = createPicker();
    picker.addItem({ ...VIDEO, processingStatus: "PROCESSING" });
    const created = await createPickerSession(client);
    const sessionId = created.ok ? created.value.id : "";
    picker.pick(sessionId, [VIDEO.id]);
    const input = { ownerId: ALICE, accessToken: TOKEN, fetch: picker.fetch, isAllowedMediaUrl: allowFake };

    const processing = await listPickedMediaItems(client, sessionId);
    expect(await savePickedMediaItem(test.ctx, { ...input, item: (processing.ok ? processing.value : [])[0] as PickedMediaItem })).toEqual({ ok: false, error: "files.picker_media_not_ready" });
    picker.setProcessing(VIDEO.id, "FAILED");
    const failed = await listPickedMediaItems(client, sessionId);
    expect(await savePickedMediaItem(test.ctx, { ...input, item: (failed.ok ? failed.value : [])[0] as PickedMediaItem })).toEqual({ ok: false, error: "files.picker_media_failed" });
    picker.setProcessing(VIDEO.id, "READY");
    const ready = await listPickedMediaItems(client, sessionId);
    expect(await savePickedMediaItem(test.ctx, { ...input, item: (ready.ok ? ready.value : [])[0] as PickedMediaItem })).toMatchObject({ ok: true });
    expect(picker.calls.download).toBe(1);
    const unspecified = { ...((ready.ok ? ready.value : [])[0] as PickedMediaItem), video: { fps: null, status: "UNSPECIFIED" as const } };
    expect(await savePickedMediaItem(test.ctx, { ...input, item: unspecified })).toEqual({ ok: false, error: "files.picker_media_not_ready" });
  });

  it("answers a base URL past its 60 minutes as expired, and a fresh listing fetches it", async () => {
    const test = await createTestFiles();
    const { picker, client } = createPicker();
    const { sessionId, items } = await pickBoth(picker, client);
    const input = { ownerId: ALICE, accessToken: TOKEN, fetch: picker.fetch, isAllowedMediaUrl: allowFake };

    picker.expireBaseUrls();
    expect(await savePickedMediaItem(test.ctx, { ...input, item: items[0] as PickedMediaItem })).toEqual({ ok: false, error: "files.picker_url_expired" });
    const relisted = await listPickedMediaItems(client, sessionId);
    expect(await savePickedMediaItem(test.ctx, { ...input, item: (relisted.ok ? relisted.value : [])[0] as PickedMediaItem })).toMatchObject({ ok: true });
  });

  it("answers a refused token and other statuses as codes, keeping nothing", async () => {
    const test = await createTestFiles();
    const { picker, client } = createPicker();
    const { items } = await pickBoth(picker, client);
    const item = items[0] as PickedMediaItem;

    expect(await savePickedMediaItem(test.ctx, { ownerId: ALICE, item, accessToken: "wrong", fetch: picker.fetch, isAllowedMediaUrl: allowFake })).toEqual({ ok: false, error: "files.picker_unauthorized" });
    for (const [status, code] of [
      [404, "files.picker_url_expired"],
      [410, "files.picker_url_expired"],
      [500, "files.picker_failed"],
    ] as const) {
      picker.fail("download", status);
      expect(await savePickedMediaItem(test.ctx, { ownerId: ALICE, item, accessToken: TOKEN, fetch: picker.fetch, isAllowedMediaUrl: allowFake })).toEqual({ ok: false, error: code });
    }
    const empty = (): Promise<Response> => Promise.resolve(new Response(null, { status: 204 }));
    expect(await savePickedMediaItem(test.ctx, { ownerId: ALICE, item, accessToken: TOKEN, fetch: empty, isAllowedMediaUrl: allowFake })).toEqual({ ok: false, error: "files.picker_failed" });
    expect(await listRows(test.database)).toEqual([]);
  });

  it("sends the token only to Google's media hosts, redirects included", async () => {
    const test = await createTestFiles();
    const seen: string[] = [];
    const redirecting = (location: string, hops = 1) => {
      let left = hops;
      return (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
        seen.push(`${input instanceof Request ? input.url : input.toString()} ${new Headers(init?.headers).get("authorization") ?? ""}`);
        if (left > 0) {
          left -= 1;
          return Promise.resolve(new Response(null, { status: 302, headers: { location } }));
        }
        return Promise.resolve(new Response("bytes", { status: 200, headers: { "content-type": "image/jpeg" } }));
      };
    };
    const item: PickedMediaItem = { id: "x", type: "PHOTO", createTime: null, baseUrl: "https://lh3.googleusercontent.com/x", mimeType: "image/jpeg", filename: "x.jpg", width: null, height: null, cameraMake: null, cameraModel: null, video: null };

    expect(await savePickedMediaItem(test.ctx, { ownerId: ALICE, item, accessToken: TOKEN, fetch: redirecting("https://video-downloads.googleusercontent.com/y") })).toMatchObject({ ok: true });
    expect(seen).toEqual([`https://lh3.googleusercontent.com/x=d Bearer ${TOKEN}`, `https://video-downloads.googleusercontent.com/y Bearer ${TOKEN}`]);
    seen.length = 0;
    expect(await savePickedMediaItem(test.ctx, { ownerId: ALICE, item, accessToken: TOKEN, fetch: redirecting("https://attacker.example.com/steal") })).toEqual({ ok: false, error: "files.picker_url_not_allowed" });
    expect(seen).toHaveLength(1);
    expect(await savePickedMediaItem(test.ctx, { ownerId: ALICE, item: { ...item, baseUrl: "https://example.com/x" }, accessToken: TOKEN, fetch: redirecting("") })).toEqual({ ok: false, error: "files.picker_url_not_allowed" });
    expect(await savePickedMediaItem(test.ctx, { ownerId: ALICE, item, accessToken: TOKEN, fetch: redirecting("/again", 4) })).toEqual({ ok: false, error: "files.picker_failed" });
  });

  it("answers a broken connection, a timeout, a body cut off on its way, and the save's own refusals", async () => {
    const test = await createTestFiles({ files: { maxFileBytes: 8 } });
    const item: PickedMediaItem = { id: "x", type: "PHOTO", createTime: null, baseUrl: "https://lh3.googleusercontent.com/x", mimeType: "image/jpeg", filename: "x.jpg", width: null, height: null, cameraMake: null, cameraModel: null, video: null };
    const input = { ownerId: ALICE, item, accessToken: TOKEN };

    expect(await savePickedMediaItem(test.ctx, { ...input, fetch: () => Promise.reject(new TypeError("fetch failed")) })).toEqual({ ok: false, error: "files.picker_failed" });
    const hanging = (_input: string | URL | Request, init?: RequestInit): Promise<Response> =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
    expect(await savePickedMediaItem(test.ctx, { ...input, timeoutMs: 20, fetch: hanging })).toEqual({ ok: false, error: "files.picker_timeout" });
    expect(await savePickedMediaItem(test.ctx, { ...input, timeoutMs: 0 })).toEqual({ ok: false, error: "files.invalid_input" });

    const cutOff = (): Promise<Response> => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("abc"));
          controller.error(new TypeError("terminated"));
        },
      });
      return Promise.resolve(new Response(body, { status: 200, headers: { "content-type": "image/jpeg" } }));
    };
    expect(await savePickedMediaItem(test.ctx, { ...input, fetch: cutOff })).toEqual({ ok: false, error: "files.picker_failed" });

    const stalled = (_input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("abc"));
          init?.signal?.addEventListener("abort", () => controller.error(new DOMException("aborted", "AbortError")));
        },
      });
      return Promise.resolve(new Response(body, { status: 200, headers: { "content-type": "image/jpeg" } }));
    };
    expect(await savePickedMediaItem(test.ctx, { ...input, timeoutMs: 30, fetch: stalled })).toEqual({ ok: false, error: "files.picker_timeout" });

    const large = (): Promise<Response> => Promise.resolve(new Response("more than eight bytes", { status: 200, headers: { "content-type": "image/jpeg" } }));
    expect(await savePickedMediaItem(test.ctx, { ...input, fetch: large })).toEqual({ ok: false, error: "files.too_large" });

    const storageFailure = new Error("disk full");
    const failing = (): Promise<Response> => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.error(storageFailure);
        },
      });
      return Promise.resolve(new Response(body, { status: 200, headers: { "content-type": "image/jpeg" } }));
    };
    await expect(savePickedMediaItem(test.ctx, { ...input, fetch: failing })).rejects.toBe(storageFailure);
    expect(await listRows(test.database)).toEqual([]);
  });
});

describe("the fake Picker served on loopback", () => {
  it("lets a browser pick on the picker page and a client download over real HTTP", async () => {
    const test = await createTestFiles();
    const picker = createFakePhotosPicker({ accessToken: TOKEN, pollIntervalSeconds: 2 });
    picker.addItem(VIDEO);
    picker.addItem(PHOTO);
    const served = await picker.serve();
    try {
      const client: PhotosPickerClient = { accessToken: TOKEN, apiUrl: picker.apiUrl() };
      const created = await createPickerSession(client);
      expect(created).toMatchObject({ ok: true, value: { pickerUri: `${served.origin}/pick/fake-session-1`, pollIntervalMs: 2000 } });
      const session = created.ok ? created.value : null;

      const page = await fetch(`${session?.pickerUri ?? ""}/autoclose`);
      const html = await page.text();
      expect(html).toContain('action="/pick/fake-session-1/autoclose"');
      expect(html).toContain("IMG_0001.MOV");
      const done = await fetch(`${session?.pickerUri ?? ""}/autoclose`, { method: "POST", body: new URLSearchParams([["item", PHOTO.id], ["item", "unknown"]]), headers: { "content-type": "application/x-www-form-urlencoded" } });
      expect(done.status).toBe(200);
      expect(picker.sessionIds()).toEqual(["fake-session-1"]);

      const listed = await listPickedMediaItems(client, session?.id ?? "");
      expect(listed.ok && listed.value.map((item) => item.id)).toEqual([PHOTO.id]);
      const saved = await savePickedMediaItem(test.ctx, { ownerId: ALICE, item: (listed.ok ? listed.value : [])[0] as PickedMediaItem, accessToken: TOKEN, isAllowedMediaUrl: (url) => url.origin === served.origin });
      expect(saved).toMatchObject({ ok: true, value: { size: PHOTO.content.length } });
      expect((await fetch(`${served.origin}/pick/missing`)).status).toBe(404);
      expect((await fetch(`${served.origin}/elsewhere`)).status).toBe(404);
    } finally {
      await served.close();
    }
  });

  it("describes an item added without its optional metadata, and takes a Request", async () => {
    const { picker, client } = createPicker();
    picker.addItem({ id: "bare", type: "VIDEO", filename: "bare.mp4", mimeType: "video/mp4", content: new Uint8Array([1, 2, 3]) });
    const created = await createPickerSession(client);
    const sessionId = created.ok ? created.value.id : "";
    picker.pick(sessionId, ["bare", "unknown"]);

    const listed = await listPickedMediaItems(client, sessionId);
    expect(listed).toMatchObject({ ok: true, value: [{ id: "bare", createTime: null, width: null, height: null, video: { fps: null, status: "READY" } }] });
    const response = await picker.fetch(new Request(`https://${FAKE_HOST}/media/0/bare=dv`, { headers: { authorization: `Bearer ${TOKEN}` } }));
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(response.url).toBe(`https://${FAKE_HOST}/media/0/bare=dv`);
  });

  it("refuses unknown items, a wrong suffix and a missing session in its helpers", async () => {
    const { picker } = createPicker();
    picker.addItem(VIDEO);
    expect(() => {
      picker.pick("missing", []);
    }).toThrow("no session missing");
    expect(() => {
      picker.setProcessing("missing", "READY");
    }).toThrow("no item missing");
    const get = (path: string): Promise<Response> => picker.fetch(`https://${FAKE_HOST}${path}`, { headers: { authorization: `Bearer ${TOKEN}` } });
    expect((await get("/media/0/video-1=d")).status).toBe(400);
    expect((await get("/media/0/missing=dv")).status).toBe(404);
    expect((await get("/media/0/video-1")).status).toBe(404);
    expect((await get("/v1/mediaItems?sessionId=missing")).status).toBe(404);
    expect((await picker.fetch(`https://${FAKE_HOST}/v1/mediaItems?sessionId=x`)).status).toBe(401);
    expect((await picker.fetch(`https://${FAKE_HOST}/v1/sessions/x`)).status).toBe(401);
    expect((await get("/v1/unknown")).status).toBe(404);
    expect((await picker.fetch(`https://${FAKE_HOST}/media/0/video-1=dv`)).status).toBe(401);
    expect((await picker.fetch(`https://${FAKE_HOST}/v1/sessions/x`, { headers: { authorization: `Basic ${TOKEN}` } })).status).toBe(401);
  });

  it("accepts the tokens its check accepts, such as those an OAuth fake issued", async () => {
    const issued = new Set(["issued-1", "issued-2"]);
    const picker = createFakePhotosPicker({ accessToken: "unused", isAccessTokenValid: (token) => issued.has(token) });
    const session = (token: string): Promise<Response> => picker.fetch(`https://${FAKE_HOST}/v1/sessions`, { method: "POST", headers: { authorization: `Bearer ${token}` } });

    expect((await session("issued-2")).status).toBe(200);
    expect((await session("unused")).status).toBe(401);
    issued.delete("issued-2");
    expect((await session("issued-2")).status).toBe(401);
  });
});
