import { describe, expect, it } from "vitest";

import { findTimeZone, getPositionUtcOffset, getUtcOffsetMinutes, readGmtOffset } from "./time-zone.js";

const HA_LONG = { latitude: 20.91, longitude: 107.18 };
const WINTER = new Date("2026-12-20T01:42:46Z");
const SUMMER = new Date("2026-07-01T12:00:00Z");

describe("findTimeZone", () => {
  it("names the zone at a position", () => {
    expect(findTimeZone(HA_LONG)).toBe("Asia/Bangkok");
    expect(findTimeZone({ latitude: 52.23, longitude: 21.01 })).toBe("Europe/Warsaw");
  });

  it("answers null for a position out of range or not a number", () => {
    expect(findTimeZone({ latitude: 95, longitude: 0 })).toBeNull();
    expect(findTimeZone({ latitude: Number.NaN, longitude: 0 })).toBeNull();
  });
});

describe("getUtcOffsetMinutes", () => {
  it("answers minutes east of UTC, daylight saving included", () => {
    expect(getUtcOffsetMinutes("Asia/Bangkok", WINTER)).toBe(420);
    expect(getUtcOffsetMinutes("Europe/Warsaw", WINTER)).toBe(60);
    expect(getUtcOffsetMinutes("Europe/Warsaw", SUMMER)).toBe(120);
  });

  it("reads half hours, zones west of UTC and UTC itself", () => {
    expect(getUtcOffsetMinutes("Asia/Kolkata", WINTER)).toBe(330);
    expect(getUtcOffsetMinutes("America/New_York", WINTER)).toBe(-300);
    expect(getUtcOffsetMinutes("UTC", WINTER)).toBe(0);
  });

  it("answers null for an unknown zone or an invalid date", () => {
    expect(getUtcOffsetMinutes("Mars/Olympus", WINTER)).toBeNull();
    expect(getUtcOffsetMinutes("Asia/Bangkok", new Date("nope"))).toBeNull();
  });
});

describe("getPositionUtcOffset", () => {
  it("answers the offset of the position's zone, or null without one", () => {
    expect(getPositionUtcOffset(HA_LONG, WINTER)).toBe(420);
    expect(getPositionUtcOffset({ latitude: 95, longitude: 0 }, WINTER)).toBeNull();
  });
});

describe("readGmtOffset", () => {
  it("reads hours with and without minutes, both signs, and plain GMT", () => {
    expect(readGmtOffset("GMT+05:30")).toBe(330);
    expect(readGmtOffset("GMT-5")).toBe(-300);
    expect(readGmtOffset("GMT")).toBe(0);
  });

  it("answers null for no name or another text", () => {
    expect(readGmtOffset(undefined)).toBeNull();
    expect(readGmtOffset("Central European Time")).toBeNull();
  });
});
