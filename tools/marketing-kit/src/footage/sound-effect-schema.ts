import { z } from "zod";

import { MAX_CLIP_TEMPO, MIN_CLIP_TEMPO, SOUND_PITCHES, type SoundPitch } from "./film.js";

/**
 * A sound effect named on the cut (`sfx` on a segment for its transition, on an overlay for its entrance): a sound of
 * the film's library by name, at a share of its moment's volume, moved a little earlier or later; or `none`, which
 * keeps that moment silent whatever the film's defaults say. Its shape lives here so both the EDL's segments and its
 * overlays can read it; `sound-effects.ts` turns the cut into the sounds the film plays.
 */

/** A sound's name in the library: lower-case letters, digits and dashes (`whoosh`, `bass-hit`). */
export const SOUND_EFFECT_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** How far `offset_seconds` may move a sound from its moment, either way. */
export const MAX_SOUND_EFFECT_OFFSET_SECONDS = 1;

/** A named sound with its own volume and offset. */
export interface EdlSoundEffect {
  /** The sound's name in the film's library. */
  name: string;
  /** A share of the moment's volume (0-1); absent: 1, the film's sound-effect volume. */
  volume?: number;
  /** Seconds the sound moves from its moment (negative: earlier); absent: 0. */
  offset_seconds?: number;
  /** How much faster (above 1) or slower the sound plays (`MIN_CLIP_TEMPO` to `MAX_CLIP_TEMPO`); absent: 1. */
  tempo?: number;
  /** How the tempo treats the sound's pitch; absent: `keep`. */
  pitch?: SoundPitch;
}

/** A moment's sound: a named one, or `none` for silence. */
export type EdlSfx = EdlSoundEffect | "none";

export const sfxSchema = z
  .union([
    z.literal("none"),
    z.strictObject({
      name: z.string().regex(SOUND_EFFECT_NAME_PATTERN, "a sound's name: lower-case letters, digits and dashes").describe("The sound's name in the film's library (whoosh, swish, pop)."),
      volume: z.number().min(0).max(1).optional().describe("A share of the film's sound-effect volume (0-1); absent: 1."),
      offset_seconds: z
        .number()
        .min(-MAX_SOUND_EFFECT_OFFSET_SECONDS)
        .max(MAX_SOUND_EFFECT_OFFSET_SECONDS)
        .optional()
        .describe(`Seconds the sound moves from its moment (-${MAX_SOUND_EFFECT_OFFSET_SECONDS} to ${MAX_SOUND_EFFECT_OFFSET_SECONDS}; negative: earlier); absent: 0.`),
      tempo: z
        .number()
        .min(MIN_CLIP_TEMPO)
        .max(MAX_CLIP_TEMPO)
        .optional()
        .describe(`How much faster (above 1) or slower the sound plays (${String(MIN_CLIP_TEMPO)}-${String(MAX_CLIP_TEMPO)}); it lasts its length divided by the tempo. Absent: 1.`),
      pitch: z.enum(SOUND_PITCHES).optional().describe("keep: the pitch stays (stretched); follow: the pitch moves with the speed, like a tape. Absent: keep."),
    }),
  ])
  .describe("The moment's sound effect: {name, volume?, offset_seconds?, tempo?, pitch?} from the film's library, or none for silence. Absent: the film's default for the moment, if any.");
