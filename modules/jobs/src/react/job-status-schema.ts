// The answers the browser hooks check, written with `zod/mini`: the browser loads only the checks these schemas use,
// not the whole of zod (about 27 KB gzip a screen). The server side keeps full zod; `tests/react-bundle.test.ts` holds
// the hooks' bundle to this.
import * as z from "zod/mini";
import { JOB_STATUS_ROUTE_ERRORS, JOB_STATUSES } from "../contract.js";

/** A step or result code such as `render.encode`; the same shape as `jobProgressSchema`'s codes. */
const CODE = /^[a-z][a-z0-9_.-]{0,62}$/;

const code = z.string().check(z.regex(CODE));
const count = z.int().check(z.minimum(0), z.maximum(Number.MAX_SAFE_INTEGER));
const isoTime = z.iso.datetime({ offset: true });

/** The browser's copy of `jobProgressSchema`: the same rules, so an answer one accepts the other accepts. */
export const browserJobProgressSchema = z.strictObject({
  step: code,
  done: z.optional(count),
  total: z.optional(count),
  code: z.optional(code),
});

export const ownJobStatusSchema = z.object({
  id: z.string(),
  queue: z.string(),
  status: z.enum(JOB_STATUSES),
  progress: z.nullable(browserJobProgressSchema),
  progressAt: z.nullable(isoTime),
  resultRef: z.nullable(z.string()),
  failureCode: z.nullable(z.string()),
  cancelRequestedAt: z.nullable(isoTime),
  createdAt: isoTime,
  updatedAt: isoTime,
  finishedAt: z.nullable(isoTime),
});

export const errorBodySchema = z.object({ error: z.enum(JOB_STATUS_ROUTE_ERRORS) });

export const jobsChangeSchema = z.object({ version: z.string(), active: z.int().check(z.minimum(0)) });
