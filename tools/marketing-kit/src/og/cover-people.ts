import { z } from "zod";

import { drawSvg } from "./draw-svg.js";
import type { PhotoPeople } from "./people.js";
import { err, ok, type OgResult } from "./result.js";

/**
 * The people of a photo cover: the detector's boxes (`findPhotoPeople`) carried onto the cropped cover, which of them
 * the drawn text covers, and, for the layouts whose text can move, which text position covers no one. A cover's text
 * box and a person's box are compared as rectangles: any shared pixel counts, so a text block that only grazes a
 * raised hand still counts as covering that person (the safe side for a cover).
 */

/** A box on the cover, in pixels: `left` and `top` included, `right` and `bottom` excluded. */
export interface CoverPeopleBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** One person on the cover: the part of their box the crop shows, in the cover's pixels, and the detector's score. */
export interface CoverPerson {
  box: CoverPeopleBox;
  score: number;
}

/** A person whose box the crop shows less of than this share is left out: an elbow at the frame's edge is no one. */
export const MIN_VISIBLE_PERSON_SHARE = 0.25;

/** A person narrower or lower on the cover than this share of its width is left out: a speck in the distance. */
export const MIN_PERSON_SIDE_SHARE = 0.02;

/** The detector's finding as the input takes it back (`people`), so a second drawing of the same photo skips the detector. */
export const photoPeopleSchema = z.object({
  model: z.string().min(1),
  people: z.array(
    z.object({
      left: z.number().min(0).max(1),
      top: z.number().min(0).max(1),
      right: z.number().min(0).max(1),
      bottom: z.number().min(0).max(1),
      score: z.number().min(0).max(1),
    }),
  ),
});

/**
 * The detector's people (fractions of the upright photo) on the cover: the photo is drawn at `crop.scale` from
 * `crop.x`, `crop.y`, so each box is scaled and shifted the same way, cut to the frame, and kept only when enough of it
 * is in view. The best score first, as found.
 */
export function placePeopleOnCover(input: {
  found: PhotoPeople;
  photo: { width: number; height: number };
  crop: { x: number; y: number; scale: number };
  size: readonly [number, number];
}): CoverPerson[] {
  const [width, height] = input.size;
  const { crop, photo } = input;
  const minSide = width * MIN_PERSON_SIDE_SHARE;
  const people: CoverPerson[] = [];
  for (const person of input.found.people) {
    const full = {
      left: crop.x + person.left * photo.width * crop.scale,
      top: crop.y + person.top * photo.height * crop.scale,
      right: crop.x + person.right * photo.width * crop.scale,
      bottom: crop.y + person.bottom * photo.height * crop.scale,
    };
    const box = {
      left: Math.max(0, Math.floor(full.left)),
      top: Math.max(0, Math.floor(full.top)),
      right: Math.min(width, Math.ceil(full.right)),
      bottom: Math.min(height, Math.ceil(full.bottom)),
    };
    const visible = Math.max(0, box.right - box.left) * Math.max(0, box.bottom - box.top);
    const whole = (full.right - full.left) * (full.bottom - full.top);
    if (whole <= 0 || visible / whole < MIN_VISIBLE_PERSON_SHARE) continue;
    if (box.right - box.left < minSide || box.bottom - box.top < minSide) continue;
    people.push({ box, score: person.score });
  }
  return people;
}

/** The pixels two boxes share; 0 when they do not meet. */
export function getSharedArea(a: CoverPeopleBox, b: CoverPeopleBox): number {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return width > 0 && height > 0 ? width * height : 0;
}

/** The indexes of the people whose box the text box meets, in their order. */
export function findCoveredPeople(textBox: CoverPeopleBox, people: readonly CoverPerson[]): number[] {
  return people.flatMap((person, index) => (getSharedArea(textBox, person.box) > 0 ? [index] : []));
}

