import { cpSync, mkdirSync } from "node:fs";
import { extname, join } from "node:path";

import type { TimedWord } from "../voice/voiceover.js";
import type { FootageSfxCue } from "./compose.js";
import { getSegmentStarts, type Edl } from "./edl.js";
import { getSpeechSpans } from "./music.js";
import { FOOTAGE_FPS } from "./normalize.js";
import { STUTTER_FRAMES } from "./drawn-transitions.js";
import type { CutTransition } from "./film.js";
import { getListItemTimes, type ResolvedOverlay } from "./overlays.js";
import type { EdlSfx } from "./sound-effect-schema.js";
import { isTempoChanged, toPlayedSeconds } from "./tempo.js";

/**
 * Sound effects under the cut's transitions and the overlays' entrances: a short sound from the film's library on each
 * moment the film's defaults map to one (`FootageSoundEffects.moments`), or the one a segment or an overlay names
 * (`sfx`), or none where it says `none`. Every sound plays at the film's sound-effect volume, ducked under speech like
 * the music and never louder there than `MAX_SOUND_EFFECT_UNDER_SPEECH`, so an effect never masks the voice. The
 * render's mix and composition and the draft's mix play the same cues (`planSoundEffects`).
 */

/**
 * The moments a sound can sit on: each transition but the plain cut, each overlay kind's entrance (a note's split by
 * its look), every later point of a list (`list`, as its entrance), a note's drawn tick, and each tick of a checklist
 * (`list_tick`; its entrance is `list`).
 */
export const SOUND_EFFECT_MOMENTS = [
  "whoosh",
  "whip",
  "card",
  "paper",
  "stutter",
  "zoom_blur",
  "slide",
  "push",
  "glitch",
  "light_leak",
  "spin",
  "match_cut",
  "zoom",
  "fade",
  "punch_in",
  "keyword",
  "lower_third",
  "list",
  "arrow",
  "highlight",
  "hook_title",
  "search_bar",
  "place_card",
  "counter",
  "date_stamp",
  "note_card",
  "note_strip",
  "note_tick",
  "end_word",
  "sticker",
  "progress",
  "object_box",
  "shrink",
  "list_tick",
] as const;

export type SoundEffectMoment = (typeof SOUND_EFFECT_MOMENTS)[number];

/** A transition's moment: every transition but the plain cut. */
type TransitionMoment = Extract<SoundEffectMoment, CutTransition>;

const TRANSITION_MOMENTS: ReadonlySet<string> = new Set<TransitionMoment>(["whoosh", "whip", "card", "paper", "stutter", "zoom_blur", "slide", "push", "glitch", "light_leak", "spin", "match_cut", "zoom", "fade"]);

/**
 * Seconds from each moment to where its sound starts: a whoosh leads its cut a little so its rush lands on it (the
 * kit's built-in whoosh's 0.1 s), a whip's slide starts at its cut, a stutter's click falls on its tight frame.
 */
export const SOUND_EFFECT_LEADS: Readonly<Partial<Record<SoundEffectMoment, number>>> = {
  whoosh: -0.1,
  whip: -0.05,
  stutter: Math.round((STUTTER_FRAMES / FOOTAGE_FPS) * 1000) / 1000,
};

/**
 * The most a sound plays at while someone speaks, linear (-12 dB): with the library's sounds at most -1 dBFS, an
 * effect peaks at -13 dBFS at most, at least 6 dB under a voice the speech chain brought to -14 LUFS (its peaks at
 * -6 dBFS or louder), whatever the settings say.
 */
export const MAX_SOUND_EFFECT_UNDER_SPEECH = 0.25;

/** The loudest the film's sound-effect volume may be (linear). */
export const MAX_SOUND_EFFECT_VOLUME = 1;

/** Two words closer than this stay one stretch of speech, as the music's ducking joins them. */
const SPEECH_GAP_SECONDS = 0.6;

/** A sound of the library: its file and its length in seconds. */
export interface SoundEffectFile {
  path: string;
  seconds: number;
}

