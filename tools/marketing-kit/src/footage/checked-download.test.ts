import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkDownloadedClip } from "./checked-download.js";

const hasFfmpeg = spawnSync("ffprobe", ["-version"]).status === 0 && spawnSync("ffmpeg", ["-version"]).status === 0;

/** ffprobe's answer for one entry of a file, as plain text. */
function probeEntry(file: string, entry: string): string {
  return spawnSync("ffprobe", ["-v", "error", "-show_entries", entry, "-of", "default=nw=1:nk=1", file], { encoding: "utf8" }).stdout.trim();
}

describe.runIf(hasFfmpeg)("checkDownloadedClip (issue #1876)", () => {
  let dir: string;
  let segment: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "checked-download-"));
    segment = join(dir, "segment.mp4");
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=red:s=64x64:d=1", "-f", "lavfi", "-i", "sine=d=1", "-shortest", "-pix_fmt", "yuv420p", "-metadata", "creation_time=2026-03-01T10:00:00Z", segment], { encoding: "utf8" });
    if (made.status !== 0) throw new Error(`ffmpeg could not make the clip: ${made.stderr}`);
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const manifests: Record<string, (target: string) => string> = {
    "a DASH manifest": (target) =>
      `<?xml version="1.0"?>\n<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011" type="static" mediaPresentationDuration="PT1S"><Period><AdaptationSet mimeType="video/mp4"><Representation id="1" bandwidth="1000"><BaseURL>file://${target}</BaseURL></Representation></AdaptationSet></Period></MPD>\n`,
    "an ffconcat list": (target) => `ffconcat version 1.0\nfile ${target}\n`,
    "an HLS playlist": (target) => `#EXTM3U\n#EXT-X-TARGETDURATION:1\n#EXTINF:1,\nfile://${target}\n#EXT-X-ENDLIST\n`,
  };

  for (const [name, write] of Object.entries(manifests)) {
    it(`refuses ${name} saved under a video name and leaves no file`, async () => {
      const raw = join(dir, "raw.download");
      writeFileSync(raw, write(segment));
      const file = join(dir, "clip.mp4");
      const result = await checkDownloadedClip(raw, file);
      expect(result).toEqual({ ok: false, error: "the download is not an MP4, MOV, Matroska or WebM video", failure: { kind: "input" } });
      expect(readdirSync(dir).sort()).toEqual(["segment.mp4"]);
    });
  }

  it("rewrites an MP4 as a MOV-family file with its picture, sound and creation time", async () => {
    const raw = join(dir, "raw.download");
    spawnSync("cp", [segment, raw]);
    const file = join(dir, "clip.mp4");
    expect(await checkDownloadedClip(raw, file)).toEqual({ ok: true, value: file });
    expect(probeEntry(file, "format=format_name")).toBe("mov,mp4,m4a,3gp,3g2,mj2");
    expect(probeEntry(file, "stream=codec_type").split("\n")).toEqual(["video", "audio"]);
    expect(probeEntry(file, "format_tags=creation_time")).toBe("2026-03-01T10:00:00.000000Z");
    expect(existsSync(raw)).toBe(false);
  });

  it("rewrites a WebM as a Matroska file", async () => {
    const raw = join(dir, "raw.download");
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=blue:s=64x64:d=1", "-f", "webm", raw], { encoding: "utf8" });
    if (made.status !== 0) throw new Error(`ffmpeg could not make the WebM: ${made.stderr}`);
    const file = join(dir, "clip.webm");
    expect(await checkDownloadedClip(raw, file)).toEqual({ ok: true, value: file });
    expect(probeEntry(file, "format=format_name")).toBe("matroska,webm");
  });
});
