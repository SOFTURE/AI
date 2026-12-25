/** A second as the player shows it, in tenths: `0:03.4`, `1:05.0`; a value that is not a finite second shows `0:00.0`. */
export function formatVideoTime(seconds: number): string {
  const tenths = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds * 10 + 1e-6) : 0;
  const minutes = Math.floor(tenths / 600);
  const rest = tenths - minutes * 600;
  const wholeSeconds = Math.floor(rest / 10);
  return `${String(minutes)}:${String(wholeSeconds).padStart(2, "0")}.${String(rest % 10)}`;
}

/** The second under a pointer at `clientX` on a track that starts at `left` and is `width` wide, within 0 and the length. */
export function getTimelineSeconds(options: { readonly clientX: number; readonly left: number; readonly width: number; readonly duration: number }): number {
  const { clientX, left, width, duration } = options;
  if (width <= 0 || !Number.isFinite(duration) || duration <= 0) return 0;
  const fraction = Math.min(1, Math.max(0, (clientX - left) / width));
  return fraction * duration;
}

/** A second kept within the video's length: never below 0, never past the end; an unknown length keeps it at 0 or more. */
export function clampVideoSeconds(seconds: number, duration: number): number {
  const upper = Number.isFinite(duration) && duration > 0 ? duration : Number.POSITIVE_INFINITY;
  return Math.min(upper, Math.max(0, seconds));
}

/** Where a second sits on the timeline, as a percent of its width (0 when the length is not known yet). */
export function getTimelinePercent(seconds: number, duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  return Math.min(100, Math.max(0, (seconds / duration) * 100));
}
