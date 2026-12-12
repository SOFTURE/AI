// The change route of a screen that shows work in progress, mounted with one line in the app's route file:
// `export const { GET } = createJobsChangeRoute({ isAllowed: async () => (await getCurrentUser()) !== null });`
// The session check is the app's (jobs does not depend on auth). The answer is the queue's `JobsChange`: a version and
// a count, never a job, a queue name or a payload. Every answer is `no-store`: a cached answer would freeze the screen.
import { errorLogLabel } from "@softure-ai/core";
import type { JobsChange, JobsChangeRouteErrorCode } from "../contract.js";
import type { JobsContext } from "../server/context.js";
import { getJobsChange } from "../server/jobs-change.js";
import { getJobsContext } from "./context.js";

export type JobsChangeRouteHandler = (request: Request) => Promise<Response>;

export interface JobsChangeRoute {
  readonly GET: JobsChangeRouteHandler;
}

export interface JobsChangeRouteOptions {
  /** Whether the request may read the queue's state (a signed-in operator); false answers 401. */
  readonly isAllowed: (request: Request) => Promise<boolean>;
  /** The context the route reads; `getJobsContext()` (the registered config's database) by default. */
  readonly getContext?: () => Promise<JobsContext>;
}

/** The error body of the route: a code, never a message. */
export interface JobsChangeRouteError {
  readonly error: JobsChangeRouteErrorCode;
}

const NO_STORE = { "cache-control": "no-store" } as const;

export function createJobsChangeRoute(options: JobsChangeRouteOptions): JobsChangeRoute {
  const getContext = options.getContext ?? (() => getJobsContext());

  const GET: JobsChangeRouteHandler = async (request) => {
    let isAllowed: boolean;
    try {
      isAllowed = await options.isAllowed(request);
    } catch (error) {
      console.error(`@softure-ai/jobs: reading the jobs change: reading the session failed: ${errorLogLabel(error)}`);
      return respondError(500, "jobs.failed");
    }
    if (!isAllowed) return respondError(401, "auth.unauthorized");
    let ctx: JobsContext;
    try {
      ctx = await getContext();
    } catch (error) {
      console.error(`@softure-ai/jobs: reading the jobs change: opening the database failed: ${errorLogLabel(error)}`);
      return respondError(503, "jobs.unavailable");
    }
    try {
      const change: JobsChange = await getJobsChange(ctx);
      return Response.json(change, { headers: NO_STORE });
    } catch (error) {
      console.error(`@softure-ai/jobs: reading the jobs change failed: ${errorLogLabel(error)}`);
      return respondError(500, "jobs.failed");
    }
  };

  return { GET };
}

function respondError(status: number, error: JobsChangeRouteErrorCode): Response {
  return Response.json({ error } satisfies JobsChangeRouteError, { status, headers: NO_STORE });
}
