import { describe, expect, it } from "vitest";

import { clampVideoSeconds, formatVideoTime, getTimelinePercent, getTimelineSeconds } from "../../src/notion/video-time.js";

describe("formatVideoTime", () => {
  it("shows minutes, seconds and tenths", () => {
    expect([formatVideoTime(0), formatVideoTime(3.4), formatVideoTime(3.49), formatVideoTime(65), formatVideoTime(600.25)]).toEqual(["0:00.0", "0:03.4", "0:03.4", "1:05.0", "10:00.2"]);
  });

  it("keeps a tenth that floating point puts a hair under", () => {
    expect(formatVideoTime(0.7 * 3)).toBe("0:02.1");
  });

  it("shows a second that is not finite or below zero as zero", () => {
    expect([formatVideoTime(Number.NaN), formatVideoTime(Number.POSITIVE_INFINITY), formatVideoTime(-2)]).toEqual(["0:00.0", "0:00.0", "0:00.0"]);
  });
});

describe("getTimelineSeconds", () => {
  it("maps the pointer to a second of the length", () => {
    expect(getTimelineSeconds({ clientX: 150, left: 100, width: 200, duration: 20 })).toBe(5);
  });

  it("keeps a pointer outside the track at its ends", () => {
    expect([getTimelineSeconds({ clientX: 50, left: 100, width: 200, duration: 20 }), getTimelineSeconds({ clientX: 400, left: 100, width: 200, duration: 20 })]).toEqual([0, 20]);
  });

  it("answers zero for a track with no width or a video with no known length", () => {
    expect([
      getTimelineSeconds({ clientX: 150, left: 100, width: 0, duration: 20 }),
      getTimelineSeconds({ clientX: 150, left: 100, width: 200, duration: Number.NaN }),
      getTimelineSeconds({ clientX: 150, left: 100, width: 200, duration: 0 }),
    ]).toEqual([0, 0, 0]);
  });
});

describe("clampVideoSeconds", () => {
  it("keeps a second within zero and the length", () => {
    expect([clampVideoSeconds(-1, 10), clampVideoSeconds(4, 10), clampVideoSeconds(12, 10)]).toEqual([0, 4, 10]);
  });

  it("keeps only the lower bound while the length is unknown", () => {
    expect([clampVideoSeconds(12, Number.NaN), clampVideoSeconds(-3, 0)]).toEqual([12, 0]);
  });
});

describe("getTimelinePercent", () => {
  it("places a second as a percent of the length, within 0 and 100", () => {
    expect([getTimelinePercent(3.4, 17), getTimelinePercent(-1, 10), getTimelinePercent(20, 10)]).toEqual([20, 0, 100]);
  });

  it("answers zero while the length is unknown", () => {
    expect([getTimelinePercent(3, 0), getTimelinePercent(3, Number.NaN)]).toEqual([0, 0]);
  });
});
