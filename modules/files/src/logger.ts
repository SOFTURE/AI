// Where the module reports a fault it answered itself (the upload route). The shape is a subset of
// `@softure-ai/observability`'s `Logger`, so an app passes `createLogger("files")` as it is; without one, lines go to
// the console, which most log backends do not collect.
import { errorLogLabel } from "@softure-ai/core";

export type FilesLogFields = Readonly<Record<string, unknown>> & { readonly error?: unknown };

export interface FilesLogger {
  info(message: string, fields?: FilesLogFields): void;
  warn(message: string, fields?: FilesLogFields): void;
  error(message: string, fields?: FilesLogFields): void;
}

const PREFIX = "@softure-ai/files:";

/** One line per call; an `error` field is reduced to its log label, so no query parameter or payload is printed. */
export const consoleFilesLogger: FilesLogger = {
  info: (message, fields) => console.log(formatLine(message, fields)),
  warn: (message, fields) => console.warn(formatLine(message, fields)),
  error: (message, fields) => console.error(formatLine(message, fields)),
};

/** Whether a value has the three logging methods (the options schema's check). */
export function isFilesLogger(value: unknown): value is FilesLogger {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return ["info", "warn", "error"].every((name) => typeof candidate[name] === "function");
}

function formatLine(message: string, fields: FilesLogFields | undefined): string {
  if (fields === undefined) return `${PREFIX} ${message}`;
  const { error, ...rest } = fields;
  const parts = Object.entries(rest).map(([key, value]) => `${key}=${typeof value === "string" ? value : String(JSON.stringify(value))}`);
  if (error !== undefined) parts.push(`error=${errorLogLabel(error)}`);
  return parts.length === 0 ? `${PREFIX} ${message}` : `${PREFIX} ${message} ${parts.join(" ")}`;
}
