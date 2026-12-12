import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { IMAGE_PINS } from "../src/init/image-pins.js";
import { findNewestRelease, formatPinsFile, PINS_FILE, POSTGRES_MAJORS } from "../scripts/refresh-image-pins.js";

describe("src/init/image-pins.ts (issue #1732)", () => {
  it("is what scripts/refresh-image-pins.ts writes, so a hand edit shows up here", () => {
    expect(readFileSync(PINS_FILE, "utf8")).toBe(formatPinsFile(IMAGE_PINS));
  });

  it("pins every major the refresh script resolves", () => {
    expect(Object.keys(IMAGE_PINS.postgres)).toEqual([...POSTGRES_MAJORS]);
  });

  it("takes cloudflared's newest release tag by number, not by text, and skips per-platform tags (issue #1768)", () => {
    expect(findNewestRelease(["2025.9.1", "2026.2.0", "2026.10.1", "2026.10.1-amd64", "latest", "2026.12.0-arm64"])).toBe("2026.10.1");
    expect(findNewestRelease(["latest", "2026.1.0-amd64"])).toBeUndefined();
  });
});
