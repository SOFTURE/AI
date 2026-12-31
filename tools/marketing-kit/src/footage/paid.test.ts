import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { hashFile } from "./cache.js";
import { createFakeIsolationProvider, createFakeMusicProvider, createFakeSttProvider } from "./fake.js";
import { DEFAULT_TRANSITIONS, type FootageFilm } from "./film.js";
import { estimateFootageFilm, estimateSpeechRanges, findCachedStep, getClipCacheKey, getClipCacheKeyFromHash, getDownloadPath, getIsolatedCache, getEdlPath, getPromptMusicCache, getTranscriptCache, getVideoMusicCache } from "./paid.js";
import { probeFile } from "./probe.js";
import { toPaidAudio } from "./providers.js";

describe("findCachedStep", () => {
  let dir: string;
  const providers = { stt: createFakeSttProvider(), isolation: createFakeIsolationProvider(), music: createFakeMusicProvider() };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "footage-paid-"));
    writeFileSync(join(dir, "talk.mov"), "bytes of talk");
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function film(changes: Partial<FootageFilm> = {}): FootageFilm {
    return {
      id: "street",
      title: "Street",
      format: "9:16",
      language: "en",
      clips: [{ id: "talk", source: join(dir, "talk.mov"), role: "talk", fit: "auto", trim: { start: 0, end: null }, script: null }],
      isolateVoice: false,
      cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
      transitions: DEFAULT_TRANSITIONS,
      music: { source: { kind: "prompt", prompt: "calm" }, volume: 0.35, duckedVolume: 0.1 },
      captions: true,
      endCard: null,
      ...changes,
    };
  }

  const options = () => ({ cacheDir: join(dir, "cache"), providers, buildDir: join(dir, "build") });

  async function cacheTranscript(entry: FootageFilm): Promise<void> {
    const clip = entry.clips[0];
    if (clip === undefined) throw new Error("no clip");
    const { path } = getTranscriptCache(entry, await getClipCacheKey(clip.source, clip), options());
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, "[]");
  }

  it("answers from the cache file the pipeline writes, without network or ffmpeg", async () => {
    expect(await findCachedStep(film(), "transcribe", "talk", options())).toBe(false);
    await cacheTranscript(film());
    expect(await findCachedStep(film(), "transcribe", "talk", options())).toBe(true);
    // Another language is another transcript.
    expect(await findCachedStep(film({ language: "pl" }), "transcribe", "talk", options())).toBe(false);
  });

  it("keys a transcript with key terms apart, and one without them as before", async () => {
    const clip = film().clips[0];
    if (clip === undefined) throw new Error("no clip");
    const clipKey = await getClipCacheKey(clip.source, clip);
    const plain = getTranscriptCache(film(), clipKey, options()).key;
    expect(getTranscriptCache(film({ keyTerms: [] }), clipKey, options()).key).toBe(plain);
    expect(getTranscriptCache(film({ keyTerms: [" ", ""] }), clipKey, options()).key).toBe(plain);
    const named = getTranscriptCache(film({ keyTerms: ["Zakopane", "Acme"] }), clipKey, options()).key;
    expect(named).not.toBe(plain);
    // The same terms in another order, spaced or repeated, are the same transcript.
    expect(getTranscriptCache(film({ keyTerms: [" Acme", "Zakopane", "Acme"] }), clipKey, options()).key).toBe(named);
    expect(getTranscriptCache(film({ keyTerms: ["Acme"] }), clipKey, options()).key).not.toBe(named);
    await cacheTranscript(film());
    expect(await findCachedStep(film({ keyTerms: ["Acme"] }), "transcribe", "talk", options())).toBe(false);
  });

  it("names a downloaded clip with a video extension from a fixed list (issue #1876)", () => {
    const dir = "/build/sources";
    expect(getDownloadPath("https://cdn.example.com/talk.MOV", dir)).toMatch(/^\/build\/sources\/[0-9a-f]{16}-checked\.mov$/);
    expect(getDownloadPath("https://cdn.example.com/talk.webm?x=1", dir)).toMatch(/\.webm$/);
    for (const url of ["https://cdn.example.com/a.m3u8", "https://cdn.example.com/a.m3u", "https://cdn.example.com/a.txt", "https://cdn.example.com/a", "https://cdn.example.com/a.concat"]) {
      expect(getDownloadPath(url, dir)).toMatch(/^\/build\/sources\/[0-9a-f]{16}-checked\.mp4$/);
    }
  });

  it("answers false for an unknown clip, a step the film skips and a URL clip not downloaded yet", async () => {
    await cacheTranscript(film());
    expect(await findCachedStep(film(), "transcribe", "gone", options())).toBe(false);
    expect(await findCachedStep(film(), "isolate", "talk", options())).toBe(false);
    const url = "https://cdn.example.com/talk.mov";
    const remote = film({ clips: [{ id: "talk", source: url, role: "talk", fit: "auto", trim: { start: 0, end: null }, script: null }] });
    expect(await findCachedStep(remote, "transcribe", "talk", options())).toBe(false);
    // Once downloaded into the build folder, the copy's bytes decide.
    const copy = getDownloadPath(url, join(dir, "build", "sources"));
    mkdirSync(join(copy, ".."), { recursive: true });
    writeFileSync(copy, "bytes of talk");
    expect(await findCachedStep(remote, "transcribe", "talk", options())).toBe(true);
  });

  it("knows free music needs nothing, prompt music by its prompt, and scored music only with a cut", async () => {
    expect(await findCachedStep(film({ music: { source: { kind: "none" }, volume: 0.3, duckedVolume: 0.1 } }), "music", "film", options())).toBe(true);
    expect(await findCachedStep(film(), "music", "film", options())).toBe(false);
    const prompt = getPromptMusicCache(film(), options()).path;
    mkdirSync(join(prompt, ".."), { recursive: true });
    writeFileSync(prompt, "music");
    expect(await findCachedStep(film(), "music", "film", options())).toBe(true);

    const scored = film({ music: { source: { kind: "video", description: "", tags: [] }, volume: 0.3, duckedVolume: 0.1 } });
    expect(await findCachedStep(scored, "music", "film", options())).toBe(false);
    // A version 1 file (no ids) and the same cut with ids share the key: music bought for it is not bought again.
    const file = { version: 1, film: "street", segments: [{ clip: "talk", start: 0, end: 2, transition: "cut", motion: "none" }] };
    mkdirSync(join(dir, "build"), { recursive: true });
    writeFileSync(getEdlPath(join(dir, "build"), false), JSON.stringify(file));
    const clip = scored.clips[0];
    if (clip === undefined) throw new Error("no clip");
    const edl = { version: 2 as const, film: "street", segments: [{ id: "s1", clip: "talk", start: 0, end: 2, transition: "cut" as const, motion: "none" as const }] };
    const { path } = getVideoMusicCache(scored, edl, { talk: await getClipCacheKey(clip.source, clip) }, options());
    writeFileSync(path, "music");
    expect(await findCachedStep(scored, "music", "film", options())).toBe(true);
  });
});

