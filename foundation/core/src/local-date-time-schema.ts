// The zod schema of a local date-time, in a module of its own: the local date-time helpers stay free of zod values,
// so a client bundle that only reads a local day does not carry the schema library (issue 2177).
import { z } from "zod";
import { isLocalDateTime } from "./local-date-time.js";

/** A `YYYY-MM-DDTHH:mm` local date-time in tool and form input, parsed into the branded `LocalDateTime`. */
export const localDateTimeSchema = z
  .string()
  .refine(isLocalDateTime, "must be a YYYY-MM-DDTHH:mm local date-time on a real day, e.g. 2026-10-04T09:30")
  .brand<"LocalDateTime">();
