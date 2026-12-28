import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32 } from "node:zlib";

import { Resvg } from "@resvg/resvg-js";
import jpeg from "jpeg-js";
import { afterAll, describe, expect, it } from "vitest";

import { COVER_LIGHT_TONE_MIN_CONTRAST, COVER_SAFE_BOTTOM, COVER_SAFE_TOP, getCoverBand, getCoverGridWindow, getCoverTextArea, PHOTO_COVER_FITS, isPointUnderCoverText, PHOTO_COVER_LAYOUTS, PHOTO_COVER_TEXT_POSITIONS, PHOTO_COVER_TONES, renderPhotoCover, type PhotoCover, type PhotoCoverInput, type PhotoCoverLayout } from "../../src/og/photo-cover.js";
import { getCoverCrop, getGridCoverCrop, getOrientationMatrix, getOrientedSize, readPhotoInfo, readTiffOrientation, type PhotoOrientation } from "../../src/og/photo.js";
import { COLORS, loadInter } from "./helpers.js";

type Rgb = readonly [number, number, number];

const RED: Rgb = [220, 30, 30];
const GREEN: Rgb = [30, 200, 30];
const BLUE: Rgb = [30, 30, 220];
const BLACK: Rgb = [0, 0, 0];

/** A big-endian TIFF block with one IFD0 entry: the orientation. */
function makeTiff(orientation: number): Buffer {
  return Buffer.from([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0]);
}

/** A JPEG painted by `paint`, with an EXIF APP1 segment carrying `orientation` when one is given. */
function makeJpeg(width: number, height: number, paint: (x: number, y: number) => Rgb, orientation?: number): Buffer {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = paint(x, y);
      data.set([r, g, b, 255], (y * width + x) * 4);
    }
  }
  const encoded = jpeg.encode({ data, width, height }, 95).data;
  if (orientation === undefined) return encoded;
  const payload = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), makeTiff(orientation)]);
  const header = Buffer.from([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]);
  return Buffer.concat([encoded.subarray(0, 2), header, payload, encoded.subarray(2)]);
}

/** A PNG of `rects` over black, drawn by resvg; an `eXIf` chunk after IHDR when `orientation` is given. */
function makePng(width: number, height: number, rects: string, orientation?: number): Buffer {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}"><rect width="100%" height="100%" fill="black"/>${rects}</svg>`;
  const png = new Resvg(svg, { fitTo: { mode: "original" } }).render().asPng();
  if (orientation === undefined) return png;
  const body = Buffer.concat([Buffer.from("eXIf", "latin1"), makeTiff(orientation)]);
  const chunk = Buffer.alloc(body.length + 8);
  chunk.writeUInt32BE(body.length - 4, 0);
  body.copy(chunk, 4);
  chunk.writeUInt32BE(crc32(body), body.length + 4);
  const afterHeader = 8 + 25;
  return Buffer.concat([png.subarray(0, afterHeader), chunk, png.subarray(afterHeader)]);
}

const thirds = (width: number) => (x: number) => (x < width / 3 ? RED : x < (2 * width) / 3 ? GREEN : BLUE);
/** A landscape photo: red, green and blue thirds from left to right. */
const LANDSCAPE = makeJpeg(1600, 900, thirds(1600));
/** A portrait photo: the top half red, the bottom half blue. */
const PORTRAIT = makeJpeg(900, 2000, (_x, y) => (y < 1000 ? RED : BLUE));
/** Stored as landscape (left half red, right half blue); orientations 6 and 8 make it a portrait. */
const turned = (orientation: number) => makeJpeg(2000, 900, (x) => (x < 1000 ? RED : BLUE), orientation);

const fonts = loadInter();

function cover(changes: Partial<PhotoCoverInput>): Promise<Awaited<ReturnType<typeof renderPhotoCover>>> {
  return renderPhotoCover({ photo: LANDSCAPE, colors: COLORS, fonts, ...changes });
}

async function renderPixels(changes: Partial<PhotoCoverInput>): Promise<{ width: number; height: number; data: Uint8Array; bytes: number; jpegLength: number }> {
  const result = await cover(changes);
  if (!result.ok) throw new Error(result.error);
  const decoded = jpeg.decode(result.value.jpeg, { useTArray: true });
  expect([decoded.width, decoded.height]).toEqual([result.value.width, result.value.height]);
  return { width: decoded.width, height: decoded.height, data: decoded.data, bytes: result.value.bytes, jpegLength: result.value.jpeg.length };
}

/** The pure colour (of red, green, blue, black) nearest the decoded pixel at x, y. */
function colourAt(image: { width: number; data: Uint8Array }, x: number, y: number): string {
  const offset = (y * image.width + x) * 4;
  const pixel = [image.data[offset] ?? 0, image.data[offset + 1] ?? 0, image.data[offset + 2] ?? 0];
  const named = { red: RED, green: GREEN, blue: BLUE, black: BLACK };
  const distance = (colour: Rgb) => colour.reduce((sum, channel, index) => sum + (channel - (pixel[index] ?? 0)) ** 2, 0);
  return Object.entries(named).sort(([, a], [, b]) => distance(a) - distance(b))[0]?.[0] ?? "none";
}

describe("renderPhotoCover: the crop", () => {
  const directory = mkdtempSync(join(tmpdir(), "photo-cover-"));
  afterAll(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it("covers 1080×1920 from a landscape photo around the focus point with the fit frame", async () => {
    const left = await renderPixels({ focus: { x: 0, y: 0.5 }, fit: "frame" });
    const middle = await renderPixels({ fit: "frame" });
    const right = await renderPixels({ focus: { x: 1, y: 0.5 }, fit: "frame" });
    expect([left.width, left.height, middle.width, middle.height, right.width, right.height]).toEqual([1080, 1920, 1080, 1920, 1080, 1920]);
    expect([colourAt(left, 540, 960), colourAt(middle, 540, 960), colourAt(right, 540, 960)]).toEqual(["red", "green", "blue"]);
    // The landscape photo is cut on both sides: at its centre, the edges of the frame are still the middle third.
    expect([colourAt(middle, 4, 960), colourAt(middle, 1075, 960)]).toEqual(["green", "green"]);
  });

  it("covers 1080×1920 from a portrait photo around the focus point", async () => {
    const top = await renderPixels({ photo: PORTRAIT, focus: { x: 0.5, y: 0 } });
    const bottom = await renderPixels({ photo: PORTRAIT, focus: { x: 0.5, y: 1 } });
    expect([top.width, top.height, bottom.width, bottom.height]).toEqual([1080, 1920, 1080, 1920]);
    expect([colourAt(top, 540, 960), colourAt(bottom, 540, 960)]).toEqual(["red", "blue"]);
  });

  it("returns the cover's facts: its exact size and its byte length", async () => {
    const image = await renderPixels({ size: [720, 1280] });
    expect([image.width, image.height, image.bytes]).toEqual([720, 1280, image.jpegLength]);
  });

  it.each([
    [6, ["red", "blue"]],
    [8, ["blue", "red"]],
  ])("turns a photo with EXIF orientation %i upright before cropping", async (orientation, expected) => {
    const image = await renderPixels({ photo: turned(orientation) });
    expect([colourAt(image, 540, 100), colourAt(image, 540, 1820)]).toEqual(expected);
  });

  it("turns a photo with EXIF orientation 3 (upside down)", async () => {
    const image = await renderPixels({ photo: makeJpeg(900, 2000, (_x, y) => (y < 1000 ? RED : BLUE), 3) });
    expect([colourAt(image, 540, 100), colourAt(image, 540, 1820)]).toEqual(["blue", "red"]);
  });

  it("reads a PNG, its eXIf orientation included", async () => {
    const png = makePng(2000, 900, `<rect width="1000" height="900" fill="rgb(220,30,30)"/><rect x="1000" width="1000" height="900" fill="rgb(30,30,220)"/>`, 6);
    const image = await renderPixels({ photo: png });
    expect([colourAt(image, 540, 100), colourAt(image, 540, 1820)]).toEqual(["red", "blue"]);
  });

  it("reads the photo from a path", async () => {
    const path = join(directory, "photo.jpg");
    writeFileSync(path, PORTRAIT);
    const image = await renderPixels({ photo: path, focus: { x: 0.5, y: 1 } });
    expect(colourAt(image, 540, 960)).toBe("blue");
  });
});

/** The box of the pixels the text lightens on a black photo (the scrim and shadow only darken it), or those `isLit` picks. */
function findLitBox(image: { width: number; height: number; data: Uint8Array }, isLit: (red: number) => boolean = (red) => red > 48): { top: number; bottom: number; left: number; right: number; count: number } {
  let top = image.height;
  let bottom = -1;
  let left = image.width;
  let right = -1;
  let count = 0;
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      if (!isLit(image.data[(y * image.width + x) * 4] ?? 0)) continue;
      count += 1;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  }
  return { top, bottom, left, right, count };
}


