import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { renderFootageDraft, type FootageDraft } from "./draft.js";
import type { Edl } from "./edl.js";
import { DEFAULT_TRANSITIONS, type FootageFilm } from "./film.js";
import type { PreparedClip } from "./pipeline.js";
import type { FootageProbe } from "./probe.js";
import { DRAFT_FILTERS, readFfmpegListing } from "./tools.js";

const film: FootageFilm = {
  id: "street",
  title: "Street",
  format: "9:16",
  language: "pl",
  clips: [],
  isolateVoice: false,
  cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
  transitions: DEFAULT_TRANSITIONS,
  music: { source: { kind: "none" }, volume: 0.35, duckedVolume: 0.1 },
  captions: true,
  endCard: null,
};

/** Six segments: two pieces of four and two. */
const cut: Edl = {
  version: 2,
  film: "street",
  segments: [
    { id: "s1", clip: "talk", start: 0.2, end: 0.8, transition: "cut", motion: "none" },
    { id: "s2", clip: "talk", start: 1, end: 1.6, transition: "zoom", motion: "none" },
    { id: "r1", clip: "street", start: 0, end: 0.8, transition: "fade", motion: "kenburns" },
    { id: "s3", clip: "talk", start: 2, end: 2.6, transition: "cut", motion: "none" },
    { id: "s4", clip: "talk", start: 2.8, end: 3.4, transition: "zoom", motion: "none" },
    { id: "r2", clip: "street", start: 1, end: 1.8, transition: "cut", motion: "none" },
  ],
};

const ffmpegFilters = (() => {
  const result = spawnSync("ffmpeg", ["-hide_banner", "-filters"], { encoding: "utf8" });
  return result.status === 0 ? readFfmpegListing(result.stdout) : new Set<string>();
})();
const canDraft = DRAFT_FILTERS.every((filter) => ffmpegFilters.has(filter));