describe("toPaidAudio", () => {
  it("takes a provider's plain audio or its audio with a charge", () => {
    const audio = Buffer.from("mp3");
    expect(toPaidAudio(audio)).toEqual({ audio });
    expect(toPaidAudio({ audio, credits: 12 })).toEqual({ audio, credits: 12 });
  });
});

describe("estimateFootageFilm with key terms", () => {
  let dir: string;
  const providers = { stt: createFakeSttProvider(), isolation: createFakeIsolationProvider(), music: createFakeMusicProvider() };
  const rates = { transcribe: 2, isolate: 1, music: 5, keyTerms: 0.5 };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "footage-estimate-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function film(source: string, changes: Partial<FootageFilm> = {}): FootageFilm {
    return {
      id: "street",
      title: "Street",
      format: "9:16",
      language: "en",
      clips: [{ id: "talk", source, role: "talk", fit: "auto", trim: { start: 0, end: null }, script: null }],
      isolateVoice: false,
      cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
      transitions: DEFAULT_TRANSITIONS,
      music: { source: { kind: "none" }, volume: 0.35, duckedVolume: 0.1 },
      captions: true,
      endCard: null,
      ...changes,
    };
  }

  it("fails on key terms over Scribe's limits before probing anything", async () => {
    const result = await estimateFootageFilm(film(join(dir, "missing.mov"), { keyTerms: ["one two three four five six"] }), { cacheDir: join(dir, "cache"), providers, rates });
    expect(result).toEqual({ ok: false, error: 'footage film street: key term "one two three four five six": 6 words, at most 5.' });
  });

  const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;

  it.runIf(hasFfmpeg)("adds the keyterm surcharge to transcription only when the film has key terms", async () => {
    const source = join(dir, "talk.mp4");
    const made = spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=c=black:s=108x192:d=2", "-f", "lavfi", "-i", "sine=d=2", "-shortest", "-pix_fmt", "yuv420p", source]);
    expect(made.status).toBe(0);
    const options = { cacheDir: join(dir, "cache"), providers, rates };
    const plain = await estimateFootageFilm(film(source), options);
    const named = await estimateFootageFilm(film(source, { keyTerms: ["Acme"] }), options);
    if (!plain.ok || !named.ok) throw new Error("expected estimates");
    const units = plain.value.items[0]?.units ?? 0;
    expect(plain.value.totalCredits).toBe(Math.round(units * 2 * 100) / 100);
    expect(named.value.totalCredits).toBe(Math.round(units * 2.5 * 100) / 100);
    const withoutSurcharge = { transcribe: rates.transcribe, isolate: rates.isolate, music: rates.music };
    const unpriced = await estimateFootageFilm(film(source, { keyTerms: ["Acme"] }), { ...options, rates: withoutSurcharge });
    expect(unpriced.ok && unpriced.value.totalCredits).toBe(plain.value.totalCredits);
  });
});

