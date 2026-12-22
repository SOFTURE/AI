// A downloaded clip is read only as a plain video container. ffmpeg and ffprobe choose a demuxer by the file's
// content, and some demuxers (manifests, playlists, concat lists) read other files or URLs the content names. So the
// copy is opened once with only the `file` protocol and only the `mov` and `matroska` demuxers, and its picture and
// sound are copied into a file ffmpeg's own muxer writes: every later step, whatever its arguments, reads that file.
import { renameSync, rmSync } from "node:fs";
import { z } from "zod";
import { err, ok, type FootageResult } from "./failure.js";
import { runProcess } from "./process.js";

/** The demuxers a downloaded clip may be read with: `mov` covers MP4 and MOV, `matroska` covers WebM. */
export const DOWNLOAD_DEMUXERS = ["mov", "matroska"] as const;

const INPUT_WHITELIST_ARGS = ["-protocol_whitelist", "file", "-format_whitelist", DOWNLOAD_DEMUXERS.join(",")];
const NOT_A_VIDEO = "the download is not an MP4, MOV, Matroska or WebM video";

/**
 * Checks the downloaded bytes at `raw` and writes the clip to `file`: ffprobe opens `raw` with only the `file`
 * protocol and the {@link DOWNLOAD_DEMUXERS}; anything else is an `input` failure. ffmpeg then copies the first video
 * stream and every audio stream, unchanged, into `file` in the same container family (`mov` keeps rotation and the
 * recording tags, `matroska` for WebM and Matroska). `raw` is removed either way. The caller's abort rejects.
 */
export async function checkDownloadedClip(raw: string, file: string, options: { signal?: AbortSignal } = {}): Promise<FootageResult<string>> {
  const writing = `${file}.checking`;
  try {
    const probed = await runProcess({ command: "ffprobe", args: ["-v", "error", ...INPUT_WHITELIST_ARGS, "-show_entries", "format=format_name:format_tags=creation_time", "-of", "json", raw], ...options });
    if (probed.kind === "not-started") return err(`ffprobe did not start: ${probed.error}`);
    const container = probed.code === 0 ? readContainer(probed.stdout) : null;
    if (container === null) return err(NOT_A_VIDEO, { kind: "input" });
    const output = container.format === "mov" ? ["-movflags", "use_metadata_tags", "-f", "mov"] : ["-f", "matroska"];
    // ffmpeg does not carry `creation_time` over by itself; the recording's time is read from it later.
    const creationTime = container.creationTime === null ? [] : ["-metadata", `creation_time=${container.creationTime}`];
    const args = ["-v", "error", "-nostdin", "-y", ...INPUT_WHITELIST_ARGS, "-i", raw, "-map", "0:V:0", "-map", "0:a?", "-c", "copy", ...creationTime, ...output, writing];
    const copied = await runProcess({ command: "ffmpeg", args, ...options });
    if (copied.kind === "not-started") return err(`ffmpeg did not start: ${copied.error}`);
    if (copied.code !== 0) return err(NOT_A_VIDEO, { kind: "input" });
    renameSync(writing, file);
    return ok(file);
  } finally {
    rmSync(writing, { force: true });
    rmSync(raw, { force: true });
  }
}

const probeSchema = z.object({ format: z.object({ format_name: z.string(), tags: z.object({ creation_time: z.string().optional() }).optional() }) });

/** The container family and creation time of ffprobe's JSON; null for any other answer. */
function readContainer(stdout: string): { format: (typeof DOWNLOAD_DEMUXERS)[number]; creationTime: string | null } | null {
  let json: unknown;
  try {
    json = JSON.parse(stdout);
  } catch {
    return null;
  }
  const parsed = probeSchema.safeParse(json);
  if (!parsed.success) return null;
  const format = parsed.data.format.format_name.split(",")[0];
  if (format !== "mov" && format !== "matroska") return null;
  return { format, creationTime: parsed.data.format.tags?.creation_time ?? null };
}
