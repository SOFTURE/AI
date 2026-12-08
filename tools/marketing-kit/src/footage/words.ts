/** Words compared as an editor hears them: without case, punctuation and repeated letters. */

import type { TimedWord } from "../voice/voiceover.js";

/** A word reduced for comparison: lower case, letters and digits only, repeated letters collapsed (`Yyyy,` → `y`). */
export function normalizeWord(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "")
    .replace(/(.)\1+/gu, "$1");
}

/** Whether the word is one of the fillers (compared as `normalizeWord` writes both). */
export function isFiller(text: string, fillers: readonly string[]): boolean {
  const word = normalizeWord(text);
  return word.length > 0 && fillers.some((filler) => normalizeWord(filler) === word);
}

/** The longest a caption counts one letter of a word as said, in seconds (a drawn-out word included). */
export const CAPTION_SECONDS_PER_LETTER = 0.15;

/** The longest any word is counted as said is never cut below this, in seconds, however short it is. */
export const CAPTION_WORD_MIN_CAP_SECONDS = 1;

/**
 * A word as a caption times it: its own end, or, when the transcript holds it longer than it can be said (more than
 * `CAPTION_SECONDS_PER_LETTER` a letter and `CAPTION_WORD_MIN_CAP_SECONDS`), its start plus that. Punctuation and
 * spaces are not letters. The word is never moved, only shortened.
 */
export function toSayableWord(word: TimedWord): TimedWord {
  const letters = word.text.replace(/[^\p{L}\p{N}]/gu, "").length;
  const longest = Math.max(CAPTION_WORD_MIN_CAP_SECONDS, letters * CAPTION_SECONDS_PER_LETTER);
  if (word.end - word.start <= longest) return word;
  return { ...word, end: Math.round((word.start + longest) * 1000) / 1000 };
}