describe("estimateFootageFilm with known files", () => {
  let dir: string;
  const providers = { stt: createFakeSttProvider(), isolation: createFakeIsolationProvider(), music: createFakeMusicProvider() };
  const rates = { transcribe: 2, isolate: 1, music: 5 };
  const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;
  const SHA_A = "a".repeat(64);

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "footage-estimate-known-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function film(clips: { id: string; source: string; role?: "talk" | "broll"; trim?: { start: number; end: number | null } }[], changes: Partial<FootageFilm> = {}): FootageFilm {
    return {
      id: "street",
      title: "Street",
      format: "9:16",
      language: "en",
      clips: clips.map((clip) => ({ id: clip.id, source: clip.source, role: clip.role ?? "talk", fit: "auto", trim: clip.trim ?? { start: 0, end: null }, script: null })),
      isolateVoice: false,
      cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
      transitions: DEFAULT_TRANSITIONS,
      music: { source: { kind: "none" }, volume: 0.35, duckedVolume: 0.1 },
      captions: true,
      endCard: null,
      ...changes,
    };
  }

  /** A file ffprobe cannot read: an estimate that answers for it started no probe. */
  function writeUnreadable(name: string): string {
    const path = join(dir, name);
    writeFileSync(path, "not a video");
    return path;
  }

  function makeClip(name: string, seconds: number): string {
    const path = join(dir, name);
    const made = spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `color=c=black:s=108x192:d=${String(seconds)}`, "-f", "lavfi", "-i", `sine=d=${String(seconds)}`, "-shortest", "-pix_fmt", "yuv420p", path]);
    expect(made.status).toBe(0);
    return path;
  }

  it("builds the same clip key from a file's hash as from the file", async () => {
    const path = writeUnreadable("bytes.mov");
    const trim = { start: 0, end: null };
    expect(getClipCacheKeyFromHash(await hashFile(path), { trim })).toBe(await getClipCacheKey(path, { trim }));
  });

  it("prices clips from their known lengths and hashes without probing or reading them", async () => {
    const talk = writeUnreadable("talk.mov");
    const broll = writeUnreadable("broll.mov");
    const footage = film([
      { id: "talk", source: talk },
      { id: "broll", source: broll, role: "broll" },
    ]);
    const options = { cacheDir: join(dir, "cache"), providers, rates };
    const withoutFacts = await estimateFootageFilm(footage, options);
    expect(withoutFacts.ok).toBe(false);
    const result = await estimateFootageFilm(footage, { ...options, knownFiles: { talk: { duration: 2.5004, sha256: SHA_A }, broll: { duration: 4 } } });
    expect(result).toEqual({ ok: true, value: { items: [{ step: "transcribe", item: "talk", provider: providers.stt.id, units: 2.5, unit: "seconds", credits: 5, cached: false }], totalCredits: 5 } });
  });

  it("finds a cached transcript and a cleaned voice under the known hash, and misses them under another", async () => {
    const talk = writeUnreadable("talk.mov");
    const footage = film([{ id: "talk", source: talk }], { isolateVoice: true });
    const options = { cacheDir: join(dir, "cache"), providers, rates };
    const clipKey = getClipCacheKeyFromHash(await hashFile(talk), { trim: { start: 0, end: null } });
    const transcript = getTranscriptCache(footage, clipKey, options);
    const isolated = getIsolatedCache(footage, clipKey, options);
    if (isolated === null) throw new Error("expected an isolation entry");
    mkdirSync(dirname(transcript.path), { recursive: true });
    writeFileSync(transcript.path, "{}");
    writeFileSync(isolated.path, "mp3");
    const hit = await estimateFootageFilm(footage, { ...options, knownFiles: { talk: { duration: 3, sha256: await hashFile(talk) } } });
    expect(hit.ok && hit.value.items.map((item) => [item.step, item.cached, item.credits])).toEqual([
      ["isolate", true, 0],
      ["transcribe", true, 0],
    ]);
    const miss = await estimateFootageFilm(footage, { ...options, knownFiles: { talk: { duration: 3, sha256: SHA_A } } });
    expect(miss.ok && miss.value.items.map((item) => [item.step, item.cached, item.credits])).toEqual([
      ["isolate", false, 3],
      ["transcribe", false, 6],
    ]);
  });

  it("still fails on a clip whose file is gone, whatever is known of it", async () => {
    const gone = join(dir, "gone.mov");
    const result = await estimateFootageFilm(film([{ id: "talk", source: gone }]), { cacheDir: join(dir, "cache"), providers, rates, knownFiles: { talk: { duration: 3, sha256: SHA_A } } });
    expect(result).toEqual({ ok: false, error: `clip "talk": no file at ${gone}` });
  });

  it("checks the trim against the known length and names every problem", async () => {
    const footage = film([
      { id: "c1", source: writeUnreadable("c1.mov"), trim: { start: 5, end: null } },
      { id: "c2", source: writeUnreadable("c2.mov"), trim: { start: 1, end: 1.1 } },
    ]);
    const result = await estimateFootageFilm(footage, { cacheDir: join(dir, "cache"), providers, rates, knownFiles: { c1: { duration: 3, sha256: SHA_A }, c2: { duration: 3, sha256: SHA_A } } });
    expect(result).toEqual({ ok: false, error: 'clip "c1": trim.start 5 s is past the clip\'s end (3.00 s)\nclip "c2": shorter than 0.3 s after the trim' });
  });

  it("uses the known length up to the trim's end", async () => {
    const footage = film([{ id: "talk", source: writeUnreadable("talk.mov"), trim: { start: 1, end: 2.5 } }]);
    const result = await estimateFootageFilm(footage, { cacheDir: join(dir, "cache"), providers, rates, knownFiles: { talk: { duration: 10, sha256: SHA_A } } });
    expect(result.ok && result.value).toEqual({ items: [{ step: "transcribe", item: "talk", provider: providers.stt.id, units: 1.5, unit: "seconds", credits: 3, cached: false }], totalCredits: 3 });
  });

  it.each([
    ["a length of 0", { duration: 0, sha256: SHA_A }],
    ["a negative length", { duration: -1, sha256: SHA_A }],
    ["a length that is not a number", { duration: Number.NaN, sha256: SHA_A }],
    ["an infinite length", { duration: Number.POSITIVE_INFINITY, sha256: SHA_A }],
    ["no length", { sha256: SHA_A }],
  ])("probes a clip known with %s", async (_name, known) => {
    const talk = writeUnreadable("talk.mov");
    const result = await estimateFootageFilm(film([{ id: "talk", source: talk }]), { cacheDir: join(dir, "cache"), providers, rates, knownFiles: { talk: known } });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain(`clip "talk": `);
    expect(!result.ok && result.error).toContain(talk);
  });

  it.runIf(hasFfmpeg)("answers the same estimate with a clip's true facts as without them, cached or not", async () => {
    const talk = makeClip("talk.mp4", 2);
    const second = makeClip("second.mp4", 3);
    const broll = makeClip("broll.mp4", 1);
    const footage = film(
      [
        { id: "talk", source: talk },
        { id: "second", source: second, trim: { start: 0.5, end: 2 } },
        { id: "broll", source: broll, role: "broll" },
      ],
      { isolateVoice: true, music: { source: { kind: "prompt", prompt: "calm" }, volume: 0.35, duckedVolume: 0.1 } },
    );
    const options = { cacheDir: join(dir, "cache"), providers, rates };
    const knownFiles: Record<string, { duration: number; sha256: string }> = {};
    for (const [id, path] of [["talk", talk], ["second", second], ["broll", broll]] as const) {
      const probed = await probeFile(path);
      if (!probed.ok) throw new Error(probed.error);
      knownFiles[id] = { duration: probed.probe.duration, sha256: await hashFile(path) };
    }
    const fresh = await estimateFootageFilm(footage, options);
    expect(fresh.ok && fresh.value.items.length).toBe(5);
    expect(await estimateFootageFilm(footage, { ...options, knownFiles })).toEqual(fresh);
    const transcript = getTranscriptCache(footage, await getClipCacheKey(talk, { trim: { start: 0, end: null } }), options);
    mkdirSync(dirname(transcript.path), { recursive: true });
    writeFileSync(transcript.path, "{}");
    const cached = await estimateFootageFilm(footage, options);
    expect(cached.ok && cached.value.items.filter((item) => item.cached).map((item) => `${item.step}:${item.item}`)).toEqual(["transcribe:talk"]);
    expect(await estimateFootageFilm(footage, { ...options, knownFiles })).toEqual(cached);
  });

  it.runIf(hasFfmpeg)("hashes a talking clip whose known hash is not a SHA-256, and probes one known only by its hash", async () => {
    const talk = makeClip("talk.mp4", 2);
    const footage = film([{ id: "talk", source: talk }]);
    const options = { cacheDir: join(dir, "cache"), providers, rates };
    const transcript = getTranscriptCache(footage, await getClipCacheKey(talk, { trim: { start: 0, end: null } }), options);
    mkdirSync(dirname(transcript.path), { recursive: true });
    writeFileSync(transcript.path, "{}");
    const plain = await estimateFootageFilm(footage, options);
    expect(plain.ok && plain.value.items[0]?.cached).toBe(true);
    for (const sha256 of ["", "ABC", "A".repeat(64), "a".repeat(63), `${"a".repeat(64)}0`]) {
      expect(await estimateFootageFilm(footage, { ...options, knownFiles: { talk: { duration: plain.ok ? (plain.value.items[0]?.units ?? 0) : 0, sha256 } } })).toEqual(plain);
    }
    expect(await estimateFootageFilm(footage, { ...options, knownFiles: { talk: { sha256: await hashFile(talk) } } })).toEqual(plain);
    expect(await estimateFootageFilm(footage, { ...options, knownFiles: { other: { duration: 9, sha256: SHA_A } } })).toEqual(plain);
  });
});