const BLACK_PHOTO = makeJpeg(1080, 1920, () => BLACK);
const GREY_PHOTO = makeJpeg(1080, 1920, () => [128, 128, 128]);

/** The red channel of the decoded pixel at x, y. */
const redAt = (image: { width: number; data: Uint8Array }, x: number, y: number) => image.data[(y * image.width + x) * 4] ?? 0;

describe("renderPhotoCover: the caption", () => {

  it("keeps the caption inside the lower half of the centre 4:5 band", async () => {
    const band = getCoverBand([1080, 1920]);
    expect(band).toEqual({ left: 0, top: 285, width: 1080, height: 1350 });
    for (const caption of ["Stop working at 49", "Your plan to retire early, counted in one evening with real numbers and no spreadsheet"]) {
      const lit = findLitBox(await renderPixels({ photo: BLACK_PHOTO, caption: caption.slice(0, 80) }));
      expect(lit.count).toBeGreaterThan(2000);
      expect(lit.top).toBeGreaterThanOrEqual(band.top + band.height / 2);
      expect(lit.bottom).toBeLessThan(band.top + band.height);
      expect([lit.left >= 0, lit.right < 1080]).toEqual([true, true]);
    }
  });

  it("draws the caption in the brand's light colour over a scrim that darkens the photo's lower part", async () => {
    const plain = await renderPixels({ photo: GREY_PHOTO });
    const captioned = await renderPixels({ photo: GREY_PHOTO, caption: "Hi" });
    const at = redAt;
    // No caption: the photo alone, no scrim.
    expect(Math.abs(at(plain, 540, 1800) - 128)).toBeLessThanOrEqual(4);
    expect(Math.abs(at(plain, 540, 300) - 128)).toBeLessThanOrEqual(4);
    // With a caption: the frame's foot is darkened, the top is untouched.
    expect(at(captioned, 20, 1800)).toBeLessThan(80);
    expect(Math.abs(at(captioned, 540, 300) - 128)).toBeLessThanOrEqual(4);
    // The text is the brand foreground (#f2f3f5), the lighter of foreground and background.
    const lit = findLitBox(await renderPixels({ photo: BLACK_PHOTO, caption: "Hi" }));
    expect(lit.count).toBeGreaterThan(500);
  });

  it("returns a caption that does not fit the band as an error, not drawn", async () => {
    const result = await cover({ caption: "W".repeat(80) });
    expect(result).toEqual({ ok: false, error: expect.stringContaining('does not fit the lower half of the centre 4:5 band (1080×1350)') as unknown });
  });

  it("returns a caption longer than 80 characters or an empty one as an error", async () => {
    const long = await cover({ caption: "a".repeat(81) });
    const empty = await cover({ caption: "   " });
    expect(long.ok ? "" : long.error).toContain("caption: the caption is longer than 80 characters");
    expect(empty.ok ? "" : empty.error).toContain("caption: the caption is empty");
  });

  it("returns a character the brand fonts cannot draw as an error, not drawn", async () => {
    const result = await cover({ caption: "Cover 猫", id: "reel-1" });
    expect(result.ok ? "" : result.error).toContain('Photo cover "reel-1": the caption "Cover 猫" has characters none of the loaded fonts can draw at its weight: "猫" (U+732B)');
  });
});

