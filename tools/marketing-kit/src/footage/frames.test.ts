import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { buildFrameArgs, extractFrames, getFrameTimes, MAX_FRAMES } from "./frames.js";

describe("getFrameTimes", () => {
  it("takes count frames at the middles of equal parts", () => {
    expect(getFrameTimes(10, { count: 4 })).toEqual([1.25, 3.75, 6.25, 8.75]);
  });

  it("takes one frame every few seconds, from the first half step", () => {
    expect(getFrameTimes(7, { everySeconds: 2 })).toEqual([1, 3, 5]);
    expect(getFrameTimes(1, { everySeconds: 2 })).toEqual([0.99]);
  });

  it("caps a long sheet and answers nothing for an empty clip", () => {
    expect(getFrameTimes(1000, { everySeconds: 1 })).toHaveLength(MAX_FRAMES);
    expect(getFrameTimes(0, { count: 3 })).toEqual([]);
  });
});

describe("buildFrameArgs and extractFrames", () => {
  it("writes one scaled JPG frame", () => {
    expect(buildFrameArgs("/c/talk.mp4", 2.5, 360, "/f/frame-001.jpg")).toEqual(["-v", "error", "-y", "-ss", "2.5", "-i", "/c/talk.mp4", "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "3", "/f/frame-001.jpg"]);
  });

  it("refuses a spacing that takes no frame", async () => {
    expect(await extractFrames("/c/talk.mp4", { count: 0 }, { outDir: "/f" })).toEqual({ ok: false, error: "frames: count must be at least 1, everySeconds above 0" });
  });
});

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;

/** ffmpeg with errors only; throws on a failed fixture step. */
function ffmpeg(args: string[]): void {
  const run = spawnSync("ffmpeg", ["-v", "error", "-y", ...args]);
  if (run.status !== 0) throw new Error(`fixture: ${run.stderr.toString()}`);
}

describe.runIf(hasFfmpeg)("extractFrames with ffmpeg", () => {
  it("answers frames of a clip whose sound runs past its only picture", async () => {
    const dir = mkdtempSync(join(tmpdir(), "frames-short-"));
    try {
      ffmpeg(["-f", "lavfi", "-i", "testsrc=size=320x240:rate=30", "-frames:v", "1", "-pix_fmt", "yuv420p", "-c:v", "libx264", join(dir, "v.mp4")]);
      ffmpeg(["-f", "lavfi", "-i", "sine=frequency=440:duration=0.2", "-c:a", "aac", join(dir, "a.m4a")]);
      ffmpeg(["-i", join(dir, "v.mp4"), "-i", join(dir, "a.m4a"), "-c", "copy", join(dir, "short.mov")]);
      const sheet = await extractFrames(join(dir, "short.mov"), { count: 4 }, { outDir: join(dir, "frames"), width: 180 });
      expect(sheet.ok).toBe(true);
      if (!sheet.ok) return;
      expect(sheet.frames.length).toBeGreaterThanOrEqual(1);
      expect(sheet.frames.filter((frame) => frame.seconds === 0).length).toBeLessThanOrEqual(1);
      expect(sheet.frames.every((frame) => existsSync(frame.file))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
