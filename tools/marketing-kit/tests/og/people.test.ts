import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import jpeg from "jpeg-js";
import { afterAll, describe, expect, it } from "vitest";

import {
  decodePeople,
  findPhotoPeople,
  getIntersectionOverUnion,
  loadPeopleNetwork,
  PEOPLE_MODEL,
  PEOPLE_NETWORK_FILE,
  PEOPLE_RULES,
  readPeopleNetwork,
  runPeopleNetwork,
  suppressOverlaps,
  type FeatureMap,
} from "../../src/og/people.js";

const FIXTURES = new URL("../fixtures/people/", import.meta.url);
const GROUP_LOW = readFileSync(new URL("group-low.jpg", FIXTURES));
const GROUP_HIGH = readFileSync(new URL("group-high.jpg", FIXTURES));

interface Reference {
  levels: {
    stride: number;
    size: number;
    samples: { cell: number; channel: number; value: number }[];
  }[];
}

const reference = JSON.parse(readFileSync(new URL("yolox-reference.json", FIXTURES), "utf8")) as Reference;

/** A plain photo: a sky gradient, no one in it. */
function makeEmptyPhoto(): Buffer {
  const width = 300;
  const height = 400;
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set([180 + Math.round((y / height) * 60), 200, 230, 255], (y * width + x) * 4);
  }
  return jpeg.encode({ data, width, height }, 90).data;
}

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

describe("the people detector's network", () => {
  it("gives the ONNX model's outputs on the reference input (float16 weights, within 0.02)", () => {
    const side = 416;
    const data = new Float32Array(3 * side * side);
    for (let c = 0; c < 3; c++) for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) data[(c * side + y) * side + x] = (x * 7 + y * 13 + c * 29) % 256;
    const image: FeatureMap = { data, channels: 3, height: side, width: side };
    const network = loadPeopleNetwork();
    const outputs = runPeopleNetwork(network, image);
    expect(outputs.map((map) => [map.channels, map.height, map.width])).toEqual([
      [85, 52, 52],
      [85, 26, 26],
      [85, 13, 13],
    ]);
    reference.levels.forEach((level, index) => {
      const map = outputs[index] as FeatureMap;
      expect(network.strides[index]).toBe(level.stride);
      for (const sample of level.samples) {
        const value = map.data[sample.channel * map.height * map.width + sample.cell] as number;
        expect(Math.abs(value - sample.value)).toBeLessThan(0.02 + Math.abs(sample.value) * 0.01);
      }
    });
  });

  it("is read once and kept", () => {
    expect(loadPeopleNetwork()).toBe(loadPeopleNetwork());
  });

  it("refuses weights that do not match its operations, and a folder without its files", () => {
    const json = readFileSync(PEOPLE_NETWORK_FILE, "utf8");
    expect(() => readPeopleNetwork(json, new Float32Array(10))).toThrow("the people detector's weights hold 10 values");
    const parsed = JSON.parse(json) as { outputs: number[]; values: number };
    expect(() => readPeopleNetwork(JSON.stringify({ ...parsed, outputs: [1] }), new Float32Array(parsed.values))).toThrow("names an output per stride");
    const dir = mkdtempSync(join(tmpdir(), "people-models-"));
    dirs.push(dir);
    expect(() => loadPeopleNetwork(dir)).toThrow(/ENOENT/);
  });
});