describe("renderPhotoCover: layouts", () => {
  const band = getCoverBand([1080, 1920]);
  const half = band.height / 2;
  const third = band.height / 3;
  /** The rows each layout's text must keep to: [first row, the row after the last]. */
  const regions: Record<Exclude<PhotoCoverLayout, "photo">, readonly [number, number]> = {
    "title-bottom": [band.top + half, band.top + band.height],
    "title-center": [band.top + third, band.top + 2 * third],
    "title-top": [band.top, band.top + half],
    "kicker-title": [band.top + half, band.top + band.height],
    pill: [band.top + half, band.top + band.height],
  };
  const texts: Record<Exclude<PhotoCoverLayout, "photo">, Partial<PhotoCoverInput>> = {
    "title-bottom": { caption: "Stop working at 49" },
    "title-center": { caption: "Stop working at 49" },
    "title-top": { caption: "Stop working at 49" },
    "kicker-title": { kicker: "Episode 3", caption: "Retire early, counted in one evening" },
    pill: { caption: "Lisbon, Portugal" },
  };

  it("lists the six layouts", () => {
    expect(PHOTO_COVER_LAYOUTS).toEqual(["photo", "title-bottom", "title-center", "title-top", "kicker-title", "pill"]);
  });

  it.each(Object.keys(regions) as Exclude<PhotoCoverLayout, "photo">[])("draws every text pixel of %s inside the 4:5 band, in its named part", async (layout) => {
    const [top, bottom] = regions[layout];
    const lit = findLitBox(await renderPixels({ photo: BLACK_PHOTO, layout, ...texts[layout] }));
    expect(lit.count).toBeGreaterThan(1000);
    expect([lit.top >= top, lit.bottom < bottom, lit.left >= band.left, lit.right < band.left + band.width]).toEqual([true, true, true, true]);
  });

  it("draws the kicker above the title, the block starting on the same row", async () => {
    const titleOnly = findLitBox(await renderPixels({ photo: BLACK_PHOTO, caption: "Retire early, counted in one evening" }));
    const withKicker = findLitBox(await renderPixels({ photo: BLACK_PHOTO, layout: "kicker-title", ...texts["kicker-title"] }));
    // The low block starts on one row: the kicker takes it and pushes the title down.
    expect(Math.abs(withKicker.top - titleOnly.top)).toBeLessThanOrEqual(12);
    expect(withKicker.bottom).toBeGreaterThan(titleOnly.bottom + 30);
  });

  it("draws nothing over the photo with the layout photo", async () => {
    const image = await renderPixels({ photo: GREY_PHOTO, layout: "photo" });
    expect([redAt(image, 540, 300), redAt(image, 540, 960), redAt(image, 20, 1800)].map((value) => Math.abs(value - 128) <= 4)).toEqual([true, true, true]);
  });

  it("moves the scrim with the text: the top for title-top, a band behind the text for title-center", async () => {
    const top = await renderPixels({ photo: GREY_PHOTO, layout: "title-top", caption: "Hi" });
    expect(redAt(top, 20, 100)).toBeLessThan(80);
    expect(Math.abs(redAt(top, 20, 1800) - 128)).toBeLessThanOrEqual(4);
    const centre = await renderPixels({ photo: GREY_PHOTO, layout: "title-center", caption: "Hi" });
    expect(redAt(centre, 20, 960)).toBeLessThan(80);
    expect([Math.abs(redAt(centre, 20, 300) - 128) <= 4, Math.abs(redAt(centre, 20, 1800) - 128) <= 4]).toEqual([true, true]);
  });

  it("sets the pill label in a box of the dark colour, with no scrim over the rest of the photo", async () => {
    const image = await renderPixels({ photo: GREY_PHOTO, layout: "pill", caption: "Lisbon" });
    const lit = findLitBox(await renderPixels({ photo: BLACK_PHOTO, layout: "pill", caption: "Lisbon" }));
    // Beside the label, inside the box, the photo is darkened; outside the box it is untouched.
    expect(redAt(image, lit.left - 10, Math.round((lit.top + lit.bottom) / 2))).toBeLessThan(50);
    expect([Math.abs(redAt(image, 20, 1800) - 128) <= 4, Math.abs(redAt(image, 20, lit.top) - 128) <= 4]).toEqual([true, true]);
  });

  it("draws the pill box with the brand style's corner, its own rounding without one", async () => {
    const box = async (changes: Partial<PhotoCoverInput>) => {
      const image = await renderPixels({ photo: GREY_PHOTO, layout: "pill", caption: "Lisbon", ...changes });
      return { image, box: findPixelBox(image, ([red]) => red < 60) };
    };
    const square = await box({ cornerRadius: "none" });
    const own = await box({});
    // A square box is dark right at its corner; the pill's own rounding leaves the photo there.
    expect(redAt(square.image, square.box.left + 1, square.box.top + 1)).toBeLessThan(60);
    expect(redAt(own.image, own.box.left + 1, own.box.top + 1)).toBeGreaterThan(100);
    const refused = await cover({ layout: "pill", caption: "Lisbon", cornerRadius: "round" as "s" });
    expect(refused.ok ? "" : refused.error).toContain("cornerRadius");
  });

  it("draws dark text over a light scrim with the tone dark", async () => {
    const white = makeJpeg(1080, 1920, () => [255, 255, 255]);
    const dark = findLitBox(await renderPixels({ photo: white, caption: "Stop working at 49", tone: "dark" }), (red) => red < 80);
    expect(dark.count).toBeGreaterThan(1000);
    expect([dark.top >= band.top + half, dark.bottom < band.top + band.height]).toEqual([true, true]);
    const grey = await renderPixels({ photo: GREY_PHOTO, caption: "Hi", tone: "dark" });
    expect(redAt(grey, 20, 1800)).toBeGreaterThan(170);
    // The tone light is today's default.
    const light = await renderPixels({ photo: GREY_PHOTO, caption: "Hi", tone: "light" });
    const plain = await renderPixels({ photo: GREY_PHOTO, caption: "Hi" });
    expect(redAt(light, 20, 1800)).toBe(redAt(plain, 20, 1800));
  });

  it("returns text that does not fit its part of the band as an error, not drawn", async () => {
    const centre = await cover({ layout: "title-center", caption: "W".repeat(60) });
    expect(centre.ok ? "" : centre.error).toContain("does not fit the middle third of the centre 4:5 band (1080×1350)");
    const kicker = await cover({ layout: "kicker-title", kicker: "Episode 3", caption: "W".repeat(64) });
    expect(kicker.ok ? "" : kicker.error).toContain(`the kicker "Episode 3" and the caption "${"W".repeat(64)}" do not fit the lower half`);
  });

  it("returns an overlong kicker or pill label as an error", async () => {
    const kicker = await cover({ layout: "kicker-title", kicker: "k".repeat(41), caption: "Lisbon" });
    const pill = await cover({ layout: "pill", caption: "p".repeat(33) });
    expect(kicker.ok ? "" : kicker.error).toContain("kicker: the kicker is longer than 40 characters");
    expect(pill.ok ? "" : pill.error).toBe(`Photo cover: the pill label "${"p".repeat(33)}" is longer than 32 characters.`);
  });

  it("returns a kicker or pill character the fonts cannot draw as an error, naming the text", async () => {
    const kicker = await cover({ layout: "kicker-title", kicker: "Episode 猫", caption: "Lisbon" });
    const pill = await cover({ layout: "pill", caption: "Tokyo 猫" });
    expect(kicker.ok ? "" : kicker.error).toBe(
      'Photo cover: the kicker "Episode 猫" has characters none of the loaded fonts can draw at its weight: "猫" (U+732B). Use font files that cover them.',
    );
    expect(pill.ok ? "" : pill.error).toContain('the pill label "Tokyo 猫" has characters none of the loaded fonts can draw');
  });

  it.each<[Partial<PhotoCoverInput>, string]>([
    [{ layout: "title-center" }, 'the layout "title-center" needs a caption'],
    [{ layout: "kicker-title", caption: "Lisbon" }, 'the layout "kicker-title" needs a kicker'],
    [{ layout: "photo", caption: "Lisbon" }, 'the layout "photo" draws no text; leave the caption out or pick a text layout'],
    [{ kicker: "Episode 3", caption: "Lisbon" }, 'the kicker is drawn only by the layout "kicker-title", not "title-bottom"; leave it out'],
  ])("refuses texts the layout does not take: %j", async (changes, message) => {
    const result = await cover(changes);
    expect(result).toEqual({ ok: false, error: `Photo cover: ${message}.` });
  });

  it("refuses an unknown layout or tone", async () => {
    const result = await cover({ layout: "side" as PhotoCoverLayout, tone: "grey" as "light" });
    expect(result.ok ? [] : result.error.split("\n").slice(1).map((line) => line.split(":")[0]?.trim())).toEqual(["layout", "tone"]);
  });
});

/** The box and count of the pixels `isPicked` picks by their red, green and blue. */
function findPixelBox(image: { width: number; height: number; data: Uint8Array }, isPicked: (pixel: Rgb) => boolean): { top: number; bottom: number; left: number; right: number; count: number } {
  let top = image.height;
  let bottom = -1;
  let left = image.width;
  let right = -1;
  let count = 0;
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const offset = (y * image.width + x) * 4;
      if (!isPicked([image.data[offset] ?? 0, image.data[offset + 1] ?? 0, image.data[offset + 2] ?? 0])) continue;
      count += 1;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  }
  return { top, bottom, left, right, count };
}

/** Near the test brand's accent, lime `#cff26b`: the blue channel tells it from the light text and the grey edges. */
const isLime = ([red, green, blue]: Rgb) => red > 160 && green > 200 && blue < 150;