describe("estimateFootageFilm with a URL clip", () => {
  let dir: string;
  let server: Server;
  let requests: number;
  let url: string;
  const providers = { stt: createFakeSttProvider(), isolation: createFakeIsolationProvider(), music: createFakeMusicProvider() };
  const rates = { transcribe: 2, isolate: 1, music: 5 };
  const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "footage-estimate-url-"));
    requests = 0;
    server = createServer((_request, response) => {
      requests += 1;
      response.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("expected a port");
    url = `http://127.0.0.1:${String(address.port)}/talk.mp4`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => { resolve(); }));
    rmSync(dir, { recursive: true, force: true });
  });

  function film(source: string): FootageFilm {
    return {
      id: "street",
      title: "Street",
      format: "9:16",
      language: "en",
      clips: [{ id: "talk", source, role: "talk", fit: "auto", trim: { start: 0, end: null }, script: null }],
      isolateVoice: false,
      cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
      transitions: DEFAULT_TRANSITIONS,
      music: { source: { kind: "none" }, volume: 0.35, duckedVolume: 0.1 },
      captions: true,
      endCard: null,
    };
  }

  it("refuses a clip that is not downloaded yet without reading its URL", async () => {
    const options = { cacheDir: join(dir, "cache"), buildDir: join(dir, "build"), providers, rates };
    const error = 'clip "talk": not downloaded yet; prepareFootage downloads and checks it before an estimate.';
    expect(await estimateFootageFilm(film(url), options)).toEqual({ ok: false, error });
    expect(await estimateSpeechRanges(film(url), options)).toEqual({ ok: false, error });
    expect(await estimateFootageFilm(film(url), { cacheDir: join(dir, "cache"), providers, rates })).toEqual({ ok: false, error });
    expect(requests).toBe(0);
  });

  it.runIf(hasFfmpeg)("prices a downloaded clip from its checked copy", async () => {
    const source = join(dir, "talk.mp4");
    const made = spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=c=black:s=108x192:d=2", "-f", "lavfi", "-i", "sine=d=2", "-shortest", "-pix_fmt", "yuv420p", source]);
    expect(made.status).toBe(0);
    const buildDir = join(dir, "build");
    mkdirSync(join(buildDir, "sources"), { recursive: true });
    copyFileSync(source, getDownloadPath(url, join(buildDir, "sources")));
    const estimate = await estimateFootageFilm(film(url), { cacheDir: join(dir, "cache"), buildDir, providers, rates });
    if (!estimate.ok) throw new Error(estimate.error);
    expect(estimate.value.items.map((item) => item.step)).toEqual(["transcribe"]);
    expect(estimate.value.items[0]?.units).toBeGreaterThan(1.9);
    expect(requests).toBe(0);
  });
});
