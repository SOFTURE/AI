import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { buildMotionArgs, findSteadiestStart, measureFootageMotion, parseMotionLog, toMotionProfile } from "./motion-measure.js";
import type { runFfmpeg } from "./process.js";

const LOG = ["frame:0    pts:1       pts_time:0.1", "lavfi.signalstats.YAVG=12.5", "frame:1    pts:2       pts_time:0.2", "lavfi.signalstats.YAVG=7.5", "frame:2    pts:7       pts_time:0.7", "lavfi.signalstats.YAVG=1", "frame:3    pts:8       pts_time:0.8", "lavfi.signalstats.OTHER=4", ""].join("\n");

const work = mkdtempSync(join(tmpdir(), "motion-measure-"));

afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

describe("buildMotionArgs", () => {
  it("compares grey frames at the sample rate and size and prints their mean difference to the log", () => {
    expect(buildMotionArgs("clip.mp4", "m.log")).toEqual(["-v", "error", "-i", "clip.mp4", "-an", "-vf", "fps=10,scale=64:-2,format=gray,tblend=all_mode=difference,signalstats,metadata=mode=print:key=lavfi.signalstats.YAVG:file=m.log", "-f", "null", "-"]);
  });
});

describe("parseMotionLog", () => {
  it("pairs each frame's time with its value and skips other keys", () => {
    expect(parseMotionLog(LOG)).toEqual([
      { seconds: 0.1, value: 12.5 },
      { seconds: 0.2, value: 7.5 },
      { seconds: 0.7, value: 1 },
    ]);
    expect(parseMotionLog("lavfi.signalstats.YAVG=3\nframe:0 pts:0 pts_time:-0.1\nlavfi.signalstats.YAVG=2")).toEqual([{ seconds: 0, value: 2 }]);
  });
});

describe("toMotionProfile", () => {
  it("averages each step and carries a value into an empty step", () => {
    expect(toMotionProfile(parseMotionLog(LOG), { seconds: 2 })).toEqual({ stepSeconds: 0.5, values: [10, 1, 1, 1] });
    expect(toMotionProfile([{ seconds: 1.4, value: 3 }], { seconds: 1.5, stepSeconds: 1 })).toEqual({ stepSeconds: 1, values: [3, 3] });
    expect(toMotionProfile([{ seconds: 9, value: 5 }], { seconds: 1 })).toEqual({ stepSeconds: 0.5, values: [5, 5] });
    expect(toMotionProfile([], { seconds: 0 })).toEqual({ stepSeconds: 0.5, values: [0] });
  });
});

describe("findSteadiestStart", () => {
  const profile = { stepSeconds: 0.5, values: [8, 8, 2, 2, 2, 8, 8, 8] };

  it("picks the window with the least motion", () => {
    expect(findSteadiestStart(profile, { seconds: 4, length: 1.5 })).toBe(1);
  });

  it("takes the middle without a profile, and 0 for a shot as long as the footage", () => {
    expect(findSteadiestStart(undefined, { seconds: 5, length: 2 })).toBe(1.5);
    expect(findSteadiestStart({ stepSeconds: 0.5, values: [] }, { seconds: 5, length: 2 })).toBe(1.5);
    expect(findSteadiestStart(profile, { seconds: 2, length: 3 })).toBe(0);
  });

  it("keeps clear of a stretch already shown when it can, and overlaps it when nothing else fits", () => {
    expect(findSteadiestStart(profile, { seconds: 4, length: 1.5, avoid: [{ start: 1, end: 2.5 }] })).toBe(2.5);
    expect(findSteadiestStart(profile, { seconds: 2, length: 1.5, avoid: [{ start: 0, end: 2 }] })).toBe(0.5);
  });

  it("reads a window past the profile's end as still", () => {
    expect(findSteadiestStart({ stepSeconds: 0.5, values: [5] }, { seconds: 3, length: 1 })).toBe(1);
  });
});

describe("measureFootageMotion", () => {
  it("reads the log ffmpeg writes in the work folder and removes it", async () => {
    const calls: { step: string; args: string[]; cwd: string | undefined }[] = [];
    const run: typeof runFfmpeg = (step, args, options) => {
      calls.push({ step, args, cwd: options?.cwd });
      const name = (/file=(.+)$/.exec(args[6] ?? "") as RegExpExecArray)[1] as string;
      writeFileSync(join(work, name), LOG);
      return Promise.resolve();
    };
    expect(await measureFootageMotion("/clips/a.mp4", { seconds: 1, workDir: work, run })).toEqual({ stepSeconds: 0.5, values: [10, 1] });
    expect(calls.map((call) => [call.step, call.args[3], call.cwd])).toEqual([["measure motion", "/clips/a.mp4", work]]);
    expect(readdirSync(work)).toEqual([]);
  });

  it("removes the log and throws when ffmpeg fails", async () => {
    const run: typeof runFfmpeg = () => Promise.reject(new Error("measure motion: ffmpeg ended with code 1"));
    await expect(measureFootageMotion("/clips/a.mp4", { seconds: 1, workDir: work, run, signal: new AbortController().signal })).rejects.toThrow("code 1");
    expect(readdirSync(work)).toEqual([]);
  });

  it.runIf(spawnSync("ffmpeg", ["-version"]).status === 0)("finds the still half of a real clip that shakes first", async () => {
    // 3 s of moving noise, then 3 s of a still test card.
    const own = mkdtempSync(join(tmpdir(), "motion-real-"));
    const file = join(own, "half.mp4");
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "nullsrc=s=320x568:d=3:r=30,geq=random(1)*255:128:128", "-f", "lavfi", "-i", "testsrc2=s=320x568:d=3:r=30,trim=end_frame=1,loop=loop=-1:size=1,setpts=N/30/TB,trim=duration=3", "-filter_complex", "[0][1]concat=n=2:v=1,format=yuv420p", "-c:v", "libx264", "-preset", "ultrafast", file]);
    expect(made.status, made.stderr.toString()).toBe(0);
    const profile = await measureFootageMotion(file, { seconds: 6, workDir: own });
    expect(profile.values).toHaveLength(12);
    expect(Math.max(...profile.values.slice(7))).toBeLessThan(1);
    expect(Math.min(...profile.values.slice(1, 5))).toBeGreaterThan(5);
    expect(findSteadiestStart(profile, { seconds: 6, length: 2 })).toBeGreaterThanOrEqual(3);
    expect(existsSync(file)).toBe(true);
    expect(readdirSync(own)).toEqual(["half.mp4"]);
    rmSync(own, { recursive: true, force: true });
  }, 60_000);
});