describe.skipIf(!canDraft)("renderFootageDraft with kept pieces", () => {
  let dir = "";
  afterEach(() => {
    if (dir.length > 0) rmSync(dir, { recursive: true, force: true });
  });

  function makeClip(name: string, source: string): string {
    const file = join(dir, `${name}.mp4`);
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `${source}=s=1080x1920:r=30:d=4`, "-f", "lavfi", "-i", "sine=d=4", "-c:v", "libx264", "-preset", "ultrafast", "-g", "15", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", file]);
    if (made.status !== 0) throw new Error(`making the test clip ${name} failed: ${made.stderr.toString()}`);
    return file;
  }

  /** The checksum of every decoded frame of the picture: two drafts with the same lines show the same pixels. */
  function readFrames(file: string): string {
    const read = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-map", "0:v", "-f", "framemd5", "-"], { encoding: "utf8" });
    if (read.status !== 0) throw new Error(`reading the frames of ${file} failed: ${read.stderr}`);
    return read.stdout;
  }

  interface Fixture {
    talk: string;
    kept: string;
    lines: string[];
    draft: (name: string, edl: Edl, options?: { isKept?: boolean; maxBytes?: number; talkKey?: string }) => Promise<FootageDraft>;
    dir: string;
  }

  function makeFixture(): Fixture {
    dir = mkdtempSync(join(tmpdir(), "footage-kept-pieces-"));
    const talk = makeClip("talk", "testsrc2");
    const street = makeClip("street", "smptebars");
    const probe = {} as FootageProbe; // The draft never reads the probe.
    const clip = (id: string, file: string, role: "talk" | "broll"): PreparedClip => ({ clip: { id, source: file, role, fit: "auto", trim: { start: 0, end: null }, script: null }, source: file, probe, file, duration: 4 });
    const kept = join(dir, "build", "draft-pieces");
    const lines: string[] = [];
    const draft: Fixture["draft"] = async (name, edl, options = {}) => {
      const drafted = await renderFootageDraft(
        film,
        [options.talkKey === undefined ? clip("talk", talk, "talk") : { ...clip("talk", talk, "talk"), contentKey: options.talkKey }, clip("street", street, "broll")],
        { kind: "ready", words: { talk: [{ text: "Hello", start: 0.3, end: 0.6 }, { text: "draft.", start: 1.05, end: 1.4 }] }, speech: { talk, street } },
        edl,
        { buildDir: join(dir, "build"), output: join(dir, "out", `${name}.mp4`), log: (line) => lines.push(line), assembly: "pieces", ...(options.isKept === false ? {} : { keptPiecesDir: kept }), ...(options.maxBytes === undefined ? {} : { keptPiecesMaxBytes: options.maxBytes }) },
      );
      if (!drafted.ok) throw new Error(drafted.error);
      return drafted.value;
    };
    return { talk, kept, lines, draft, dir };
  }

  it("draws no piece of a cut it drafted before, and shows the same frames as a draft that keeps nothing", async () => {
    const { kept, lines, draft } = makeFixture();
    const first = await draft("first", cut);
    expect(first).toMatchObject({ pieces: 2, piecesKept: 0 });
    expect(listPieces(kept)).toHaveLength(2);

    const second = await draft("second", cut);
    expect(second).toMatchObject({ pieces: 2, piecesKept: 2 });
    expect(lines).toContain("draft: 2 of 2 pieces kept from the draft before.");
    expect(listPieces(kept)).toHaveLength(2);

    const plain = await draft("plain", cut, { isKept: false });
    expect(plain).toMatchObject({ pieces: 2, piecesKept: 0 });
    const frames = readFrames(plain.output);
    expect(frames.split("\n").filter((line) => !line.startsWith("#") && line.length > 0)).toHaveLength(Math.round(plain.seconds * 30));
    expect(readFrames(first.output)).toBe(frames);
    expect(readFrames(second.output)).toBe(frames);
  }, 120_000);

  it("draws only the piece whose segment changed and drops the piece no draft uses any more", async () => {
    const { kept, draft } = makeFixture();
    await draft("first", cut);
    const before = listPieces(kept);

    const moved: Edl = { ...cut, segments: cut.segments.map((segment) => (segment.id === "r2" ? { ...segment, end: 2 } : segment)) };
    const second = await draft("second", moved);
    expect(second).toMatchObject({ pieces: 2, piecesKept: 1 });
    const after = listPieces(kept);
    expect(after).toHaveLength(2);
    expect(after.filter((name) => before.includes(name))).toHaveLength(1);

    const plain = await draft("plain", moved, { isKept: false });
    expect(readFrames(second.output)).toBe(readFrames(plain.output));
  }, 120_000);

  it("draws every piece again when a clip's file has other bytes under the same path", async () => {
    const { talk, draft } = makeFixture();
    await draft("first", cut);
    const remade = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=1080x1920:r=30:d=4", "-f", "lavfi", "-i", "sine=d=4", "-c:v", "libx264", "-preset", "ultrafast", "-g", "15", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", talk]);
    expect(remade.status).toBe(0);
    // Both pieces read the talk clip, so neither is kept.
    expect(await draft("second", cut)).toMatchObject({ pieces: 2, piecesKept: 0 });
  }, 120_000);

  const listPieces = (kept: string): string[] => readdirSync(kept).filter((name) => name.endsWith(".piece.mp4")).sort();

  it("draws a kept piece again when its file is empty, damaged or gone, and removes files left by a draft that died", async () => {
    const { kept, draft } = makeFixture();
    const first = await draft("first", cut);
    const frames = readFrames(first.output);
    const [one, two] = listPieces(kept) as [string, string];
    writeFileSync(join(kept, one), "");
    writeFileSync(join(kept, "0000.1234.part.mp4"), "half a piece");
    expect(await draft("second", cut)).toMatchObject({ pieces: 2, piecesKept: 1 });
    expect(existsSync(join(kept, "0000.1234.part.mp4"))).toBe(false);

    // The same length, other bytes: only the noted SHA-256 tells.
    const bytes = readFileSync(join(kept, two));
    bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 0xff;
    writeFileSync(join(kept, two), bytes);
    rmSync(join(kept, one));
    const third = await draft("third", cut);
    expect(third).toMatchObject({ pieces: 2, piecesKept: 0 });
    expect(readFrames(third.output)).toBe(frames);
    expect(listPieces(kept)).toEqual([one, two]);

    // A piece without its note is not taken either.
    rmSync(join(kept, one.replace(".piece.mp4", ".piece.json")));
    expect(await draft("fourth", cut)).toMatchObject({ pieces: 2, piecesKept: 1 });
  }, 120_000);

  it("drafts as without the folder when the folder cannot be made, and keeps nothing past keptPiecesMaxBytes", async () => {
    const { kept, draft, dir: root } = makeFixture();
    // A file where the folder should be: nothing can be kept, and the draft is still made.
    mkdirSync(join(root, "build"), { recursive: true });
    writeFileSync(kept, "in the way");
    const blocked = await draft("blocked", cut);
    expect(blocked).toMatchObject({ pieces: 2, piecesKept: 0 });
    rmSync(kept);

    const limited = await draft("limited", cut, { maxBytes: 1 });
    expect(limited).toMatchObject({ pieces: 2, piecesKept: 0 });
    expect(listPieces(kept)).toHaveLength(1);
    expect(await draft("again", cut, { maxBytes: 1 })).toMatchObject({ pieces: 2, piecesKept: 1 });
    expect(readFrames(limited.output)).toBe(readFrames(blocked.output));
  }, 120_000);

  it("knows a prepared clip by its content key without reading it: the same key keeps the pieces, another draws them", async () => {
    const { talk, draft } = makeFixture();
    await draft("first", cut, { talkKey: "0a1b2c3d4e5f6a7b" });
    // Other bytes under the path, the key the caller vouches for unchanged: the clip is not read, the pieces are kept.
    appendFileSync(talk, Buffer.from([0, 0, 0, 8, 0x66, 0x72, 0x65, 0x65]));
    expect(await draft("second", cut, { talkKey: "0a1b2c3d4e5f6a7b" })).toMatchObject({ pieces: 2, piecesKept: 2 });
    expect(await draft("third", cut, { talkKey: "ffffffffffffffff" })).toMatchObject({ pieces: 2, piecesKept: 0 });
    // Without a key the bytes decide, and they are not the first draft's.
    expect(await draft("fourth", cut)).toMatchObject({ pieces: 2, piecesKept: 0 });
  }, 120_000);

  it("keeps nothing and makes no folder without keptPiecesDir", async () => {
    const { kept, draft } = makeFixture();
    expect(await draft("first", cut, { isKept: false })).toMatchObject({ pieces: 2, piecesKept: 0 });
    expect(existsSync(kept)).toBe(false);
  }, 120_000);
});
