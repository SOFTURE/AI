import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { probeFile, readFootageProbe } from "./probe.js";
import { parseIso6709, parseRecordingTime, readFootageRecording } from "./recording.js";

const NONE = { shotAt: null, utcOffsetMinutes: null, timeSource: null, position: null, device: null };

function withTags(formatTags: Record<string, unknown> | undefined, videoTags?: Record<string, unknown>) {
  return {
    streams: [{ codec_type: "video", codec_name: "hevc", width: 1920, height: 1080, ...(videoTags === undefined ? {} : { tags: videoTags }) }, { codec_type: "audio" }],
    format: { duration: "4.2", ...(formatTags === undefined ? {} : { tags: formatTags }) },
  };
}

describe("parseRecordingTime", () => {
  it("keeps an Apple local time with its offset", () => {
    expect(parseRecordingTime("2025-12-10T04:12:33+0700")).toEqual({ instantMs: Date.UTC(2025, 11, 9, 21, 12, 33), utcOffsetMinutes: 420, text: "2025-12-10T04:12:33+07:00" });
  });

  it("reads offsets with a colon, without minutes and west of UTC", () => {
    expect(parseRecordingTime("2025-12-10T04:12:33+07:00")?.utcOffsetMinutes).toBe(420);
    expect(parseRecordingTime("2025-12-10T04:12:33+05")?.text).toBe("2025-12-10T04:12:33+05:00");
    expect(parseRecordingTime("2025-12-10T04:12:33-0330")).toEqual({ instantMs: Date.UTC(2025, 11, 10, 7, 42, 33), utcOffsetMinutes: -210, text: "2025-12-10T04:12:33-03:30" });
  });

  it("reads creation_time as UTC, fractions and a space separator included", () => {
    expect(parseRecordingTime("2025-12-09T21:12:33.000000Z")).toEqual({ instantMs: Date.UTC(2025, 11, 9, 21, 12, 33), utcOffsetMinutes: null, text: "2025-12-09T21:12:33Z" });
    expect(parseRecordingTime("2025-12-09 21:12:33")?.text).toBe("2025-12-09T21:12:33Z");
    expect(parseRecordingTime(" 2025-12-09T21:12:33,5z ")?.text).toBe("2025-12-09T21:12:33Z");
  });

  it("refuses an unset camera clock, an impossible date and other text", () => {
    expect(parseRecordingTime("1904-01-01T00:00:00Z")).toBeNull();
    expect(parseRecordingTime("1970-01-01T00:00:00.000000Z")).toBeNull();
    expect(parseRecordingTime("1989-12-31T23:59:59Z")).toBeNull();
    expect(parseRecordingTime("1990-01-01T00:00:00Z")?.instantMs).toBe(Date.UTC(1990, 0, 1));
    expect(parseRecordingTime("2025-02-31T10:00:00Z")).toBeNull();
    expect(parseRecordingTime("2025-02-28T24:00:00Z")).toBeNull();
    expect(parseRecordingTime("2025-02-28T10:60:00Z")).toBeNull();
    expect(parseRecordingTime("2025-02-28T10:00:60Z")).toBeNull();
    expect(parseRecordingTime("2025-02-28T10:00:00+0760")).toBeNull();
    expect(parseRecordingTime("2025-02-28T10:00:00+1500")).toBeNull();
    expect(parseRecordingTime("yesterday")).toBeNull();
    expect(parseRecordingTime("")).toBeNull();
  });

  it("accepts the widest real offsets", () => {
    expect(parseRecordingTime("2025-02-28T10:00:00+1400")?.utcOffsetMinutes).toBe(840);
    expect(parseRecordingTime("2025-02-28T10:00:00-1400")?.utcOffsetMinutes).toBe(-840);
  });
});