describe("renderPhotoCover: the accent", () => {
  const kickerTitle: Partial<PhotoCoverInput> = { photo: BLACK_PHOTO, layout: "kicker-title", kicker: "Episode 3", caption: "Retire early" };

  it("draws the kicker in the brand accent above a title in the light colour", async () => {
    const image = await renderPixels({ ...kickerTitle, accent: true });
    const lime = findPixelBox(image, isLime);
    const light = findPixelBox(image, ([red, green, blue]) => red > 200 && green > 200 && blue > 200);
    expect(lime.count).toBeGreaterThan(300);
    expect(light.count).toBeGreaterThan(1000);
    // The accent is the kicker only: every lime pixel lies above the title's first light row.
    expect(lime.bottom).toBeLessThan(light.top);
    // Without the accent the kicker is the light colour: no lime anywhere.
    expect(findPixelBox(await renderPixels(kickerTitle), isLime).count).toBe(0);
  });

  it("sets the pill in a box of the brand accent with the label in the colour that reads better on it", async () => {
    const image = await renderPixels({ photo: BLACK_PHOTO, layout: "pill", caption: "Lisbon", accent: true });
    const box = findPixelBox(image, isLime);
    expect(box.count).toBeGreaterThan(20_000);
    // The label is the dark background (#0c0c0d), which reads better on lime than the light foreground.
    let dark = 0;
    for (let y = box.top; y <= box.bottom; y += 1) {
      for (let x = box.left; x <= box.right; x += 1) if ((image.data[(y * image.width + x) * 4 + 2] ?? 255) < 60) dark += 1;
    }
    expect(dark).toBeGreaterThan(500);
    expect(findPixelBox(image, ([red, green, blue]) => red > 200 && green > 200 && blue > 200).count).toBe(0);
  });

  it("draws the same cover without the accent as with accent false", async () => {
    for (const changes of [kickerTitle, { photo: GREY_PHOTO, layout: "pill" as const, caption: "Lisbon" }]) {
      const plain = await renderCover(changes);
      const off = await renderCover({ ...changes, accent: false });
      expect(off.jpeg.equals(plain.jpeg)).toBe(true);
    }
  });

  it("refuses the accent on a layout that has no place for it", async () => {
    const result = await cover({ caption: "Lisbon", accent: true });
    expect(result).toEqual({ ok: false, error: 'Photo cover: the accent is drawn only by the layouts "kicker-title" and "pill", not "title-bottom"; leave it out.' });
  });

  it("refuses a kicker accent under 3:1 against the scrim", async () => {
    const result = await cover({ ...kickerTitle, accent: true, colors: { ...COLORS, accent: "#333333" } });
    expect(result.ok ? "" : result.error).toMatch(/^Photo cover: the accent #333333 has a contrast of 1\.\d\d:1 against the scrim #0c0c0d, under 3:1; pick a lighter accent, the other tone or accentStyle "box"\.$/);
  });

  it("sets the kicker on a box of the accent with accentStyle box, its text the colour that reads better on it", async () => {
    const result = await renderCover({ ...kickerTitle, accent: true, accentStyle: "box" });
    expect(result.accent).toEqual({ style: "box", contrast: expect.closeTo(15.42, 2) as number });
    const image = await renderPixels({ ...kickerTitle, accent: true, accentStyle: "box" });
    const box = findPixelBox(image, isLime);
    const light = findPixelBox(image, ([red, green, blue]) => red > 200 && green > 200 && blue > 200);
    // A filled box, not a kicker's glyphs: thousands of lime pixels, all above the title.
    expect(box.count).toBeGreaterThan(8_000);
    expect(box.bottom).toBeLessThan(light.top);
    // The kicker's text on the box is the dark background colour (#0c0c0d), which reads better on lime.
    let dark = 0;
    for (let y = box.top; y <= box.bottom; y += 1) {
      for (let x = box.left; x <= box.right; x += 1) if ((image.data[(y * image.width + x) * 4 + 1] ?? 255) < 60) dark += 1;
    }
    expect(dark).toBeGreaterThan(300);
  });

  it("boxes a kicker accent too weak as text with accentStyle auto, and keeps one that reads as text", async () => {
    const weak = await renderCover({ ...kickerTitle, accent: true, accentStyle: "auto", colors: { ...COLORS, accent: "#333333" } });
    expect(weak.accent?.style).toBe("box");
    expect(weak.accent?.contrast).toBeGreaterThanOrEqual(3);
    const strong = await renderCover({ ...kickerTitle, accent: true, accentStyle: "auto" });
    expect(strong.accent).toEqual({ style: "text", contrast: expect.closeTo(15.42, 2) as number });
    const text = await renderCover({ ...kickerTitle, accent: true });
    expect(strong.jpeg.equals(text.jpeg)).toBe(true);
  });

  it("reports the accent it drew, and none without it", async () => {
    expect((await renderCover({ photo: BLACK_PHOTO, layout: "pill", caption: "Lisbon", accent: true })).accent?.style).toBe("box");
    expect((await renderCover(kickerTitle)).accent).toBeNull();
  });

  it("refuses a boxed kicker accent neither text colour reads on at 3:1, with the reason", async () => {
    const result = await cover({ ...kickerTitle, accent: true, accentStyle: "auto", colors: { ...COLORS, foreground: "#ffffff", background: "#888888", accent: "#bbbbbb" } });
    expect(result.ok ? "" : result.error).toMatch(/^Photo cover: the accent #bbbbbb as a box has a contrast of \d\.\d\d:1 against the kicker #(?:ffffff|888888), under 3:1; pick an accent that reads with the foreground or the background\.$/);
  });

  it("refuses an accentStyle without the accent", async () => {
    const result = await cover({ ...kickerTitle, accentStyle: "box" });
    expect(result).toEqual({ ok: false, error: "Photo cover: the accentStyle needs accent: true; leave it out or set the accent." });
  });

  it("refuses a pill accent neither text colour reads on at 3:1", async () => {
    const result = await cover({ photo: BLACK_PHOTO, layout: "pill", caption: "Lisbon", accent: true, colors: { ...COLORS, foreground: "#ffffff", background: "#888888", accent: "#bbbbbb" } });
    expect(result.ok ? "" : result.error).toMatch(/^Photo cover: the accent #bbbbbb has a contrast of \d\.\d\d:1 against the pill label #(?:ffffff|888888), under 3:1; pick an accent that reads with the foreground or the background\.$/);
  });
});

async function renderCover(changes: Partial<PhotoCoverInput>): Promise<PhotoCover> {
  const result = await cover(changes);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

describe("renderPhotoCover: the text box", () => {
  const band = getCoverBand([1080, 1920]);

  it("answers the drawn caption's box: every lit pixel inside it, the rows above the scrim untouched", async () => {
    const caption = "Stop working at 49";
    const captioned = await renderCover({ photo: BLACK_PHOTO, caption });
    const box = captioned.textBox;
    if (box === null) throw new Error("the captioned cover has no text box");
    const decoded = jpeg.decode(captioned.jpeg, { useTArray: true });
    const lit = findLitBox(decoded);
    expect(lit.count).toBeGreaterThan(2000);
    expect([lit.left >= box.left, lit.right < box.right, lit.top >= box.top, lit.bottom < box.bottom]).toEqual([true, true, true, true]);
    // The box is tight: it holds the glyphs and their shadow, but only a few dozen pixels past the glyphs on any side.
    expect([lit.left - box.left, box.right - 1 - lit.right, lit.top - box.top, box.bottom - 1 - lit.bottom].every((gap) => gap >= 0 && gap <= 24)).toBe(true);
    expect([box.top >= band.top + band.height / 2, box.bottom <= band.top + band.height]).toEqual([true, true]);

    const grey = jpeg.decode((await renderCover({ photo: GREY_PHOTO, caption })).jpeg, { useTArray: true });
    const plain = jpeg.decode((await renderCover({ photo: GREY_PHOTO, layout: "photo" })).jpeg, { useTArray: true });
    // The scrim fades in a fifth of the band above the text; whole 16-row JPEG blocks above it are the photo alone.
    const untouchedRows = Math.floor((box.top - Math.round(band.height / 5)) / 16) * 16;
    expect(untouchedRows).toBeGreaterThan(900);
    const rowBytes = untouchedRows * 1080 * 4;
    expect(Buffer.from(grey.data.subarray(0, rowBytes)).equals(Buffer.from(plain.data.subarray(0, rowBytes)))).toBe(true);
  });

  it.each(["title-center", "title-top", "kicker-title", "pill"] as const)("answers a box that holds every lit pixel of %s", async (layout) => {
    const texts = { "title-center": { caption: "Hi there" }, "title-top": { caption: "Hi there" }, "kicker-title": { kicker: "Episode 3", caption: "Hi there" }, pill: { caption: "Lisbon" } };
    const result = await renderCover({ photo: BLACK_PHOTO, layout, ...texts[layout] });
    const box = result.textBox;
    if (box === null) throw new Error(`the ${layout} cover has no text box`);
    const lit = findLitBox(jpeg.decode(result.jpeg, { useTArray: true }));
    expect([lit.left >= box.left, lit.right < box.right, lit.top >= box.top, lit.bottom < box.bottom]).toEqual([true, true, true, true]);
  });

  it("answers no text box for the layout photo", async () => {
    expect((await renderCover({ layout: "photo" })).textBox).toBeNull();
    expect((await renderCover({})).textBox).toBeNull();
  });
});

describe("renderPhotoCover: the text position", () => {
  const band = getCoverBand([1080, 1920]);
  const kickerTitle = { layout: "kicker-title" as const, kicker: "Vietnam", caption: "The adventure starts" };

  it("lists the four positions", () => {
    expect(PHOTO_COVER_TEXT_POSITIONS).toEqual(["top", "upper", "middle", "lower"]);
  });

  it("sets the pill and title of top in the band's top quarter, with its head just under the band's top", async () => {
    const result = await renderCover({ photo: BLACK_PHOTO, ...kickerTitle, textPosition: "top" });
    const box = result.textBox;
    if (box === null) throw new Error("the top cover has no text box");
    const lit = findLitBox(jpeg.decode(result.jpeg, { useTArray: true }));
    // The head sits 48 px under the band's top (row 285), about 17 % of the cover's height.
    expect([lit.top >= band.top + 40, lit.top <= band.top + 70]).toEqual([true, true]);
    expect([box.top >= band.top, box.bottom <= band.top + band.height / 4]).toEqual([true, true]);
    expect(result.textPosition).toBe("top");
  });

  it("starts the text of upper about a quarter down the cover, above the band's lower third", async () => {
    const result = await renderCover({ photo: BLACK_PHOTO, ...kickerTitle, textPosition: "upper" });
    const lit = findLitBox(jpeg.decode(result.jpeg, { useTArray: true }));
    // The head sits 15 % of the band under its top: row 487 of 1920, about 25 %.
    expect([lit.top >= 487, lit.top <= 515, lit.bottom < band.top + (2 * band.height) / 3]).toEqual([true, true, true]);
    expect(result.textPosition).toBe("upper");
  });

  it("centres the text of middle in the band's middle third", async () => {
    const result = await renderCover({ photo: BLACK_PHOTO, ...kickerTitle, textPosition: "middle" });
    const lit = findLitBox(jpeg.decode(result.jpeg, { useTArray: true }));
    const third = band.height / 3;
    expect([lit.top >= band.top + third, lit.bottom < band.top + 2 * third]).toEqual([true, true]);
    // Centred: the space above the text and below it in the third differ by little.
    expect(Math.abs(lit.top - (band.top + third) - (band.top + 2 * third - 1 - lit.bottom))).toBeLessThanOrEqual(40);
  });

  it("orders the four positions from the top down", async () => {
    const tops = await Promise.all(PHOTO_COVER_TEXT_POSITIONS.map(async (textPosition) => (await renderCover({ photo: BLACK_PHOTO, ...kickerTitle, textPosition })).textBox?.top ?? -1));
    expect(tops.every((top, index) => index === 0 || top > (tops[index - 1] ?? Infinity))).toBe(true);
  });

  it("draws lower byte for byte as a cover without a position, and answers lower for it", async () => {
    const plain = await renderCover({ photo: GREY_PHOTO, ...kickerTitle, accent: true, accentStyle: "box" });
    const lower = await renderCover({ photo: GREY_PHOTO, ...kickerTitle, accent: true, accentStyle: "box", textPosition: "lower" });
    expect(lower.jpeg.equals(plain.jpeg)).toBe(true);
    expect([plain.textPosition, lower.textPosition]).toEqual(["lower", "lower"]);
    expect(lower.textBox).toEqual(plain.textBox);
  });

  it("moves only the text and its scrim: the photo is the same where neither reaches", async () => {
    const photo = (await renderCover({ photo: GREY_PHOTO, layout: "photo" })).jpeg;
    const top = await renderCover({ photo: GREY_PHOTO, ...kickerTitle, textPosition: "top" });
    const box = top.textBox;
    if (box === null) throw new Error("the top cover has no text box");
    // The scrim of top falls from the frame's top and fades out a fifth of the band under the text; whole JPEG
    // blocks below that are the photo alone, the same crop as the cover without text.
    const firstUntouched = Math.ceil((box.bottom + Math.round(band.height / 5)) / 16) * 16;
    expect(firstUntouched).toBeLessThan(1000);
    const decodedTop = jpeg.decode(top.jpeg, { useTArray: true });
    const decodedPhoto = jpeg.decode(photo, { useTArray: true });
    const start = firstUntouched * 1080 * 4;
    expect(Buffer.from(decodedTop.data.subarray(start)).equals(Buffer.from(decodedPhoto.data.subarray(start)))).toBe(true);
    expect(redAt(decodedTop, 20, 100)).toBeLessThan(80);
  });

  it("sets a soft stripe of scrim around the text of upper and middle, the photo's top and foot untouched", async () => {
    for (const textPosition of ["upper", "middle"] as const) {
      const result = await renderCover({ photo: GREY_PHOTO, ...kickerTitle, textPosition });
      const box = result.textBox;
      if (box === null) throw new Error(`the ${textPosition} cover has no text box`);
      const image = jpeg.decode(result.jpeg, { useTArray: true });
      expect([redAt(image, 20, Math.round((box.top + box.bottom) / 2)) < 80, Math.abs(redAt(image, 20, 60) - 128) <= 4, Math.abs(redAt(image, 20, 1850) - 128) <= 4]).toEqual([true, true, true]);
    }
  });

  it("moves the title-bottom caption and the pill too", async () => {
    const title = await renderCover({ photo: BLACK_PHOTO, caption: "Stop working at 49", textPosition: "top" });
    const pill = await renderCover({ photo: BLACK_PHOTO, layout: "pill", caption: "Lisbon", textPosition: "top" });
    expect([title.textBox !== null && title.textBox.bottom <= band.top + band.height / 4, pill.textBox !== null && pill.textBox.bottom <= band.top + band.height / 4]).toEqual([true, true]);
    expect([title.textPosition, pill.textPosition]).toEqual(["top", "top"]);
  });

  it("answers no position for the layouts that have their own place", async () => {
    const centre = await renderCover({ photo: BLACK_PHOTO, layout: "title-center", caption: "Hi" });
    const bare = await renderCover({ photo: BLACK_PHOTO, layout: "photo" });
    expect([centre.textPosition, bare.textPosition]).toEqual([null, null]);
  });

  it.each(["title-top", "title-center", "photo"] as const)("refuses a position on the layout %s", async (layout) => {
    const result = await cover({ layout, ...(layout === "photo" ? {} : { caption: "Hi" }), textPosition: "top" });
    expect(result.ok ? "" : result.error).toContain(`the textPosition moves only the layouts "title-bottom", "kicker-title" and "pill", not "${layout}", which has its own place; leave it out.`);
  });

  it("refuses text that does not fit the part of the band its position keeps to, naming it", async () => {
    const top = await cover({ ...kickerTitle, caption: "W".repeat(80), textPosition: "top" });
    expect(top.ok ? "" : top.error).toContain("do not fit the upper half of the centre 4:5 band");
    const upper = await cover({ ...kickerTitle, caption: "W".repeat(80), textPosition: "upper" });
    expect(upper.ok ? "" : upper.error).toContain("do not fit the upper two thirds of the centre 4:5 band");
  });

  it("refuses an unknown position", async () => {
    const result = await cover({ ...kickerTitle, textPosition: "bottom" as "top" });
    expect(result.ok ? "" : result.error.split("\n").slice(1).map((line) => line.split(":")[0]?.trim())).toEqual(["textPosition"]);
  });

  it("scales the position with the band: the preview's top text sits where the full cover's does, at half size", async () => {
    const full = await renderCover({ photo: BLACK_PHOTO, ...kickerTitle, textPosition: "upper" });
    const half = await renderCover({ photo: BLACK_PHOTO, ...kickerTitle, textPosition: "upper", size: [540, 960] });
    expect(Math.abs((half.textBox?.top ?? 0) * 2 - (full.textBox?.top ?? 0))).toBeLessThanOrEqual(8);
  });
});

describe("renderPhotoCover: the text offset", () => {
  const area = getCoverTextArea([1080, 1920]);
  const kickerTitle = { layout: "kicker-title" as const, kicker: "Vietnam", caption: "The adventure starts" };
  const offsetBox = async (textOffsetPercent: number, changes: Partial<PhotoCoverInput> = {}) => {
    const result = await renderCover({ photo: BLACK_PHOTO, ...kickerTitle, textOffsetPercent, ...changes });
    if (result.textBox === null) throw new Error(`the cover at ${String(textOffsetPercent)} has no text box`);
    return { result, box: result.textBox };
  };

  it("keeps the text area clear of the networks' top bar and bottom buttons: rows 288 to 1248 of 1920", () => {
    expect([COVER_SAFE_TOP, COVER_SAFE_BOTTOM]).toEqual([0.15, 0.35]);
    expect(area).toEqual({ top: 288, bottom: 1248 });
    expect(getCoverTextArea([540, 960])).toEqual({ top: 144, bottom: 624 });
  });

  it("keeps the area inside the centre band when the frame is wider than 9:16", () => {
    // A square frame's band starts below its top bar, so the band's own top bounds the area.
    const band = getCoverBand([1080, 1080]);
    expect(getCoverTextArea([1080, 1080])).toEqual({ top: Math.max(band.top, 162), bottom: Math.min(band.top + band.height, 702) });
  });

  it("sets 0 at the area's top, 100 at its foot and 50 in its middle", async () => {
    const [zero, half, full] = await Promise.all([offsetBox(0), offsetBox(50), offsetBox(100)]);
    expect(zero.box.top).toBe(area.top);
    expect(full.box.bottom).toBe(area.bottom);
    const height = zero.box.bottom - zero.box.top;
    expect(Math.abs(half.box.top - (area.top + (area.bottom - area.top - height) / 2))).toBeLessThanOrEqual(1);
    expect([half.box.bottom - half.box.top, full.box.bottom - full.box.top]).toEqual([height, height]);
  });

  it("ends 100 above the networks' bottom buttons, higher than the lower position", async () => {
    const full = await offsetBox(100);
    const lower = await renderCover({ photo: BLACK_PHOTO, ...kickerTitle });
    expect(full.box.bottom).toBeLessThanOrEqual(1920 - 672);
    expect(full.box.bottom).toBeLessThan(lower.textBox?.bottom ?? 0);
  });

  it("moves the block in the same shape: the drawn text is the same pixels shifted", async () => {
    const [a, b] = await Promise.all([offsetBox(10), offsetBox(70)]);
    const shift = b.box.top - a.box.top;
    expect(shift).toBeGreaterThan(0);
    const imageA = jpeg.decode(a.result.jpeg, { useTArray: true });
    const imageB = jpeg.decode(b.result.jpeg, { useTArray: true });
    const litA = findLitBox(imageA);
    const litB = findLitBox(imageB);
    expect([litB.top - litA.top, litB.bottom - litA.bottom, litB.left, litB.right]).toEqual([shift, shift, litA.left, litA.right]);
  });

  it("answers the offset and no position, and takes fractions", async () => {
    const { result } = await offsetBox(37.5);
    expect([result.textOffsetPercent, result.textPosition]).toEqual([37.5, null]);
    const positioned = await renderCover({ photo: BLACK_PHOTO, ...kickerTitle, textPosition: "top" });
    expect([positioned.textOffsetPercent, positioned.textPosition]).toEqual([null, "top"]);
  });

  it("sets a soft stripe of scrim around the text, the photo's top and foot untouched", async () => {
    const { result, box } = await offsetBox(40, { photo: GREY_PHOTO });
    const image = jpeg.decode(result.jpeg, { useTArray: true });
    expect([redAt(image, 20, Math.round((box.top + box.bottom) / 2)) < 80, Math.abs(redAt(image, 20, 60) - 128) <= 4, Math.abs(redAt(image, 20, 1850) - 128) <= 4]).toEqual([true, true, true]);
  });

  it("moves the title-bottom caption and the pill too", async () => {
    const title = await renderCover({ photo: BLACK_PHOTO, caption: "Stop working at 49", textOffsetPercent: 0 });
    const pill = await renderCover({ photo: BLACK_PHOTO, layout: "pill", caption: "Lisbon", textOffsetPercent: 100 });
    expect([title.textBox?.top, pill.textBox?.bottom]).toEqual([area.top, area.bottom]);
  });

  it("scales with the cover: the half-size preview's block sits at half the rows", async () => {
    const full = await offsetBox(30);
    const half = await offsetBox(30, { size: [540, 960] });
    expect(Math.abs((half.box.top * 2) - full.box.top)).toBeLessThanOrEqual(8);
  });

  it("reads the tone auto under the offset text", async () => {
    const sky = makeJpeg(1080, 1920, (_x, y) => (y < 900 ? [235, 240, 245] : [40, 35, 30]));
    const result = await renderCover({ photo: sky, ...kickerTitle, tone: "auto", textOffsetPercent: 0 });
    expect([result.tone, result.textOffsetPercent]).toEqual(["dark", 0]);
  });

  it("refuses the offset together with a position", async () => {
    const result = await cover({ ...kickerTitle, textPosition: "top", textOffsetPercent: 20 });
    expect(result.ok ? "" : result.error).toContain("the textPosition and the textOffsetPercent both place the text block; give one of them.");
    const auto = await cover({ ...kickerTitle, textPosition: "auto", textOffsetPercent: 20 });
    expect(auto.ok ? "" : auto.error).toContain("the textPosition and the textOffsetPercent both place the text block; give one of them.");
  });

  it.each(["title-top", "title-center", "photo"] as const)("refuses an offset on the layout %s", async (layout) => {
    const result = await cover({ layout, ...(layout === "photo" ? {} : { caption: "Hi" }), textOffsetPercent: 50 });
    expect(result.ok ? "" : result.error).toContain(`the textOffsetPercent moves only the layouts "title-bottom", "kicker-title" and "pill", not "${layout}", which has its own place; leave it out.`);
  });

  it.each([
    [-1, "the textOffsetPercent is under 0; 0 sets the text at the top of the text area"],
    [100.5, "the textOffsetPercent is over 100; 100 sets the text at the foot of the text area"],
  ])("refuses the offset %s, naming the nearest that fits", async (textOffsetPercent, sentence) => {
    const result = await cover({ ...kickerTitle, textOffsetPercent });
    expect(result.ok ? "" : result.error).toContain(`textOffsetPercent: ${sentence}`);
  });

  it("refuses a block taller than the text area at any offset, naming the area's rows", async () => {
    // A 4:5 frame: the band is the whole frame and the area rows 203 to 878, too short for this block.
    expect(getCoverTextArea([1080, 1350])).toEqual({ top: 203, bottom: 878 });
    const tall = await cover({ ...kickerTitle, caption: "W".repeat(80), size: [1080, 1350], textOffsetPercent: 50 });
    expect(tall.ok ? "" : tall.error).toContain("do not fit rows 203 to 878 of the centre 4:5 band, clear of the networks' top bar and bottom buttons; shorten them");
  });
});

describe("renderPhotoCover: the tone auto", () => {
  /** A bright sky over the upper half, dark people over the lower one. */
  const SKY_OVER_PEOPLE = makeJpeg(900, 1600, (_x, y) => (y < 800 ? [235, 240, 245] : [40, 35, 30]));
  const kickerTitle = { layout: "kicker-title" as const, kicker: "Hanoi", caption: "Above the heads" };

  it("lists the tones", () => {
    expect(PHOTO_COVER_TONES).toEqual(["light", "dark", "auto"]);
  });

  it("draws dark text over a bright sky, the same cover as the tone dark", async () => {
    const auto = await renderCover({ photo: SKY_OVER_PEOPLE, ...kickerTitle, textPosition: "top", tone: "auto" });
    const dark = await renderCover({ photo: SKY_OVER_PEOPLE, ...kickerTitle, textPosition: "top", tone: "dark" });
    expect([auto.tone, dark.tone, auto.jpeg.equals(dark.jpeg)]).toEqual(["dark", "dark", true]);
    expect((auto.backdropContrast ?? Infinity) < COVER_LIGHT_TONE_MIN_CONTRAST).toBe(true);
    expect(dark.backdropContrast).toBeNull();
    // The title is near-black on the sky: the text box holds pixels far darker than the sky.
    const image = jpeg.decode(auto.jpeg, { useTArray: true });
    const box = auto.textBox;
    if (box === null) throw new Error("the auto cover has no text box");
    let inked = 0;
    for (let y = box.top; y < box.bottom; y += 1) {
      for (let x = box.left; x < box.right; x += 1) if ((image.data[(y * image.width + x) * 4] ?? 255) < 60) inked += 1;
    }
    expect(inked > 500).toBe(true);
    // Above the text the sky stays bright under the light scrim.
    expect((image.data[(100 * image.width + 540) * 4] ?? 0) > 180).toBe(true);
  });

  it("draws light text over the dark lower half, the same cover as the tone light", async () => {
    const auto = await renderCover({ photo: SKY_OVER_PEOPLE, ...kickerTitle, tone: "auto" });
    const light = await renderCover({ photo: SKY_OVER_PEOPLE, ...kickerTitle });
    expect([auto.tone, light.tone, auto.jpeg.equals(light.jpeg)]).toEqual(["light", "light", true]);
    expect((auto.backdropContrast ?? 0) >= COVER_LIGHT_TONE_MIN_CONTRAST).toBe(true);
  });

  it("keeps the tone light and measures nothing for a cover without text", async () => {
    const auto = await renderCover({ photo: SKY_OVER_PEOPLE, tone: "auto" });
    expect([auto.tone, auto.backdropContrast]).toEqual(["light", null]);
  });

  it("takes the dark tone over a sky even when the light tone would refuse the accent", async () => {
    const colors = { ...COLORS, accent: "#333333" };
    const auto = await renderCover({ photo: SKY_OVER_PEOPLE, ...kickerTitle, textPosition: "top", tone: "auto", accent: true, colors });
    expect([auto.tone, auto.accent?.style]).toEqual(["dark", "text"]);
    const low = await cover({ photo: SKY_OVER_PEOPLE, ...kickerTitle, tone: "auto", accent: true, colors });
    expect(low.ok ? "" : low.error).toMatch(/^Photo cover: the accent #333333 has a contrast of 1\.\d\d:1 against the scrim #0c0c0d, under 3:1;/);
  });

  it("refuses an accent neither tone reads on", async () => {
    const result = await cover({ photo: SKY_OVER_PEOPLE, layout: "pill", caption: "Lisbon", tone: "auto", accent: true, colors: { ...COLORS, foreground: "#ffffff", background: "#888888", accent: "#bbbbbb" } });
    expect(result.ok ? "" : result.error).toMatch(/^Photo cover: the accent #bbbbbb has a contrast of \d\.\d\d:1 against the pill label/);
  });
});

describe("renderPhotoCover: the focus point", () => {
  /** The focus mapped by the crop, as the cover answers it. */
  const expectedFocus = (photo: { width: number; height: number }, focus: { x: number; y: number }) => {
    const crop = getCoverCrop(photo, [1080, 1920], focus);
    return { x: crop.x + focus.x * photo.width * crop.scale, y: crop.y + focus.y * photo.height * crop.scale };
  };

  it("lands a landscape photo's focus at the centre (fit frame), or off-centre where the photo's edge stops the shift", async () => {
    const centre = await renderCover({ focus: { x: 0.5, y: 0.5 }, fit: "frame" });
    expect(centre.focusPoint).toEqual(expectedFocus({ width: 1600, height: 900 }, { x: 0.5, y: 0.5 }));
    expect(centre.focusPoint).toEqual({ x: 540, y: 960 });
    // Near the left edge the photo cannot move further right: the focus lands left of the centre.
    const edge = await renderCover({ focus: { x: 0.05, y: 0.5 }, fit: "frame" });
    expect(edge.focusPoint).toEqual(expectedFocus({ width: 1600, height: 900 }, { x: 0.05, y: 0.5 }));
    expect(edge.focusPoint.x).toBeCloseTo(0.05 * 1600 * (1920 / 900), 9);
  });

  it("lands a portrait photo's focus near its top edge where the crop stops", async () => {
    const result = await renderCover({ photo: PORTRAIT, focus: { x: 0.5, y: 0.1 }, fit: "frame" });
    expect(result.focusPoint).toEqual(expectedFocus({ width: 900, height: 2000 }, { x: 0.5, y: 0.1 }));
    expect(result.focusPoint.x).toBeCloseTo(540, 9);
    expect(result.focusPoint.y).toBeCloseTo(240, 9);
  });

  it("maps the focus on the upright photo for an EXIF-rotated one", async () => {
    const result = await renderCover({ photo: turned(6), focus: { x: 0.5, y: 0.9 }, fit: "frame" });
    // Stored 2000×900, upright 900×2000: the crop is the portrait's, and the focus sits on the blue lower half.
    expect(result.focusPoint).toEqual(expectedFocus({ width: 900, height: 2000 }, { x: 0.5, y: 0.9 }));
    expect(result.focusPoint.y).toBeCloseTo(1680, 9);
    const image = jpeg.decode(result.jpeg, { useTArray: true });
    expect(colourAt(image, Math.round(result.focusPoint.x), Math.round(result.focusPoint.y))).toBe("blue");
  });
});

describe("renderPhotoCover: the profile grid", () => {
  /** An upright 3:4 phone photo: the top half red, the bottom half blue. */
  const PHONE = makeJpeg(900, 1200, (_x, y) => (y < 600 ? RED : BLUE));
  const kicker = { layout: "kicker-title", kicker: "Ha Long Bay", accent: true, accentStyle: "box" } as const;

  it("names the fits, grid first", () => {
    expect(PHOTO_COVER_FITS).toEqual(["grid", "frame"]);
  });

  it("finds the grid window: the centre 3:4 of the frame", () => {
    expect(getCoverGridWindow([1080, 1920])).toEqual({ left: 0, top: 240, width: 1080, height: 1440 });
    expect(getCoverGridWindow([720, 1280])).toEqual({ left: 0, top: 160, width: 720, height: 960 });
    expect(getCoverGridWindow([1080, 1080])).toEqual({ left: 135, top: 0, width: 810, height: 1080 });
  });

  it("fits an upright 3:4 photo exactly into the window, leaving the frame's top and bottom bare", () => {
    const window = getCoverGridWindow([1080, 1920]);
    expect(getGridCoverCrop({ width: 900, height: 1200 }, [1080, 1920], window, { x: 0.5, y: 0.88 })).toEqual({ scale: 1.2, x: 0, y: 240, isFrameCovered: false });
  });

  it("keeps a 9:16 photo's focus inside the window, covering the whole frame when the focus allows", () => {
    const window = getCoverGridWindow([1080, 1920]);
    expect(getGridCoverCrop({ width: 1080, height: 1920 }, [1080, 1920], window, { x: 0.5, y: 0.5 })).toEqual({ scale: 1, x: 0, y: 0, isFrameCovered: true });
    // Focus at 0.88 (row 1689.6 when frame-filled): moved up to a tenth of the window above its foot (row 1536).
    const low = getGridCoverCrop({ width: 1080, height: 1920 }, [1080, 1920], window, { x: 0.5, y: 0.88 });
    expect([low.x, low.y, low.isFrameCovered]).toEqual([0, 1536 - 0.88 * 1920, false]);
    // At the photo's very edge the photo still covers the window: it moves no further than 240 rows.
    expect(getGridCoverCrop({ width: 1080, height: 1920 }, [1080, 1920], window, { x: 0.5, y: 1 })).toEqual({ scale: 1, x: 0, y: -240, isFrameCovered: false });
  });

  it("draws the whole upright 3:4 photo inside the window over its own edges stretched and blurred", async () => {
    const image = await renderPixels({ photo: PHONE, focus: { x: 0.5, y: 0.95 } });
    // The photo: red rows 240 to 959, blue rows 960 to 1679; the bands continue its edges, never the black shade.
    expect([colourAt(image, 540, 60), colourAt(image, 540, 300), colourAt(image, 540, 1600), colourAt(image, 540, 1860), colourAt(image, 4, 4), colourAt(image, 1075, 1915)]).toEqual(["red", "red", "blue", "blue", "red", "blue"]);
    const cover = await renderCover({ photo: PHONE, focus: { x: 0.5, y: 0.95 } });
    expect(cover.focusPoint).toEqual({ x: 540, y: 240 + 0.95 * 1440 });
  });

  it("crops as before 0.84.0 with the fit frame", async () => {
    const framed = await renderCover({ photo: PHONE, focus: { x: 0.5, y: 0.88 }, fit: "frame" });
    const crop = getCoverCrop({ width: 900, height: 1200 }, [1080, 1920], { x: 0.5, y: 0.88 });
    expect(framed.focusPoint).toEqual({ x: crop.x + 0.5 * 900 * crop.scale, y: crop.y + 0.88 * 1200 * crop.scale });
    expect(framed.focusPoint.y).toBeCloseTo(1689.6, 9);
  });

  it("starts every low block of a kicker and a title on one or two lines on one row", async () => {
    const oneLine = await renderCover({ photo: BLACK_PHOTO, ...kicker, caption: "Ha Giang" });
    const twoLines = await renderCover({ photo: BLACK_PHOTO, ...kicker, caption: "Floating shop in the bay" });
    const twoLargeLines = await renderCover({ photo: BLACK_PHOTO, ...kicker, caption: "Ha Giang Loop" });
    expect([oneLine.textBox?.top, twoLines.textBox?.top, twoLargeLines.textBox?.top]).toEqual([1180, 1180, 1180]);
    expect((oneLine.textBox?.bottom ?? 0) < (twoLines.textBox?.bottom ?? 0)).toBe(true);
  });

  it("moves a block too tall for the row up to end at the foot, as before", async () => {
    const threeLines = await renderCover({ photo: BLACK_PHOTO, ...kicker, caption: "Three days on a slow wooden boat in the green bay of Ha Long" });
    const tall = await renderCover({ photo: BLACK_PHOTO, ...kicker, caption: "WWWW WWWW WWWW WWWW WWWW WWWW WWWW WWWW WWWW WWWW" });
    expect([(threeLines.textBox?.top ?? 0) < 1180, threeLines.textBox?.bottom, (tall.textBox?.top ?? 0) < (threeLines.textBox?.top ?? 0), tall.textBox?.bottom]).toEqual([true, 1547, true, 1547]);
  });
});

describe("isPointUnderCoverText", () => {
  const withBox = { textBox: { left: 100, top: 1200, right: 980, bottom: 1400 } };

  it("tells a point inside the box from one outside it, right and bottom excluded", () => {
    expect([
      isPointUnderCoverText(withBox, { x: 540, y: 1300 }),
      isPointUnderCoverText(withBox, { x: 100, y: 1200 }),
      isPointUnderCoverText(withBox, { x: 980, y: 1300 }),
      isPointUnderCoverText(withBox, { x: 540, y: 1400 }),
      isPointUnderCoverText(withBox, { x: 540, y: 960 }),
    ]).toEqual([true, true, false, false, false]);
  });

  it("grows the box by the margin on every side", () => {
    expect([
      isPointUnderCoverText(withBox, { x: 540, y: 1150 }, 50),
      isPointUnderCoverText(withBox, { x: 540, y: 1149 }, 50),
      isPointUnderCoverText(withBox, { x: 1029, y: 1300 }, 50),
      isPointUnderCoverText(withBox, { x: 1030, y: 1300 }, 50),
    ]).toEqual([true, false, true, false]);
  });

  it("never puts a point under a cover without text", () => {
    expect(isPointUnderCoverText({ textBox: null }, { x: 540, y: 960 }, 2000)).toBe(false);
  });

  it("throws on a negative or non-finite margin", () => {
    expect(() => isPointUnderCoverText(withBox, { x: 0, y: 0 }, -1)).toThrow(new RangeError("isPointUnderCoverText: the margin must be a finite number of pixels, 0 or more, not -1"));
    expect(() => isPointUnderCoverText(withBox, { x: 0, y: 0 }, Number.NaN)).toThrow(RangeError);
  });

  it("warns when a caption lands on the focus point and not when the focus is clear of it", async () => {
    const low = await renderCover({ photo: PORTRAIT, focus: { x: 0.5, y: 0.5 }, layout: "title-center", caption: "Stop working at 49" });
    const high = await renderCover({ photo: PORTRAIT, focus: { x: 0.5, y: 0.5 }, layout: "title-top", caption: "Stop working at 49" });
    expect([isPointUnderCoverText(low, low.focusPoint, 40), isPointUnderCoverText(high, high.focusPoint, 40)]).toEqual([true, false]);
  });
});

describe("renderPhotoCover: input errors", () => {
  it("names a photo it cannot read", async () => {
    const result = await cover({ photo: "/no/such/photo.jpg" });
    expect(result).toEqual({ ok: false, error: "Photo cover: reading the photo /no/such/photo.jpg: ENOENT." });
  });

  it("refuses bytes that are neither a JPEG nor a PNG", async () => {
    const result = await cover({ photo: Buffer.from("GIF89a") });
    expect(result).toEqual({ ok: false, error: "Photo cover: the photo cannot be used: it is neither a JPEG nor a PNG." });
  });

  it("refuses a focus point outside 0..1 and a size out of range", async () => {
    const result = await cover({ focus: { x: 1.5, y: 0 }, size: [10, 1920] });
    expect(result.ok ? "" : result.error.split("\n").slice(1)).toEqual([
      "  size.0: Too small: expected number to be >=64",
      "  focus.x: Too big: expected number to be <=1",
    ]);
  });
});

describe("photo headers and the crop", () => {
  it("reads a JPEG's size and orientation, and a PNG's", () => {
    expect(readPhotoInfo(turned(6))).toEqual({ ok: true, value: { format: "jpeg", width: 2000, height: 900, orientation: 6 } });
    expect(readPhotoInfo(LANDSCAPE)).toEqual({ ok: true, value: { format: "jpeg", width: 1600, height: 900, orientation: 1 } });
    expect(readPhotoInfo(makePng(30, 20, ""))).toEqual({ ok: true, value: { format: "png", width: 30, height: 20, orientation: 1 } });
  });

  it("refuses a JPEG cut before its frame header", () => {
    expect(readPhotoInfo(LANDSCAPE.subarray(0, 12))).toEqual({ ok: false, error: "the JPEG ends inside a segment" });
  });

  it("reads a little-endian orientation and ignores an out-of-range one", () => {
    const little = Buffer.from([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0]);
    expect(readTiffOrientation(little)).toBe(8);
    expect(readTiffOrientation(makeTiff(9))).toBe(1);
    expect(readTiffOrientation(Buffer.alloc(4))).toBe(1);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8] as PhotoOrientation[])("orientation %i maps the stored corners onto the upright frame", (orientation) => {
    const [a, b, c, d, e, f] = getOrientationMatrix(orientation, 4, 2);
    const upright = getOrientedSize({ width: 4, height: 2, orientation });
    const corners = [[0, 0], [4, 0], [0, 2], [4, 2]].map(([x = 0, y = 0]) => [a * x + c * y + e, b * x + d * y + f]);
    expect(corners.map(([x]) => x).sort()).toEqual([0, 0, upright.width, upright.width]);
    expect(corners.map(([, y]) => y).sort()).toEqual([0, 0, upright.height, upright.height]);
  });

  it("centres the focus point and never brings an edge of the photo into the frame", () => {
    expect(getCoverCrop({ width: 1600, height: 900 }, [1080, 1920], { x: 0.5, y: 0.5 })).toEqual({ scale: 1920 / 900, x: 540 - 800 * (1920 / 900), y: 0 });
    expect(getCoverCrop({ width: 1600, height: 900 }, [1080, 1920], { x: 0, y: 0 })).toEqual({ scale: 1920 / 900, x: 0, y: 0 });
    expect(getCoverCrop({ width: 1600, height: 900 }, [1080, 1920], { x: 1, y: 1 })).toEqual({ scale: 1920 / 900, x: 1080 - 1600 * (1920 / 900), y: 0 });
  });
});
