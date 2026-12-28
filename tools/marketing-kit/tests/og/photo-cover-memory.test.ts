import { readFileSync } from "node:fs";

import type * as ResvgModule from "@resvg/resvg-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderPhotoCover, type PhotoCover, type PhotoCoverInput } from "../../src/og/photo-cover.js";
import { COLORS, loadInter } from "./helpers.js";

/** Every frame resvg draws in this file, by its size: the kit's drawings, sync or on a libuv thread. */
const drawings = vi.hoisted(() => [] as { width: number; height: number }[]);

vi.mock("@resvg/resvg-js", async (importOriginal) => {
  const actual = await importOriginal<typeof ResvgModule>();
  class CountedResvg extends actual.Resvg {
    override render(): ResvgModule.RenderedImage {
      const image = super.render();
      drawings.push({ width: image.width, height: image.height });
      return image;
    }
  }
  const renderAsync: typeof actual.renderAsync = async (...args) => {
    const image = await actual.renderAsync(...args);
    drawings.push({ width: image.width, height: image.height });
    return image;
  };
  return { ...actual, Resvg: CountedResvg, renderAsync };
});

/** Three people standing in the lower half under a plain sky (fixtures/people/README.md). */
const PHOTO = readFileSync(new URL("../fixtures/people/group-low.jpg", import.meta.url));
/** Three boxes in the lower half, as the detector answers people: passed in, so no cover runs the detector. */
const PEOPLE = {
  model: "yolox-nano-416",
  people: [
    { left: 0.12, top: 0.52, right: 0.3, bottom: 0.98, score: 0.9 },
    { left: 0.41, top: 0.5, right: 0.59, bottom: 0.98, score: 0.9 },
    { left: 0.7, top: 0.53, right: 0.88, bottom: 0.98, score: 0.9 },
  ],
};

const fonts = loadInter();

/** The heaviest cover an app asks for: kicker and title, the tone and the position picked from the photo. */
async function renderBusiestCover(changes: Partial<PhotoCoverInput> = {}): Promise<PhotoCover> {
  const result = await renderPhotoCover({
    photo: PHOTO,
    colors: COLORS,
    fonts,
    layout: "kicker-title",
    kicker: "Vietnam",
    caption: "The adventure starts",
    tone: "auto",
    textPosition: "auto",
    people: PEOPLE,
    ...changes,
  });
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

beforeEach(() => {
  drawings.length = 0;
});

describe("renderPhotoCover: drawings and memory (issue #2099)", () => {
  it("draws the full frame once per cover, the final drawing, and at most eight frames in all", async () => {
    const cover = await renderBusiestCover();
    expect(cover.textPosition).not.toBeNull();
    const fullFrames = drawings.filter((drawing) => drawing.width === 1080 && drawing.height === 1920);
    expect(fullFrames).toHaveLength(1);
    // The backdrop at an eighth of the frame (the photo leaves the frame's top and bottom bare), four text positions in
    // their row windows, the photo's quarter-size sample, the cover; at most one more when `auto` turns the text dark.
    expect(drawings.filter((drawing) => drawing.width === 135 && drawing.height === 240)).toHaveLength(1);
    expect(drawings.length).toBeGreaterThanOrEqual(7);
    expect(drawings.length).toBeLessThanOrEqual(8);
    for (const drawing of drawings.filter((each) => each !== fullFrames[0])) expect(drawing.width * drawing.height).toBeLessThan(1080 * 1920 * 0.5);
  });

  it("lays a fixed position's text out once: the backdrop, the cover and its text, nothing drawn twice", async () => {
    await renderBusiestCover({ tone: "light", textPosition: "upper", people: undefined });
    expect(drawings).toHaveLength(3);
  });

  it("keeps resident memory flat over many covers instead of growing by a frame stack per cover", async () => {
    await renderBusiestCover();
    const before = process.memoryUsage().rss;
    for (let index = 0; index < 8; index += 1) await renderBusiestCover();
    const grown = (process.memoryUsage().rss - before) / 1024 / 1024;
    // Measured: 0.83.1 kept about 125 MB per 1080x1920 cover (about 1000 MB over eight); this kit about 0 to 60 MB in all.
    expect(grown).toBeLessThan(300);
  });

  it("encodes with the app's encodeJpeg when given, and refuses an answer that is not a JPEG", async () => {
    const seen: { width: number; height: number; quality: number; bytes: number }[] = [];
    const jpegCover = await renderBusiestCover();
    const cover = await renderBusiestCover({
      quality: 77,
      encodeJpeg: (image) => {
        seen.push({ width: image.width, height: image.height, quality: image.quality, bytes: image.data.length });
        return jpegCover.jpeg;
      },
    });
    expect(seen).toEqual([{ width: 1080, height: 1920, quality: 77, bytes: 1080 * 1920 * 4 }]);
    expect(cover.jpeg).toBe(jpegCover.jpeg);
    expect(cover.bytes).toBe(jpegCover.jpeg.length);

    const refused = await renderPhotoCover({ photo: PHOTO, colors: COLORS, fonts, id: "v1", encodeJpeg: () => Buffer.from("not a jpeg") });
    expect(refused).toEqual({ ok: false, error: 'Photo cover "v1": the encodeJpeg answered no JPEG (no start-of-image marker); answer the encoded cover\'s bytes.' });
    const failed = await renderPhotoCover({
      photo: PHOTO,
      colors: COLORS,
      fonts,
      encodeJpeg: () => Promise.reject(new Error("encoder missing")),
    });
    expect(failed).toEqual({ ok: false, error: "Photo cover: encoding the cover as a JPEG failed: encoder missing." });
  });
});
