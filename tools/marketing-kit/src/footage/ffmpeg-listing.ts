/**
 * Reading ffmpeg's own listings, kept apart from the tool checks (`tools.ts`) so a light module such as the clip tempo
 * can ask what this ffmpeg offers without loading the renderer.
 */

/** The names in `ffmpeg -decoders` or `-filters` output: the second column of each listing line. */
export function readFfmpegListing(output: string): Set<string> {
  const names = new Set<string>();
  for (const line of output.split("\n")) {
    const match = /^\s*[A-Z.|]{2,}\s+(\S+)\s/.exec(line);
    if (match?.[1] !== undefined && match[1] !== "=") names.add(match[1]);
  }
  return names;
}
