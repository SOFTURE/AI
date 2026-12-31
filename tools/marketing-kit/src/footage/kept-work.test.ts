import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createFileHasher, getCommandKey, getKeptKey, hasKeptFile, placeKeptFile, readKeptNote, tryWriteKeptNote, writeKeptNote } from "./kept-work.js";

describe("kept work", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "footage-kept-work-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("reads each file once however often its hash is asked, and passes a read's failure on", async () => {
    const file = join(dir, "clip.bin");
    writeFileSync(file, "abc");
    const hasher = createFileHasher();
    const [first, second] = await Promise.all([hasher.hash(file), hasher.hash(file)]);
    expect(first).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(second).toBe(first);
    expect(hasher.reads).toBe(1);
    await expect(hasher.hash(join(dir, "gone.bin"))).rejects.toThrow(/gone\.bin/);
    expect(hasher.reads).toBe(2);

    // A vouched file is never read: its key stands in, marked so it cannot be taken for a hash of bytes.
    const vouching = createFileHasher(undefined, { [file]: "k1" });
    expect(await vouching.hash(file)).toBe("vouched:k1");
    expect(vouching.reads).toBe(0);
  });

  it("keys parts by their content: 32 hex digits, the same for the same parts, another for any change", () => {
    const key = getKeptKey({ kind: "piece", at: 1.5 });
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(getKeptKey({ kind: "piece", at: 1.5 })).toBe(key);
    expect(getKeptKey({ kind: "piece", at: 1.6 })).not.toBe(key);
  });

  it("keys a command by its arguments and its input files' bytes, not by the name it writes to or a file's path", async () => {
    const clip = join(dir, "clip.mp4");
    writeFileSync(clip, "picture");
    const key = (args: string[], output: string): Promise<string> => getCommandKey({ kind: "piece", args, output, resolve: (path) => join(dir, path), hasher: createFileHasher() });
    const base = await key(["-ss", "1", "-i", "clip.mp4", "-f", "lavfi", "-i", "color=c=black", "out.mp4"], "out.mp4");
    expect(await key(["-ss", "1", "-i", "clip.mp4", "-f", "lavfi", "-i", "color=c=black", "other.mp4"], "other.mp4")).toBe(base);
    expect(await key(["-ss", "2", "-i", "clip.mp4", "-f", "lavfi", "-i", "color=c=black", "out.mp4"], "out.mp4")).not.toBe(base);
    expect(await key(["-ss", "1", "-i", "clip.mp4", "-f", "lavfi", "-i", "color=c=white", "out.mp4"], "out.mp4")).not.toBe(base);
    expect(await getCommandKey({ kind: "frame", args: ["-ss", "1", "-i", "clip.mp4", "-f", "lavfi", "-i", "color=c=black", "out.mp4"], output: "out.mp4", resolve: (path) => join(dir, path), hasher: createFileHasher() })).not.toBe(base);
    writeFileSync(clip, "another picture");
    expect(await key(["-ss", "1", "-i", "clip.mp4", "-f", "lavfi", "-i", "color=c=black", "out.mp4"], "out.mp4")).not.toBe(base);
  });

  it("answers a note only under the key it was written with, and nothing for a missing or broken file", () => {
    const note = join(dir, "notes", "clip.kept.json");
    expect(readKeptNote(note, "k1")).toBeNull();
    writeKeptNote(note, "k1", { level: -23.5 });
    expect(readKeptNote(note, "k1")).toEqual({ level: -23.5 });
    expect(readKeptNote(note, "k2")).toBeNull();
    expect(readdirSync(join(dir, "notes"))).toEqual(["clip.kept.json"]);
    writeFileSync(note, "{ half a");
    expect(readKeptNote(note, "k1")).toBeNull();
  });

  it("removes a note it cannot write instead of failing, so the step it saved runs again", () => {
    const note = join(dir, "notes", "clip.kept.json");
    expect(tryWriteKeptNote(note, "k1", 1)).toBe(true);
    expect(readKeptNote(note, "k1")).toBe(1);
    // A value JSON cannot carry: the write fails and the old note goes.
    expect(tryWriteKeptNote(note, "k1", 2n)).toBe(false);
    expect(existsSync(note)).toBe(false);
    // A file where the folder should be: nothing to write or remove, and no error.
    writeFileSync(join(dir, "blocked"), "in the way");
    expect(tryWriteKeptNote(join(dir, "blocked", "clip.kept.json"), "k1", 1)).toBe(false);
  });

  it("places a kept file as a link to the same bytes, replacing what was there, and takes only a file with bytes", () => {
    const kept = join(dir, "kept", "a.mp4");
    writeKeptNote(join(dir, "kept", "seed.json"), "k", true);
    writeFileSync(kept, "piece");
    const placed = join(dir, "run", "pieces", "piece-0000.mp4");
    placeKeptFile(kept, placed);
    writeFileSync(kept.replace("a.mp4", "b.mp4"), "other piece");
    placeKeptFile(kept.replace("a.mp4", "b.mp4"), placed);
    expect(readFileSync(placed, "utf8")).toBe("other piece");
    expect(statSync(placed).ino).toBe(statSync(kept.replace("a.mp4", "b.mp4")).ino);
    expect(readFileSync(kept, "utf8")).toBe("piece");
    expect(hasKeptFile(kept)).toBe(true);
    expect(hasKeptFile(join(dir, "kept"))).toBe(false);
    expect(hasKeptFile(join(dir, "kept", "gone.mp4"))).toBe(false);
    writeFileSync(kept, "");
    expect(hasKeptFile(kept)).toBe(false);
    expect(existsSync(kept)).toBe(true);
  });
});