/** One text position tried on the cover: where its text would be drawn, whom it covers, and how busy the photo is there. */
export interface CoverPositionCheck<P extends string = string> {
  position: P;
  textBox: CoverPeopleBox;
  /** The indexes of the people the text would cover. */
  covers: number[];
  /** The pixels of people the text would cover, summed over them. */
  coveredArea: number;
  /** How busy the photo is under the text: its mean brightness step between neighbouring pixels, 0 (flat) to 1. */
  detail: number;
}

/** The position that covers no one over the least busy photo (empty sky or a plain wall first); null when every position covers someone. */
export function pickClearPosition<P extends string>(checks: readonly CoverPositionCheck<P>[]): P | null {
  const clear = checks.filter((check) => check.covers.length === 0);
  return clear.reduce<CoverPositionCheck<P> | null>((best, check) => (best === null || check.detail < best.detail ? check : best), null)?.position ?? null;
}

/** The position `auto` draws at: the clear one, else the one covering the fewest pixels of people (then the least busy). */
export function pickAutoPosition<P extends string>(checks: readonly CoverPositionCheck<P>[]): P | null {
  const clear = pickClearPosition(checks);
  if (clear !== null) return clear;
  const best = checks.reduce<CoverPositionCheck<P> | null>(
    (chosen, check) =>
      chosen === null || check.coveredArea < chosen.coveredArea || (check.coveredArea === chosen.coveredArea && check.detail < chosen.detail) ? check : chosen,
    null,
  );
  return best?.position ?? null;
}

/**
 * The scale the photo is drawn at to read its detail and its brightness: the busy and the flat parts, and the light
 * and the dark ones, tell apart at a quarter size.
 */
export const PHOTO_SAMPLE_SCALE = 0.25;

/** The cropped photo drawn alone at a quarter of the cover's size: its RGBA pixels and their grey values. */
export interface PhotoSample {
  /** The drawn pixels, RGBA, `width` × `height`: the brightness under the text is read from them. */
  rgba: Buffer;
  grey: Uint8Array;
  width: number;
  height: number;
  /** The sample's pixels per cover pixel. */
  scale: number;
}

/**
 * Draws the cover's photo layer (on black where the photo does not reach) at `PHOTO_SAMPLE_SCALE`, once per cover:
 * the text positions read its detail and `tone: "auto"` its brightness.
 */
export async function samplePhoto(input: { size: readonly [number, number]; layer: string }): Promise<OgResult<PhotoSample>> {
  const [width, height] = input.size;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" viewBox="0 0 ${String(width)} ${String(height)}"><rect width="${String(width)}" height="${String(height)}" fill="#000"/>${input.layer}</svg>`;
  try {
    const image = await drawSvg(svg, { mode: "width", value: Math.max(1, Math.round(width * PHOTO_SAMPLE_SCALE)) });
    const { pixels } = image;
    const grey = new Uint8Array(image.width * image.height);
    for (let at = 0; at < grey.length; at++)
      grey[at] = Math.round(0.299 * (pixels[at * 4] ?? 0) + 0.587 * (pixels[at * 4 + 1] ?? 0) + 0.114 * (pixels[at * 4 + 2] ?? 0));
    return ok({ rgba: pixels, grey, width: image.width, height: image.height, scale: image.width / width });
  } catch (error) {
    return err(`reading the photo's detail failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** The photo's mean brightness step between neighbouring pixels (right and down) under `box`, 0 (flat) to 1. */
export function measureDetail(sample: PhotoSample, box: CoverPeopleBox): number {
  const left = Math.max(0, Math.floor(box.left * sample.scale));
  const top = Math.max(0, Math.floor(box.top * sample.scale));
  const right = Math.min(sample.width - 1, Math.ceil(box.right * sample.scale));
  const bottom = Math.min(sample.height - 1, Math.ceil(box.bottom * sample.scale));
  let sum = 0;
  let count = 0;
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const at = y * sample.width + x;
      const here = sample.grey[at] ?? 0;
      sum += Math.abs(here - (sample.grey[at + 1] ?? here)) + Math.abs(here - (sample.grey[at + sample.width] ?? here));
      count += 2;
    }
  }
  return count === 0 ? 0 : Math.round((sum / count / 255) * 10_000) / 10_000;
}
