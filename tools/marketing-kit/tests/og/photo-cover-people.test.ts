import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { PEOPLE_MODEL, type PhotoPeople } from "../../src/og/people.js";
import { PHOTO_COVER_TEXT_POSITION_OPTIONS, renderPhotoCover, type PhotoCover, type PhotoCoverInput } from "../../src/og/photo-cover.js";
import { COLORS, loadInter } from "./helpers.js";

const FIXTURES = new URL("../fixtures/people/", import.meta.url);
/** Three people standing in the lower half under a plain sky (README there). */
const GROUP_LOW = readFileSync(new URL("group-low.jpg", FIXTURES));
/** The same three in the upper half over a plain ground. */
const GROUP_HIGH = readFileSync(new URL("group-high.jpg", FIXTURES));

const fonts = loadInter();
const kickerTitle = {
  layout: "kicker-title" as const,
  kicker: "Vietnam",
  caption: "The adventure starts",
};

async function renderCover(changes: Partial<PhotoCoverInput>): Promise<PhotoCover> {
  const result = await renderPhotoCover({
    photo: GROUP_LOW,
    colors: COLORS,
    fonts,
    ...changes,
  });
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

describe("renderPhotoCover: the people on the photo", () => {
  it("lists auto after the four positions", () => {
    expect(PHOTO_COVER_TEXT_POSITION_OPTIONS).toEqual(["top", "upper", "middle", "lower", "auto"]);
  });

  it("answers no people unless asked", async () => {
    expect((await renderCover({ ...kickerTitle })).people).toBeNull();
  });

  it("finds that today's lower text covers the people standing low, and names top as clear", async () => {
    const result = await renderCover({ ...kickerTitle, findPeople: true });
    const people = result.people;
    if (people === null) throw new Error("no people answered");
    expect(result.textPosition).toBe("lower");
    expect(people.found.model).toBe(PEOPLE_MODEL);
    expect(people.people).toHaveLength(3);
    // Every one of them stands below the band's middle on the cover.
    for (const person of people.people) expect(person.box.top).toBeGreaterThan(960);
    expect(people.covered).toEqual([0, 1, 2]);
    expect(people.positions.map((check) => [check.position, check.covers.length > 0])).toEqual([
      ["top", false],
      ["upper", false],
      ["middle", true],
      ["lower", true],
    ]);
    expect(people.positions.find((check) => check.position === "lower")?.textBox).toEqual(result.textBox);
    expect(people.clearPosition).toBe("top");
  });

  it("draws auto at top over the sky above the heads, covering no one", async () => {
    const result = await renderCover({ ...kickerTitle, textPosition: "auto" });
    expect(result.textPosition).toBe("top");
    expect(result.people?.covered).toEqual([]);
    const box = result.textBox;
    if (box === null) throw new Error("no text box");
    const heads = Math.min(...(result.people?.people ?? []).map((person) => person.box.top));
    expect(box.bottom).toBeLessThan(heads);
  });

  it("draws auto low when the people stand in the upper half", async () => {
    const result = await renderCover({
      photo: GROUP_HIGH,
      ...kickerTitle,
      textPosition: "auto",
    });
    expect(result.textPosition).toBe("lower");
    expect(result.people?.covered).toEqual([]);
    expect(result.people?.clearPosition).toBe("lower");
  });

  it("takes people found earlier instead of looking again, and keeps a forced position", async () => {
    const found: PhotoPeople = {
      model: "given",
      people: [{ left: 0, top: 0, right: 1, bottom: 0.3, score: 0.9 }],
    };
    const started = Date.now();
    const result = await renderCover({
      ...kickerTitle,
      textPosition: "middle",
      people: found,
      fit: "frame",
    });
    expect(Date.now() - started).toBeLessThan(5000);
    expect(result.textPosition).toBe("middle");
    expect(result.people?.found).toEqual(found);
    // The given person fills the cover's top 30 %, from row 0 down past the band's top.
    const given = result.people?.people[0];
    expect([result.people?.people.length, given?.box.left, given?.box.top, given?.box.right, given?.score]).toEqual([1, 0, 0, 1080, 0.9]);
    expect(given?.box.bottom).toBeGreaterThan(285);
    expect(result.people?.covered).toEqual([]);
    expect(result.people?.positions.find((check) => check.position === "top")?.covers).toEqual([0]);
    expect(result.people?.clearPosition).toBe("middle");
  });

  it("with nobody to avoid, auto puts the text over the quietest part of the photo", async () => {
    // Nobody given: every position is clear, and the plain sky (top) is quieter than the people low.
    const result = await renderCover({
      ...kickerTitle,
      textPosition: "auto",
      people: { model: "given", people: [] },
    });
    expect(result.people?.people).toEqual([]);
    expect(result.textPosition).toBe("top");
  });

  it("with people at every position, auto takes the one covering the fewest pixels of people", async () => {
    const found: PhotoPeople = {
      model: "given",
      people: [
        { left: 0, top: 0, right: 1, bottom: 0.62, score: 0.9 },
        { left: 0.45, top: 0.6, right: 0.55, bottom: 1, score: 0.8 },
      ],
    };
    const result = await renderCover({
      ...kickerTitle,
      textPosition: "auto",
      people: found,
    });
    expect(result.people?.clearPosition).toBeNull();
    expect(result.textPosition).toBe("lower");
    expect(result.people?.covered).toEqual([1]);
  });

  it("answers the people without positions for a layout with its own place, and covers no one without text", async () => {
    const titleTop = await renderCover({
      layout: "title-top",
      caption: "Over the hills",
      findPeople: true,
    });
    expect(titleTop.textPosition).toBeNull();
    expect(titleTop.people?.positions).toEqual([]);
    expect(titleTop.people?.clearPosition).toBeNull();
    expect(titleTop.people?.covered).toEqual([]);
    const photo = await renderCover({ findPeople: true });
    expect(photo.people?.people).toHaveLength(3);
    expect(photo.people?.covered).toEqual([]);
  });

  it("refuses auto on a layout with its own place", async () => {
    const result = await renderPhotoCover({
      photo: GROUP_LOW,
      colors: COLORS,
      fonts,
      layout: "title-center",
      caption: "Hills",
      textPosition: "auto",
    });
    expect(result.ok ? "" : result.error).toContain('the textPosition moves only the layouts "title-bottom", "kicker-title" and "pill"');
  });

  it("refuses auto when the text cannot be drawn at any position, with the reason", async () => {
    const result = await renderPhotoCover({
      photo: GROUP_LOW,
      colors: COLORS,
      fonts,
      layout: "kicker-title",
      kicker: "Vietnam",
      caption: "Hills \u{1F642}",
      textPosition: "auto",
      people: { model: "given", people: [] },
    });
    expect(result.ok ? "" : result.error).toContain("has characters none of the loaded fonts can draw");
  });

  it("answers why the detector could not be loaded from a folder without it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "people-models-"));
    dirs.push(dir);
    const result = await renderPhotoCover({
      photo: GROUP_LOW,
      colors: COLORS,
      fonts,
      ...kickerTitle,
      findPeople: true,
      peopleModelsDir: dir,
    });
    expect(result.ok ? "" : result.error).toContain(`loading the people detector from ${dir} failed:`);
  });

  it("refuses a people finding outside the photo", async () => {
    const result = await renderPhotoCover({
      photo: GROUP_LOW,
      colors: COLORS,
      fonts,
      ...kickerTitle,
      people: {
        model: "m",
        people: [{ left: 0, top: 0, right: 2, bottom: 1, score: 1 }],
      },
    });
    expect(result.ok ? "" : result.error).toContain("people.people.0.right");
  });
});
