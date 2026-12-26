import { describe, expect, it } from "vitest";

import {
  findCoveredPeople,
  getSharedArea,
  measureDetail,
  MIN_PERSON_SIDE_SHARE,
  MIN_VISIBLE_PERSON_SHARE,
  pickAutoPosition,
  pickClearPosition,
  placePeopleOnCover,
  samplePhoto,
  type CoverPositionCheck,
} from "../../src/og/cover-people.js";

const SIZE = [1080, 1920] as const;

describe("placePeopleOnCover", () => {
  it("scales and shifts each box with the crop and cuts it to the frame", () => {
    // A 1000×2000 photo drawn at 1.08 from x -0, y -120: a person at 10-30 % across, 50-100 % down.
    const people = placePeopleOnCover({
      found: {
        model: "m",
        people: [{ left: 0.1, top: 0.5, right: 0.3, bottom: 1, score: 0.8 }],
      },
      photo: { width: 1000, height: 2000 },
      crop: { x: 0, y: -120, scale: 1.08 },
      size: SIZE,
    });
    expect(people).toEqual([{ box: { left: 108, top: 960, right: 324, bottom: 1920 }, score: 0.8 }]);
  });

  it(`leaves out a person the crop shows less than ${String(MIN_VISIBLE_PERSON_SHARE * 100)} % of, or a speck under ${String(MIN_PERSON_SIDE_SHARE * 100)} % of the width`, () => {
    const found = {
      model: "m",
      people: [
        // Mostly left of the frame: 10 % of it shows.
        { left: 0, top: 0.2, right: 0.5, bottom: 0.6, score: 0.9 },
        // A speck.
        { left: 0.5, top: 0.5, right: 0.505, bottom: 0.51, score: 0.7 },
        // Whole.
        { left: 0.6, top: 0.2, right: 0.9, bottom: 0.6, score: 0.6 },
      ],
    };
    const people = placePeopleOnCover({
      found,
      photo: { width: 2000, height: 1000 },
      crop: { x: -1600, y: 0, scale: 1.92 },
      size: SIZE,
    });
    expect(people.map((person) => person.score)).toEqual([0.6]);
    expect(
      placePeopleOnCover({
        found: {
          model: "m",
          people: [{ left: 0.5, top: 0.5, right: 0.5, bottom: 0.6, score: 0.5 }],
        },
        photo: { width: 1000, height: 1000 },
        crop: { x: 0, y: 0, scale: 1 },
        size: SIZE,
      }),
    ).toEqual([]);
  });
});

describe("covered people", () => {
  const people = [
    { box: { left: 0, top: 1000, right: 300, bottom: 1920 }, score: 0.9 },
    { box: { left: 700, top: 1000, right: 1080, bottom: 1920 }, score: 0.8 },
  ];

  it("counts any shared pixel between the text box and a person's box", () => {
    expect(findCoveredPeople({ left: 150, top: 1200, right: 900, bottom: 1500 }, people)).toEqual([0, 1]);
    expect(findCoveredPeople({ left: 300, top: 1200, right: 700, bottom: 1500 }, people)).toEqual([]);
    expect(findCoveredPeople({ left: 0, top: 999, right: 1080, bottom: 1000 }, people)).toEqual([]);
    expect(findCoveredPeople({ left: 0, top: 999, right: 1080, bottom: 1001 }, people)).toEqual([0, 1]);
    expect(getSharedArea({ left: 0, top: 0, right: 10, bottom: 10 }, { left: 5, top: 5, right: 20, bottom: 20 })).toBe(25);
  });
});

describe("choosing a position", () => {
  const check = (position: string, covers: number[], coveredArea: number, detail: number): CoverPositionCheck => ({
    position,
    textBox: { left: 0, top: 0, right: 1, bottom: 1 },
    covers,
    coveredArea,
    detail,
  });

  it("takes the clear position over the least busy photo", () => {
    const checks = [check("top", [], 0, 0.02), check("upper", [], 0, 0.01), check("lower", [0], 500, 0)];
    expect(pickClearPosition(checks)).toBe("upper");
    expect(pickAutoPosition(checks)).toBe("upper");
  });

  it("keeps the first of equally quiet clear positions", () => {
    expect(pickClearPosition([check("top", [], 0, 0.01), check("upper", [], 0, 0.01)])).toBe("top");
  });

  it("answers no clear position when every one covers someone, and auto takes the one covering the fewest pixels", () => {
    const checks = [check("top", [0], 900, 0), check("middle", [1], 300, 0.05), check("lower", [0, 1], 300, 0.01)];
    expect(pickClearPosition(checks)).toBeNull();
    expect(pickAutoPosition(checks)).toBe("lower");
    expect(pickAutoPosition([])).toBeNull();
  });
});

describe("the photo's detail", () => {
  it("is 0 over a flat colour and grows with stripes", async () => {
    const flat = await samplePhoto({
      size: SIZE,
      layer: '<rect width="1080" height="1920" fill="#8899aa"/>',
    });
    if (!flat.ok) throw new Error(flat.error);
    expect(flat.value.scale).toBe(0.25);
    expect(measureDetail(flat.value, { left: 0, top: 0, right: 1080, bottom: 1920 })).toBe(0);
    const stripes = Array.from({ length: 96 }, (_, index) => `<rect x="${String(index * 20)}" width="10" height="1920" fill="#fff"/>`).join("");
    const busy = await samplePhoto({ size: SIZE, layer: stripes });
    if (!busy.ok) throw new Error(busy.error);
    expect(measureDetail(busy.value, { left: 0, top: 0, right: 1080, bottom: 960 })).toBeGreaterThan(0.15);
    // A box outside the frame reads nothing.
    expect(
      measureDetail(busy.value, {
        left: 2000,
        top: 0,
        right: 2100,
        bottom: 10,
      }),
    ).toBe(0);
  });

  it("answers why a layer it cannot draw is not read", async () => {
    const sample = await samplePhoto({ size: SIZE, layer: "<rect" });
    expect(sample.ok ? "" : sample.error).toMatch(/^reading the photo's detail failed: /);
  });
});