/** The film's sound effects: its library, the default sound of each moment, and the volumes. */
export interface FootageSoundEffects {
  /** The library by name; a name without a file here plays nothing and is reported (`SoundEffectPlan.missing`). */
  files: Readonly<Record<string, SoundEffectFile>>;
  /** The sound each moment plays when its segment or overlay names none; a moment left out is silent. */
  moments: Readonly<Partial<Record<SoundEffectMoment, string>>>;
  /** The sounds' volume between sentences, linear (0 to `MAX_SOUND_EFFECT_VOLUME`). */
  volume: number;
  /** The share of `volume` they keep under speech (0 to 1); the result is at most `MAX_SOUND_EFFECT_UNDER_SPEECH`. */
  underSpeech: number;
}

/** Where a cue comes from: a segment's transition, or an overlay (its entrance, a later list point, a note's tick). */
export type SoundEffectSource = { kind: "segment"; id: string } | { kind: "overlay"; index: number };

/** One sound the film plays: the mix's cue (`src` the library file) with its name, moment and source. */
export interface SoundEffectCue extends FootageSfxCue {
  name: string;
  moment: SoundEffectMoment;
  source: SoundEffectSource;
}

export interface SoundEffectPlan {
  cues: SoundEffectCue[];
  /** The names a moment asked for that the library has no file for, each once, sorted: played as silence. */
  missing: string[];
}

export interface PlanSoundEffectsInput {
  edl: Edl;
  /** The cut's overlays resolved to film time (`resolveEdlOverlays`). */
  overlays: readonly ResolvedOverlay[];
  /** The film's words in film time (`remapWords`): where someone speaks. */
  words: readonly TimedWord[];
  soundEffects: FootageSoundEffects;
  /** The film's length: no sound starts at or after it, and each is cut at it. */
  seconds: number;
}

const r3 = (value: number): number => Math.round(value * 1000) / 1000 || 0;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** The moments an overlay's sounds sit on, each with its film second. */
function getOverlayMoments(overlay: ResolvedOverlay): { moment: SoundEffectMoment; at: number }[] {
  if (overlay.kind === "list" && overlay.ticks !== undefined) return [{ moment: "list", at: overlay.start }, ...overlay.ticks.map((at) => ({ moment: "list_tick" as const, at }))];
  if (overlay.kind === "list") return getListItemTimes(overlay).filter((at, index, times) => times.indexOf(at) === index).map((at) => ({ moment: "list", at }));
  if (overlay.kind === "note") {
    const entrance = { moment: overlay.noteStyle === "strip" ? ("note_strip" as const) : ("note_card" as const), at: overlay.start };
    return overlay.tickAt === null ? [entrance] : [entrance, { moment: "note_tick", at: overlay.tickAt }];
  }
  return [{ moment: overlay.kind, at: overlay.start }];
}

/**
 * The sounds the film plays for its cut: one per transition and overlay moment that has a sound (its own `sfx`, else
 * the moment's default), at the moment plus its lead and offset, cut at the film's end; ducked by `underSpeech` (and to
 * at most `MAX_SOUND_EFFECT_UNDER_SPEECH`) where it starts inside speech; a sound with a `tempo` lasts its length divided
 * by it and carries the tempo and pitch for the mix. A name the library has no file for plays
 * nothing and is listed in `missing`. A note's tick keeps the film's default unless the note says `none`. In time order.
 */
