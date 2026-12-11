import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { IMAGE_PINS } from "../src/init/image-pins.js";
import { formatPinsFile, PINS_FILE, POSTGRES_MAJORS } from "../scripts/refresh-image-pins.js";

describe("src/init/image-pins.ts (issue #1732)", () => {
  it("is what scripts/refresh-image-pins.ts writes, so a hand edit shows up here", () => {
    expect(readFileSync(PINS_FILE, "utf8")).toBe(formatPinsFile(IMAGE_PINS));
  });

  it("pins every major the refresh script resolves", () => {
    expect(Object.keys(IMAGE_PINS.postgres)).toEqual([...POSTGRES_MAJORS]);
  });
});