describe("parseIso6709", () => {
  it("reads degrees with and without altitude and CRS", () => {
    expect(parseIso6709("+13.6900+100.7501+002.000/")).toEqual({ latitude: 13.69, longitude: 100.7501, altitude: 2 });
    expect(parseIso6709("+13.6900+100.7501/")).toEqual({ latitude: 13.69, longitude: 100.7501, altitude: null });
    expect(parseIso6709("-33.8568+151.2153-010.5CRSWGS_84/")).toEqual({ latitude: -33.8568, longitude: 151.2153, altitude: -10.5 });
    expect(parseIso6709("+52.2297+021.0122")).toEqual({ latitude: 52.2297, longitude: 21.0122, altitude: null });
  });

  it("reads the degrees-and-minutes and degrees-minutes-seconds forms", () => {
    const minutes = parseIso6709("+1341.4+10045.0/");
    expect(minutes?.latitude).toBeCloseTo(13 + 41.4 / 60, 9);
    expect(minutes?.longitude).toBeCloseTo(100 + 45 / 60, 9);
    const seconds = parseIso6709("-334124.5+1511255/");
    expect(seconds?.latitude).toBeCloseTo(-(33 + 41 / 60 + 24.5 / 3600), 9);
    expect(seconds?.longitude).toBeCloseTo(151 + 12 / 60 + 55 / 3600, 9);
  });

  it("refuses no fix, positions off the globe and other text", () => {
    expect(parseIso6709("+00.0000+000.0000/")).toBeNull();
    expect(parseIso6709("+91.0000+010.0000/")).toBeNull();
    expect(parseIso6709("+10.0000+181.0000/")).toBeNull();
    expect(parseIso6709("+1.5+010.0/")).toBeNull();
    expect(parseIso6709("+10.0+10.0/")).toBeNull();
    expect(parseIso6709("13.69,100.75")).toBeNull();
    expect(parseIso6709("")).toBeNull();
  });
});

describe("readFootageRecording", () => {
  it("reads an iPhone clip: local time with its offset, position with altitude, device", () => {
    const json = withTags({
      creation_time: "2025-12-09T21:12:35.000000Z",
      "com.apple.quicktime.creationdate": "2025-12-10T04:12:33+0700",
      "com.apple.quicktime.location.ISO6709": "+13.6900+100.7501+002.000/",
      "com.apple.quicktime.make": "Apple",
      "com.apple.quicktime.model": "iPhone 15 Pro",
    });
    expect(readFootageRecording(json)).toEqual({
      shotAt: "2025-12-10T04:12:33+07:00",
      utcOffsetMinutes: 420,
      timeSource: "apple-creationdate",
      position: { latitude: 13.69, longitude: 100.7501, altitude: 2 },
      device: "Apple iPhone 15 Pro",
    });
  });

  it("reads an Android clip: UTC creation time and the location tag", () => {
    const json = withTags({ creation_time: "2025-12-09T21:12:33.000000Z", "location-eng": "+13.6900+100.7501/", "com.android.manufacturer": "samsung", "com.android.model": "samsung SM-S918B" });
    expect(readFootageRecording(json)).toEqual({
      shotAt: "2025-12-09T21:12:33Z",
      utcOffsetMinutes: null,
      timeSource: "creation-time",
      position: { latitude: 13.69, longitude: 100.7501, altitude: null },
      device: "samsung SM-S918B",
    });
  });

  it("reads a camera clip from its video stream's tags when the format has none", () => {
    expect(readFootageRecording(withTags(undefined, { CREATION_TIME: "2025-03-01T08:00:00Z", make: "GoPro" }))).toEqual({ ...NONE, shotAt: "2025-03-01T08:00:00Z", timeSource: "creation-time", device: "GoPro" });
    expect(readFootageRecording(withTags({}, { model: "HERO12" })).device).toBe("HERO12");
  });

  it("lets the format's tags win over the stream's", () => {
    expect(readFootageRecording(withTags({ creation_time: "2025-03-01T08:00:00Z" }, { creation_time: "2024-01-01T00:00:00Z" })).shotAt).toBe("2025-03-01T08:00:00Z");
  });

  it("falls back to creation_time when the Apple date does not parse, and to nothing past an unset clock", () => {
    expect(readFootageRecording(withTags({ "com.apple.quicktime.creationdate": "garbage", creation_time: "2025-03-01T08:00:00Z" }))).toMatchObject({ shotAt: "2025-03-01T08:00:00Z", timeSource: "creation-time" });
    expect(readFootageRecording(withTags({ creation_time: "1904-01-01T00:00:00.000000Z", location: "+00.0000+000.0000/" }))).toEqual(NONE);
  });

  it("answers nothing for a file with no tags, odd tag values or an odd shape, and never fails", () => {
    expect(readFootageRecording(withTags(undefined))).toEqual(NONE);
    expect(readFootageRecording(withTags({ creation_time: 42, location: null, make: "  " }))).toEqual(NONE);
    expect(readFootageRecording(withTags({ location: "somewhere" }))).toEqual(NONE);
    expect(readFootageRecording({ streams: "none", format: 3 })).toEqual(NONE);
    expect(readFootageRecording({ format: { tags: "x" } })).toEqual(NONE);
    expect(readFootageRecording(null)).toEqual(NONE);
    expect(readFootageRecording({ streams: [{ codec_type: "audio", tags: { creation_time: "2025-03-01T08:00:00Z" } }] })).toEqual(NONE);
  });

  it("rides on readFootageProbe", () => {
    const probed = readFootageProbe(withTags({ creation_time: "2025-03-01T08:00:00Z" }));
    expect(probed.ok && probed.probe.recording).toEqual({ ...NONE, shotAt: "2025-03-01T08:00:00Z", timeSource: "creation-time" });
  });
});

