import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { runFfmpeg, probeFile } = vi.hoisted(() => ({ runFfmpeg: vi.fn(), probeFile: vi.fn() }));
vi.mock("./process.js", () => ({ runFfmpeg }));
vi.mock("./probe.js", () => ({ probeFile }));

const { extractFrames } = await import("./frames.js");

/** The seek of one ffmpeg call (`-ss <seconds>`). */
function getSeek(args: string[]): number {
  return Number(args[args.indexOf("-ss") + 1]);
}

/** ffmpeg 7+ past the video's last picture: exits 234 and writes nothing. */
const PAST_THE_END = "A frame: ffmpeg ended with code 234 (signal -): Could not open encoder before EOF.";

let outDir: string;

beforeEach(() => {
  outDir = mkdtempSync(join(tmpdir(), "frames-fallback-"));
  probeFile.mockResolvedValue({ ok: true, probe: { duration: 0.105 } });
});

afterEach(() => {
  rmSync(outDir, { recursive: true, force: true });
  vi.resetAllMocks();
});

/** A fake ffmpeg that writes the frame for the seeks `writes` accepts and fails the others the way `fail` says. */
function fakeFfmpeg(writes: (seconds: number) => boolean, fail: "throw" | "silent" = "throw"): void {
  runFfmpeg.mockImplementation((_step: string, args: string[]) => {
    if (writes(getSeek(args))) {
      writeFileSync(args[args.length - 1] as string, "jpg");
      return Promise.resolve();
    }
    return fail === "throw" ? Promise.reject(new Error(PAST_THE_END)) : Promise.resolve();
  });
}

describe("extractFrames past the end of the video stream", () => {
  it("takes the first picture instead of a frame ffmpeg cannot seek to", async () => {
    fakeFfmpeg((seconds) => seconds < 0.05);
    const sheet = await extractFrames("/c/short.mov", { count: 2 }, { outDir });
    expect(sheet).toEqual({ ok: true, frames: [{ file: join(outDir, "frame-001.jpg"), seconds: 0.026 }, { file: join(outDir, "frame-002.jpg"), seconds: 0 }] });
    expect(runFfmpeg.mock.calls.map(([, args]) => getSeek(args as string[]))).toEqual([0.026, 0.079, 0]);
  });

  it("keeps one first-picture frame when several seeks fail", async () => {
    fakeFfmpeg((seconds) => seconds === 0);
    const sheet = await extractFrames("/c/short.mov", { count: 4 }, { outDir });
    expect(sheet).toEqual({ ok: true, frames: [{ file: join(outDir, "frame-001.jpg"), seconds: 0 }] });
    expect(runFfmpeg.mock.calls.map(([, args]) => getSeek(args as string[]))).toEqual([0.013, 0, 0.039, 0.066, 0.092]);
  });

  it("answers ffmpeg's sentence when not even the first picture can be written", async () => {
    fakeFfmpeg(() => false);
    expect(await extractFrames("/c/broken.mov", { count: 2 }, { outDir })).toEqual({ ok: false, error: PAST_THE_END });
  });

  it("does not retry a frame that already was at 0 s", async () => {
    probeFile.mockResolvedValue({ ok: true, probe: { duration: 0.01 } });
    fakeFfmpeg(() => false);
    expect(await extractFrames("/c/one-picture.mov", { count: 1 }, { outDir })).toEqual({ ok: false, error: PAST_THE_END });
    expect(runFfmpeg.mock.calls.map(([, args]) => getSeek(args as string[]))).toEqual([0]);
  });

  it("treats an exit without a written file (ffmpeg 6) as a failed frame", async () => {
    fakeFfmpeg((seconds) => seconds === 0, "silent");
    const sheet = await extractFrames("/c/short.mov", { count: 1 }, { outDir });
    expect(sheet).toEqual({ ok: true, frames: [{ file: join(outDir, "frame-001.jpg"), seconds: 0 }] });
    fakeFfmpeg(() => false, "silent");
    expect(await extractFrames("/c/short.mov", { count: 1 }, { outDir: join(outDir, "again") })).toEqual({ ok: false, error: `A frame of /c/short.mov at 0 s: ffmpeg wrote no file.` });
  });

  it("still rejects when the caller aborts", async () => {
    const controller = new AbortController();
    runFfmpeg.mockImplementation(() => {
      controller.abort();
      return Promise.reject(new Error("aborted"));
    });
    await expect(extractFrames("/c/short.mov", { count: 2 }, { outDir, signal: controller.signal })).rejects.toThrow("aborted");
    expect(runFfmpeg).toHaveBeenCalledTimes(1);
  });

  it("answers the probe's failure without running ffmpeg", async () => {
    probeFile.mockResolvedValue({ ok: false, error: "no duration" });
    expect(await extractFrames("/c/short.mov", { count: 2 }, { outDir })).toEqual({ ok: false, error: "no duration" });
    expect(runFfmpeg).not.toHaveBeenCalled();
  });
});
