// Unpacks a report attachment: plain bytes, gzip (`.gz`) or a ZIP archive (`.zip`, the first `.xml` entry, stored or
// deflated). Reporters send all three. Every path caps the unpacked size, so a small archive cannot expand into
// gigabytes (zlib's `maxOutputLength`).
import { gunzipSync, inflateRawSync } from "node:zlib";

/** The largest unpacked report the module reads: 10 MB, far above any aggregate report seen in practice. */
export const DEFAULT_MAX_REPORT_BYTES = 10 * 1024 * 1024;

export type UnpackErrorCode = "too-large" | "unsupported-archive" | "corrupt-archive";

export type UnpackResult = { readonly ok: true; readonly bytes: Uint8Array } | { readonly ok: false; readonly error: UnpackErrorCode };

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const EOCD_MIN_LENGTH = 22;
const MAX_COMMENT_LENGTH = 0xffff;

/** The unpacked bytes of `input`, by its magic bytes. Never throws. */
export function unpackReport(input: Uint8Array, maxBytes: number = DEFAULT_MAX_REPORT_BYTES): UnpackResult {
  if (input[0] === 0x1f && input[1] === 0x8b) return inflate(() => gunzipSync(input, { maxOutputLength: maxBytes }));
  if (input.length >= 4 && readUint32(input, 0) === LOCAL_HEADER) return unzipFirstXml(input, maxBytes);
  return input.length > maxBytes ? { ok: false, error: "too-large" } : { ok: true, bytes: input };
}

function inflate(run: () => Buffer): UnpackResult {
  try {
    return { ok: true, bytes: run() };
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    return { ok: false, error: code === "ERR_BUFFER_TOO_LARGE" ? "too-large" : "corrupt-archive" };
  }
}

function readUint16(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8);
}

function readUint32(bytes: Uint8Array, offset: number): number {
  return (readUint16(bytes, offset) | (readUint16(bytes, offset + 2) << 16)) >>> 0;
}

/** The end-of-central-directory record's offset, searched backwards over the longest possible comment. */
function findEndOfCentralDirectory(bytes: Uint8Array): number {
  const lowest = Math.max(0, bytes.length - EOCD_MIN_LENGTH - MAX_COMMENT_LENGTH);
  for (let offset = bytes.length - EOCD_MIN_LENGTH; offset >= lowest; offset -= 1) {
    if (readUint32(bytes, offset) === END_OF_CENTRAL_DIRECTORY) return offset;
  }
  return -1;
}

/** The first `.xml` entry of a ZIP archive, by its central directory (local headers may defer their sizes). */
function unzipFirstXml(bytes: Uint8Array, maxBytes: number): UnpackResult {
  const end = findEndOfCentralDirectory(bytes);
  if (end === -1) return { ok: false, error: "corrupt-archive" };
  const entries = readUint16(bytes, end + 10);
  let offset = readUint32(bytes, end + 16);
  for (let entry = 0; entry < entries; entry += 1) {
    if (offset + 46 > bytes.length || readUint32(bytes, offset) !== CENTRAL_HEADER) return { ok: false, error: "corrupt-archive" };
    const method = readUint16(bytes, offset + 10);
    const compressedSize = readUint32(bytes, offset + 20);
    const size = readUint32(bytes, offset + 24);
    const nameLength = readUint16(bytes, offset + 28);
    const extraLength = readUint16(bytes, offset + 30);
    const commentLength = readUint16(bytes, offset + 32);
    const localOffset = readUint32(bytes, offset + 42);
    const name = Buffer.from(bytes.subarray(offset + 46, offset + 46 + nameLength)).toString("utf8");
    offset += 46 + nameLength + extraLength + commentLength;
    if (!name.toLowerCase().endsWith(".xml")) continue;
    if (size > maxBytes) return { ok: false, error: "too-large" };
    if (localOffset + 30 > bytes.length || readUint32(bytes, localOffset) !== LOCAL_HEADER) return { ok: false, error: "corrupt-archive" };
    const dataStart = localOffset + 30 + readUint16(bytes, localOffset + 26) + readUint16(bytes, localOffset + 28);
    if (dataStart + compressedSize > bytes.length) return { ok: false, error: "corrupt-archive" };
    const data = bytes.subarray(dataStart, dataStart + compressedSize);
    if (method === 0) return { ok: true, bytes: data };
    if (method === 8) return inflate(() => inflateRawSync(data, { maxOutputLength: maxBytes }));
    return { ok: false, error: "unsupported-archive" };
  }
  return { ok: false, error: "unsupported-archive" };
}