export function planSoundEffects(input: PlanSoundEffectsInput): SoundEffectPlan {
  const { edl, soundEffects } = input;
  const volume = clamp(soundEffects.volume, 0, MAX_SOUND_EFFECT_VOLUME);
  const underSpeech = clamp(soundEffects.underSpeech, 0, 1);
  const spans = getSpeechSpans([...input.words], SPEECH_GAP_SECONDS);
  const isInSpeech = (t: number): boolean => spans.some((span) => t >= span.start - 0.05 && t <= span.end);
  const cues: SoundEffectCue[] = [];
  const missing = new Set<string>();
  const play = (moment: SoundEffectMoment, at: number, own: EdlSfx | undefined, source: SoundEffectSource): void => {
    if (own === "none") return;
    const name = own?.name ?? soundEffects.moments[moment];
    if (name === undefined) return;
    const file = soundEffects.files[name];
    if (file === undefined) {
      missing.add(name);
      return;
    }
    const t = r3(Math.max(0, at + (SOUND_EFFECT_LEADS[moment] ?? 0) + (own?.offset_seconds ?? 0)));
    // A sound with a tempo lasts its file's length divided by it on the film's timeline (the mix stretches it).
    const tempo = own?.tempo ?? 1;
    const dur = r3(Math.min(toPlayedSeconds(file.seconds, tempo), input.seconds - t));
    if (dur <= 0) return;
    const loud = volume * (own?.volume ?? 1);
    const gain = isInSpeech(t) ? Math.min(MAX_SOUND_EFFECT_UNDER_SPEECH, loud * underSpeech) : loud;
    if (gain <= 0) return;
    const stretched = isTempoChanged(tempo) ? { tempo, ...(own?.pitch === undefined ? {} : { pitch: own.pitch }) } : {};
    cues.push({ src: file.path, t, volume: r3(gain), dur, ...stretched, name, moment, source });
  };
  const starts = getSegmentStarts(edl);
  edl.segments.forEach((segment, index) => {
    // The first segment has no cut before it, so nothing to sound.
    if (index === 0 || !TRANSITION_MOMENTS.has(segment.transition)) return;
    play(segment.transition as TransitionMoment, starts[index] as number, segment.sfx, { kind: "segment", id: segment.id });
  });
  for (const overlay of input.overlays) {
    const own = edl.overlays?.[overlay.index]?.sfx;
    for (const { moment, at } of getOverlayMoments(overlay)) {
      // A note's tick is its own moment: a named entrance sound does not replace it, only `none` silences it.
      play(moment, at, moment === "note_tick" && own !== "none" ? undefined : own, { kind: "overlay", index: overlay.index });
    }
  }
  return { cues: cues.sort((a, b) => a.t - b.t), missing: [...missing].sort() };
}

/** A line for the build's log: how many sounds the film plays and which names it lacks files for. */
export function describeSoundEffects(plan: SoundEffectPlan): string {
  const lacking = plan.missing.length === 0 ? "" : `; no file for ${plan.missing.join(", ")}, played as silence`;
  return `sound effects: ${String(plan.cues.length)} cue${plan.cues.length === 1 ? "" : "s"}${lacking}.`;
}

/**
 * The cut's sound effects for a render or a draft: none without `soundEffects`; else the plan, logged with the names it
 * lacks files for.
 */
export function planCutSoundEffects(input: Omit<PlanSoundEffectsInput, "soundEffects">, soundEffects: FootageSoundEffects | undefined, log: (line: string) => void): SoundEffectCue[] {
  if (soundEffects === undefined) return [];
  const plan = planSoundEffects({ ...input, soundEffects });
  log(describeSoundEffects(plan));
  return plan.cues;
}

/**
 * Copies each library file the cues play into `<assetsDir>/sfx/` once, as `fx-<name><ext>` (a name of the built-in
 * events never takes that prefix), and answers the cues with `src` relative to the build folder (`assets/sfx/...`).
 */
export function copySoundEffects(cues: readonly SoundEffectCue[], assetsDir: string): SoundEffectCue[] {
  if (cues.length === 0) return [];
  mkdirSync(join(assetsDir, "sfx"), { recursive: true });
  const copied = new Map<string, string>();
  return cues.map((cue) => {
    let src = copied.get(cue.name);
    if (src === undefined) {
      const file = `fx-${cue.name}${extname(cue.src).toLowerCase()}`;
      cpSync(cue.src, join(assetsDir, "sfx", file));
      src = `assets/sfx/${file}`;
      copied.set(cue.name, src);
    }
    return { ...cue, src };
  });
}