const hasFfmpeg = spawnSync("ffprobe", ["-version"]).status === 0 && spawnSync("ffmpeg", ["-version"]).status === 0;

describe.runIf(hasFfmpeg)("probeFile reads the recording of real files made by ffmpeg", () => {
  let dir = "";

  function make(name: string, metadata: string[]): string {
    const file = join(dir, name);
    const args = ["-v", "error", "-f", "lavfi", "-i", "color=c=blue:s=64x64:d=1"];
    for (const entry of metadata) args.push("-metadata", entry);
    if (name.endsWith(".mov")) args.push("-movflags", "use_metadata_tags");
    const run = spawnSync("ffmpeg", [...args, file]);
    if (run.status !== 0) throw new Error(`ffmpeg could not make ${name}: ${run.stderr.toString()}`);
    return file;
  }

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "recording-"));
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("an iPhone-like MOV with the Apple tags", async () => {
    const file = make("iphone.mov", ["com.apple.quicktime.creationdate=2025-12-10T04:12:33+0700", "com.apple.quicktime.location.ISO6709=+13.6900+100.7501+002.000/", "com.apple.quicktime.make=Apple", "com.apple.quicktime.model=iPhone 15 Pro"]);
    const probed = await probeFile(file);
    expect(probed.ok && probed.probe.recording).toEqual({ shotAt: "2025-12-10T04:12:33+07:00", utcOffsetMinutes: 420, timeSource: "apple-creationdate", position: { latitude: 13.69, longitude: 100.7501, altitude: 2 }, device: "Apple iPhone 15 Pro" });
  });

  it("an Android-like MP4 with creation_time and location", async () => {
    const file = make("android.mp4", ["creation_time=2025-12-09T21:12:33Z", "location=+13.6900+100.7501/"]);
    const probed = await probeFile(file);
    expect(probed.ok && probed.probe.recording).toEqual({ shotAt: "2025-12-09T21:12:33Z", utcOffsetMinutes: null, timeSource: "creation-time", position: { latitude: 13.69, longitude: 100.7501, altitude: null }, device: null });
  });

  it("a file with no time or place", async () => {
    const probed = await probeFile(make("plain.mp4", []));
    expect(probed.ok && probed.probe.recording).toEqual(NONE);
  });
});
