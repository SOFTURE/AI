import type { FootageSfxCue } from "./compose.js";
import { FOOTAGE_SAMPLE_RATE } from "./normalize.js";
import { AUDIO_CONTAINERS, getInputGuardArgs } from "./probe.js";
import { getSoundTempoFilter, type TempoStretch } from "./tempo.js";

/**
 * The film's sound mixed by ffmpeg as the composition plays it (every element from its start, at its volume, for its
 * duration, summed without normalization), so the mix stage can bring it to the target and gate it before
 * hyperframes captures a frame (issue #1124). The finished film carries this mix, not the render's own sound.
 */

export interface FilmMixInput {
  /** The speech track and how long it plays (the cut's length). */
  speech: { file: string; seconds: number };
  /** The ducked music track and how long it plays (the film's length); null for none. */
  music: { file: string; seconds: number } | null;
  /** The sound effects, their `src` a file ffmpeg can read. */
  sfx: readonly FootageSfxCue[];
  /** The film's length: the mix is padded with silence or cut to it. */
  seconds: number;
  /** A WAV file (32-bit float, 48 kHz stereo). */
  output: string;
  /** How a cue with a `tempo` and the pitch kept is stretched (`findTempoStretch`); absent: `atempo`. */
  stretch?: TempoStretch;
}

const r3 = (value: number): number => Math.round(value * 1000) / 1000 || 0;

/** A cue's chain: stretched first when it has a tempo, so its `dur` (played seconds) trims the stretched sound. */
function getCueFilter(cue: FootageSfxCue, format: string, stretch: TempoStretch): string {
  const tempo = cue.tempo === undefined ? null : getSoundTempoFilter({ tempo: cue.tempo, ...(cue.pitch === undefined ? {} : { pitch: cue.pitch }) }, stretch);
  const placed = `volume=${cue.volume},adelay=delays=${Math.round(cue.t * 1000)}:all=1`;
  if (tempo === null) return `atrim=duration=${r3(cue.dur)},${format},${placed}`;
  return `${format},${tempo},atrim=duration=${r3(cue.dur)},${format},${placed}`;
}

/**
 * The ffmpeg arguments that write the film's mix. The length is bounded three times (the padding's `whole_dur`, the
 * trim and the output's `-t`): a mix that once ran unbounded on CI wrote a 90 GB WAV and filled the disk, so no single
 * filter's end of stream is trusted with it. A film length that is not a positive number is a bug and throws.
 */
export function buildFilmMixArgs(input: FilmMixInput): string[] {
  if (!Number.isFinite(input.seconds) || input.seconds <= 0) throw new Error(`buildFilmMixArgs: the film's length must be a positive number of seconds, got ${String(input.seconds)}.`);
  const length = String(r3(input.seconds));
  const format = `aresample=${FOOTAGE_SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo`;
  // The music and the sound effects can be an app's uploads: they are read only as listed audio containers. The speech
  // is the kit's own file.
  const guard = getInputGuardArgs(AUDIO_CONTAINERS);
  const sources: { file: string; filter: string; guard: string[] }[] = [
    { file: input.speech.file, filter: `atrim=duration=${r3(input.speech.seconds)},${format}`, guard: [] },
    ...(input.music === null ? [] : [{ file: input.music.file, filter: `atrim=duration=${r3(input.music.seconds)},${format}`, guard }]),
    ...input.sfx.map((cue) => ({ file: cue.src, filter: getCueFilter(cue, format, input.stretch ?? "atempo"), guard })),
  ];
  const chains = sources.map((source, index) => `[${index}:a]${source.filter}[a${index}]`);
  const labels = sources.map((_, index) => `[a${index}]`).join("");
  const mixed = sources.length === 1 ? `[a0]anull` : `${labels}amix=inputs=${sources.length}:duration=longest:normalize=0`;
  const graph = [...chains, `${mixed},apad=whole_dur=${length},atrim=duration=${length}[mix]`].join(";");
  return [
    "-v",
    "error",
    "-y",
    ...sources.flatMap((source) => [...source.guard, "-i", source.file]),
    "-filter_complex",
    graph,
    "-map",
    "[mix]",
    "-t",
    length,
    "-c:a",
    "pcm_f32le",
    "-ar",
    String(FOOTAGE_SAMPLE_RATE),
    "-ac",
    "2",
    input.output,
  ];
}