describe("findPhotoPeople", () => {
  it("finds the three people standing in the lower half", () => {
    const found = findPhotoPeople(GROUP_LOW);
    if (!found.ok) throw new Error(found.error);
    expect(found.value.model).toBe(PEOPLE_MODEL);
    expect(found.value.people).toHaveLength(3);
    for (const person of found.value.people) {
      expect(person.score).toBeGreaterThan(0.6);
      expect(person.top).toBeGreaterThan(0.5);
      expect(person.top).toBeLessThan(0.62);
      expect(person.bottom).toBeGreaterThan(0.95);
      expect(person.right - person.left).toBeGreaterThan(0.25);
    }
    const lefts = found.value.people.map((person) => person.left).sort((a, b) => a - b);
    expect(lefts[0]).toBeLessThan(0.05);
    expect(lefts[1]).toBeGreaterThan(0.28);
    expect(lefts[2]).toBeGreaterThan(0.58);
    // The best first.
    const scores = found.value.people.map((person) => person.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it("finds the people in the upper half where they stand", () => {
    const found = findPhotoPeople(GROUP_HIGH);
    if (!found.ok) throw new Error(found.error);
    expect(found.value.people).toHaveLength(3);
    for (const person of found.value.people) expect(person.bottom).toBeLessThan(0.5);
  });

  it("finds no one on a photo of the sky", () => {
    expect(findPhotoPeople(makeEmptyPhoto())).toEqual({
      ok: true,
      value: { model: PEOPLE_MODEL, people: [] },
    });
  });

  it("applies the photo's EXIF orientation before it looks", () => {
    // The same photo stored a quarter turn left with orientation 6 (rotate right to view): the people stay low.
    const decoded = jpeg.decode(GROUP_LOW, { useTArray: true });
    const turned = Buffer.alloc(decoded.data.length);
    for (let y = 0; y < decoded.height; y++) {
      for (let x = 0; x < decoded.width; x++) {
        // Stored pixel (sx, sy) of a width×height upright image viewed after rotating 90° clockwise.
        const sx = y;
        const sy = decoded.width - 1 - x;
        turned.set(decoded.data.subarray((y * decoded.width + x) * 4, (y * decoded.width + x) * 4 + 4), (sy * decoded.height + sx) * 4);
      }
    }
    const stored = jpeg.encode({ data: turned, width: decoded.height, height: decoded.width }, 90).data;
    const tiff = Buffer.from([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]);
    const payload = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
    const header = Buffer.from([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]);
    const found = findPhotoPeople(Buffer.concat([stored.subarray(0, 2), header, payload, stored.subarray(2)]));
    if (!found.ok) throw new Error(found.error);
    expect(found.value.people.length).toBeGreaterThanOrEqual(2);
    for (const person of found.value.people) expect(person.top).toBeGreaterThan(0.5);
  });

  it("answers why a photo it cannot read is not looked at", () => {
    const dir = mkdtempSync(join(tmpdir(), "people-photo-"));
    dirs.push(dir);
    writeFileSync(join(dir, "note.txt"), "not a photo");
    const found = findPhotoPeople(readFileSync(join(dir, "note.txt")));
    expect(found.ok).toBe(false);
  });
});

describe("decoding and suppression", () => {
  /** One output level of `size`² cells with one confident person at `cell`. */
  function makeLevel(
    size: number,
    cell: number,
    values: {
      tx: number;
      ty: number;
      tw: number;
      th: number;
      obj: number;
      person: number;
    },
  ): FeatureMap {
    const plane = size * size;
    const data = new Float32Array(85 * plane);
    data[cell] = values.tx;
    data[plane + cell] = values.ty;
    data[2 * plane + cell] = values.tw;
    data[3 * plane + cell] = values.th;
    data[4 * plane + cell] = values.obj;
    data[5 * plane + cell] = values.person;
    return { data, channels: 85, height: size, width: size };
  }

  it("turns a cell's offsets into a box on the input square and keeps only scores at or over the bound", () => {
    // Cell (x 3, y 2) of a stride-8 grid of 4: centre (0.5 + 3) * 8, (0.5 + 2) * 8 = 28, 20; size e^0 * 8 by e^ln2 * 8.
    const level = makeLevel(4, 2 * 4 + 3, {
      tx: 0.5,
      ty: 0.5,
      tw: 0,
      th: Math.log(2),
      obj: 0.9,
      person: 0.5,
    });
    const round = (value: number) => Math.round(value * 1000) / 1000;
    const boxes = decodePeople([level], [8]).map((box) => ({
      left: round(box.left),
      top: round(box.top),
      right: round(box.right),
      bottom: round(box.bottom),
      score: round(box.score),
    }));
    expect(boxes).toEqual([{ left: 24, top: 12, right: 32, bottom: 28, score: 0.45 }]);
    expect(decodePeople([level], [8], 0.46)).toEqual([]);
    expect(PEOPLE_RULES.minScore).toBe(0.35);
  });

  it("measures the overlap of two boxes", () => {
    const a = { left: 0, top: 0, right: 10, bottom: 10 };
    expect(getIntersectionOverUnion(a, { left: 5, top: 0, right: 15, bottom: 10 })).toBeCloseTo(50 / 150, 6);
    expect(getIntersectionOverUnion(a, { left: 10, top: 0, right: 20, bottom: 10 })).toBe(0);
    expect(getIntersectionOverUnion({ left: 0, top: 0, right: 0, bottom: 0 }, { left: 0, top: 0, right: 0, bottom: 0 })).toBe(0);
  });

  it("keeps the best of overlapping boxes and every box apart from them", () => {
    const boxes = [
      { left: 0, top: 0, right: 10, bottom: 10, score: 0.5 },
      { left: 1, top: 0, right: 11, bottom: 10, score: 0.9 },
      { left: 50, top: 0, right: 60, bottom: 10, score: 0.4 },
    ];
    expect(suppressOverlaps(boxes)).toEqual([boxes[1], boxes[2]]);
  });
});
