import { findSteadiestStart, type MotionProfile } from "./motion-measure.js";
import { MIN_CLIP_SECONDS } from "./probe.js";

/**
 * The pictures of a film whose sound is a separate voice (a voiceover over muted clips): each stretch of the voice
 * (usually a sentence) shows its clips in order, the shots changing only where the voice breaks (a sentence's end, a
 * comma, a pause; a word's edge only when nothing better fits), at a natural pace (`VOICE_PICTURE_PACE`), each shot at
 * the steadiest part of its clip (`findSteadiestStart` over the clip's `MotionProfile`). Pure: the caller lays the
 * shots over its voice and writes its own cut.
 */

/** A voice word, in seconds of the film. */
export interface VoiceWord {
  text: string;
  start: number;
  end: number;
}

/** How strong a break in the voice is: the end of a sentence, a phrase's (a comma, a pause), or only a word's edge. */
export type VoiceBreakStrength = "sentence" | "phrase" | "word";

/** A place the picture may change: between two words, in film seconds. */
export interface VoiceBreak {
  at: number;
  strength: VoiceBreakStrength;
}

/** A pause between two words this long or longer is a phrase break, punctuation or not. */
export const PHRASE_GAP_SECONDS = 0.25;

/** The pace of the shots: the shortest the planner cuts to, the length it aims at, and the length past which a shot drags. */
export interface VoicePicturePace {
  minShotSeconds: number;
  shotSeconds: number;
  maxShotSeconds: number;
}

/** An ordinary edited phone video's pace: shots of about 1.5 to 4 s. */
export const VOICE_PICTURE_PACE: VoicePicturePace = { minShotSeconds: 1.5, shotSeconds: 2.5, maxShotSeconds: 4 };

const SENTENCE_END = /[.!?…]["'”’)\]]*$/;
const PHRASE_END = /[,;:–—-]["'”’)\]]*$/;

function r3(value: number): number {
  return Math.round(value * 1000) / 1000 || 0;
}

/** The breaks between consecutive words: at the middle of their gap, as strong as the first word's end says. */
export function findVoiceBreaks(words: readonly VoiceWord[], options: { minGapSeconds?: number } = {}): VoiceBreak[] {
  const minGap = options.minGapSeconds ?? PHRASE_GAP_SECONDS;
  const breaks: VoiceBreak[] = [];
  for (let index = 1; index < words.length; index++) {
    const before = words[index - 1] as VoiceWord;
    const after = words[index] as VoiceWord;
    const text = before.text.trim();
    const strength: VoiceBreakStrength = SENTENCE_END.test(text) ? "sentence" : PHRASE_END.test(text) || after.start - before.end >= minGap - 1e-9 ? "phrase" : "word";
    breaks.push({ at: r3((before.end + Math.max(before.end, after.start)) / 2), strength });
  }
  return breaks;
}

/** A stretch of the film and the clips that show under it, in order. */
export interface VoicePictureStretch {
  from: number;
  to: number;
  clips: readonly string[];
}

/** A clip the planner may show: its length and, when measured, its motion. */
export interface VoicePictureClip {
  id: string;
  seconds: number;
  motion?: MotionProfile;
}

/** A shot: `clip` from its second `start`, over film seconds `from` to `to`, and the break it starts on. */
export interface VoicePictureShot {
  clip: string;
  start: number;
  from: number;
  to: number;
  /** `stretch`: it starts its stretch; `none`: a fallback cut where the footage ran out with no break near. */
  startsOn: VoiceBreakStrength | "stretch" | "none";
}

export interface VoicePicturePlanInput {
  stretches: readonly VoicePictureStretch[];
  /** The voice's breaks in film seconds (`findVoiceBreaks`, plus the caller's own, such as the cuts of the voice). */
  breaks: readonly VoiceBreak[];
  clips: readonly VoicePictureClip[];
  pace?: VoicePicturePace;
  /** Kept off each clip's end, so a decoded clip a frame shorter than its probed length still holds its shot. */
  marginSeconds?: number;
}

interface Cut {
  at: number;
  strength: VoiceBreakStrength | "stretch" | "none";
}

/** Footage a clip offers: its length less the margin; 0 when that is under the shortest shot the kit keeps. */
function getCapacity(clip: VoicePictureClip | undefined, margin: number): number {
  if (clip === undefined) return 0;
  const capacity = clip.seconds - margin;
  return capacity >= MIN_CLIP_SECONDS ? capacity : 0;
}

/**
 * The change points of `count` shots over `[from, to]` on `points` (strictly inside): each shot within `[min, its
 * capacity]`, the lengths nearest the even share, a shot past the pace's longest costs more. Null when none fits.
 */
function chooseCuts(stretch: { from: number; to: number }, points: readonly Cut[], capacities: readonly number[], pace: VoicePicturePace): Cut[] | null {
  const count = capacities.length;
  const length = stretch.to - stretch.from;
  const all: Cut[] = [{ at: stretch.from, strength: "stretch" }, ...points, { at: stretch.to, strength: "stretch" }];
  const shortest = Math.min(pace.minShotSeconds, length);
  const share = length / count;
  const cost = (seconds: number): number => (seconds - share) ** 2 + (seconds > pace.maxShotSeconds ? 4 * (seconds - pace.maxShotSeconds) ** 2 : 0);
  // best[k][j]: the least cost of shots 0..k with shot k ending on point j; from[k][j] the point shot k starts on.
  const best: number[][] = capacities.map(() => all.map(() => Number.POSITIVE_INFINITY));
  const back: number[][] = capacities.map(() => all.map(() => -1));
  for (let shot = 0; shot < count; shot++) {
    const capacity = capacities[shot] as number;
    for (let end = 1; end < all.length; end++) {
      for (let start = 0; start < end; start++) {
        const before = shot === 0 ? (start === 0 ? 0 : Number.POSITIVE_INFINITY) : (best[shot - 1]?.[start] as number);
        if (!Number.isFinite(before)) continue;
        const seconds = (all[end] as Cut).at - (all[start] as Cut).at;
        if (seconds < shortest - 1e-9 || seconds > capacity + 1e-9) continue;
        const total = before + cost(seconds);
        if (total < (best[shot]?.[end] as number) - 1e-12) {
          (best[shot] as number[])[end] = total;
          (back[shot] as number[])[end] = start;
        }
      }
    }
  }
  const last = all.length - 1;
  if (!Number.isFinite(best[count - 1]?.[last])) return null;
  const cuts: Cut[] = [];
  let at = last;
  for (let shot = count - 1; shot > 0; shot--) {
    at = back[shot]?.[at] as number;
    cuts.unshift(all[at] as Cut);
  }
  return cuts;
}

/** The latest break the footage reaches from `at` (at least the shortest shot on), else where the footage ends. */
function findFillCut(points: readonly Cut[], at: number, capacity: number, shortest: number): Cut {
  const reachable = points.filter((point) => point.at >= at + shortest - 1e-9 && point.at <= at + capacity + 1e-9);
  return reachable.at(-1) ?? { at: at + capacity, strength: "none" };
}

/** A stretch its clips cannot fill once: they play in turn, each as long as its footage reaches, cut on a break where one is near. */
function fillStretch(stretch: { from: number; to: number }, points: readonly Cut[], clips: readonly { id: string; capacity: number }[], pace: VoicePicturePace): { clip: string; from: number; to: number; startsOn: Cut["strength"] }[] {
  const shots: { clip: string; from: number; to: number; startsOn: Cut["strength"] }[] = [];
  let at = stretch.from;
  let startsOn: Cut["strength"] = "stretch";
  for (let index = 0; stretch.to - at > 1e-6; index = (index + 1) % clips.length) {
    const clip = clips[index] as { id: string; capacity: number };
    let cut: Cut = at + clip.capacity >= stretch.to - 1e-9 ? { at: stretch.to, strength: "stretch" } : findFillCut(points, at, clip.capacity, Math.min(pace.minShotSeconds, clip.capacity));
    // What would be left after this shot must hold a shot of its own.
    if (cut.strength !== "stretch" && stretch.to - cut.at < MIN_CLIP_SECONDS) cut = { at: stretch.to - MIN_CLIP_SECONDS, strength: "none" };
    shots.push({ clip: clip.id, from: r3(at), to: r3(cut.at), startsOn });
    at = cut.at;
    startsOn = cut.strength;
  }
  return shots;
}

/** One stretch's shots without their clip starts: every clip once on the voice's breaks, else fewer, else filled. */
function planStretch(stretch: VoicePictureStretch, breaks: readonly VoiceBreak[], capacityOf: (clip: string) => number, pace: VoicePicturePace): { clip: string; from: number; to: number; startsOn: Cut["strength"] }[] {
  const usable = stretch.clips.filter((clip) => capacityOf(clip) > 0);
  if (usable.length === 0) throw new Error(`planVoicePictures: no clip of the stretch ${String(stretch.from)}-${String(stretch.to)} s holds a shot (${stretch.clips.join(", ")}).`);
  const inside = breaks.filter((point) => point.at > stretch.from + 1e-6 && point.at < stretch.to - 1e-6).sort((a, b) => a.at - b.at);
  const strong = inside.filter((point) => point.strength !== "word");
  const length = stretch.to - stretch.from;
  const most = Math.min(usable.length, Math.max(1, Math.floor(length / pace.minShotSeconds + 1e-9)));
  for (let count = most; count >= 1; count--) {
    const shown = usable.slice(0, count);
    const capacities = shown.map(capacityOf);
    const cuts = chooseCuts(stretch, strong, capacities, pace) ?? chooseCuts(stretch, inside, capacities, pace);
    if (cuts === null) continue;
    const edges: Cut[] = [{ at: stretch.from, strength: "stretch" }, ...cuts, { at: stretch.to, strength: "stretch" }];
    return shown.map((clip, index) => ({ clip, from: r3((edges[index] as Cut).at), to: r3((edges[index + 1] as Cut).at), startsOn: (edges[index] as Cut).strength }));
  }
  return fillStretch(stretch, inside, usable.map((clip) => ({ id: clip, capacity: capacityOf(clip) })), pace);
}

/**
 * The shots of every stretch, in film order. Each stretch shows every clip it names that holds a shot (as many as its
 * length allows at the pace's shortest), changing only on `sentence` or `phrase` breaks when that fits the clips'
 * footage, else on any word's edge, else with one clip fewer; clips that together hold less than the stretch play again
 * in turn. Each shot starts at its clip's steadiest window, clear of the clip's earlier shots where it can.
 * Throws when a stretch has no clip that holds a shot: the caller checks its clips first.
 */
export function planVoicePictures(input: VoicePicturePlanInput): VoicePictureShot[] {
  const pace = input.pace ?? VOICE_PICTURE_PACE;
  const margin = input.marginSeconds ?? 0;
  const clips = new Map(input.clips.map((clip) => [clip.id, clip]));
  const capacityOf = (clip: string): number => getCapacity(clips.get(clip), margin);
  const used = new Map<string, { start: number; end: number }[]>();
  const shots: VoicePictureShot[] = [];
  for (const stretch of input.stretches) {
    for (const shot of planStretch(stretch, input.breaks, capacityOf, pace)) {
      const length = shot.to - shot.from;
      const seconds = capacityOf(shot.clip);
      const start = findSteadiestStart(clips.get(shot.clip)?.motion, { seconds, length, avoid: used.get(shot.clip) ?? [] });
      used.set(shot.clip, [...(used.get(shot.clip) ?? []), { start, end: start + length }]);
      shots.push({ clip: shot.clip, start, from: shot.from, to: shot.to, startsOn: shot.startsOn });
    }
  }
  return shots;
}
