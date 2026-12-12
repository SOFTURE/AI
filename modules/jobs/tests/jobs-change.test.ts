// A screen that shows work in progress asks whether the queue changed: one short version that moves on every change of
// a job's state (and not on a lease renewal or a prune), the count of jobs at work, and a route that serves it behind
// the app's own check, never cached, never a job's payload.
import { jobsTable } from "@softure-ai/jobs";
import { createJobsChangeRoute, type JobsChangeRouteOptions } from "@softure-ai/jobs/next";
import { claimJobs, completeJob, enqueueJob, getJobsChange, heartbeatJob, pruneJobs, releaseJob, requestJobCancel } from "@softure-ai/jobs/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestJobs, NOW, SECOND_MS, type TestJobs } from "./support.js";

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("test: notFound");
  },
}));

const DAY_MS = 24 * 60 * 60 * SECOND_MS;

describe("getJobsChange", () => {
  let test: TestJobs;

  beforeEach(async () => {
    test = await createTestJobs();
  });
  afterEach(async () => {
    await test.database.close();
  });

  async function claimOne() {
    const [claimed] = await claimJobs(test.ctx, { queue: "ai.reply", limit: 1, workerId: "test" });
    if (claimed === undefined) throw new Error("test: nothing to claim");
    return claimed;
  }

  it("answers an empty queue with an empty version and nothing at work", async () => {
    expect(await getJobsChange(test.ctx)).toEqual({ version: "0:0:::::", active: 0 });
  });

  it("moves the version on enqueue, claim, progress, cancel request and completion, and counts the jobs at work", async () => {
    const versions: string[] = [];
    const { id } = await enqueueJob(test.ctx, { queue: "ai.reply", payload: { secret: "payload-text" } });
    const enqueued = await getJobsChange(test.ctx);
    expect(enqueued).toEqual({ version: `1:0:${String(NOW.getTime())}::::`, active: 1 });
    versions.push(enqueued.version);

    test.clock.advance(SECOND_MS);
    const claimed = await claimOne();
    const running = await getJobsChange(test.ctx);
    expect(running.active).toBe(1);
    versions.push(running.version);

    test.clock.advance(SECOND_MS);
    await test.database.db.update(jobsTable).set({ progress: { step: "cut" }, progressAt: test.clock.now() });
    versions.push((await getJobsChange(test.ctx)).version);

    test.clock.advance(SECOND_MS);
    expect((await requestJobCancel(test.ctx, id)).ok).toBe(true);
    versions.push((await getJobsChange(test.ctx)).version);

    test.clock.advance(SECOND_MS);
    expect(await completeJob(test.ctx, claimed, { kind: "succeeded" })).toBe(true);
    const ended = await getJobsChange(test.ctx);
    expect(ended.active).toBe(0);
    versions.push(ended.version);

    expect(new Set(versions).size).toBe(versions.length);
  });

  it("moves the version when a running job goes back to waiting", async () => {
    await enqueueJob(test.ctx, { queue: "ai.reply", payload: {} });
    const claimed = await claimOne();
    const running = await getJobsChange(test.ctx);
    expect(await releaseJob(test.ctx, claimed)).toBe(true);
    const waiting = await getJobsChange(test.ctx);
    expect(waiting.version).not.toBe(running.version);
    expect(waiting.active).toBe(1);
  });

  it("keeps the version through a lease renewal and a prune of old finished jobs", async () => {
    await enqueueJob(test.ctx, { queue: "ai.reply", payload: {} });
    await completeJob(test.ctx, await claimOne(), { kind: "succeeded" });
    test.clock.advance(30 * DAY_MS);
    await enqueueJob(test.ctx, { queue: "ai.reply", payload: {} });
    await completeJob(test.ctx, await claimOne(), { kind: "succeeded" });
    await enqueueJob(test.ctx, { queue: "ai.reply", payload: {} });
    const claimed = await claimOne();
    const before = await getJobsChange(test.ctx);

    test.clock.advance(10 * SECOND_MS);
    expect(await heartbeatJob(test.ctx, claimed)).toBe("held");
    expect(await getJobsChange(test.ctx)).toEqual(before);

    expect(await pruneJobs(test.ctx)).toBe(1);
    expect(await getJobsChange(test.ctx)).toEqual(before);
  });

  it("counts a pending job as at work only once it is due", async () => {
    await enqueueJob(test.ctx, { queue: "ai.reply", payload: {}, runAt: new Date(NOW.getTime() + 60 * SECOND_MS) });
    expect((await getJobsChange(test.ctx)).active).toBe(0);
    test.clock.advance(60 * SECOND_MS);
    expect((await getJobsChange(test.ctx)).active).toBe(1);
  });
});

describe("createJobsChangeRoute", () => {
  let test: TestJobs;
  let isAllowed: boolean;

  beforeEach(async () => {
    test = await createTestJobs();
    isAllowed = true;
  });
  afterEach(async () => {
    await test.database.close();
    vi.restoreAllMocks();
  });

  function createRoute(options: Partial<JobsChangeRouteOptions> = {}) {
    return createJobsChangeRoute({ isAllowed: () => Promise.resolve(isAllowed), getContext: () => Promise.resolve(test.ctx), ...options });
  }

  function call(route: ReturnType<typeof createRoute>) {
    return route.GET(new Request("http://localhost/api/jobs/change"));
  }

  it("answers the change as JSON, never cached and without any job's payload or queue", async () => {
    await enqueueJob(test.ctx, { queue: "ai.reply", payload: { secret: "payload-text" } });
    const response = await call(createRoute());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.text();
    expect(body).not.toContain("payload-text");
    expect(body).not.toContain("ai.reply");
    expect(JSON.parse(body)).toEqual({ version: `1:0:${String(NOW.getTime())}::::`, active: 1 });
  });

  it("answers 401 when the app refuses the request", async () => {
    isAllowed = false;
    const response = await call(createRoute());
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "auth.unauthorized" });
  });

  it("answers 500 when the session check throws, 503 when the database cannot be opened, 500 when the read fails", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const throwing = await call(createRoute({ isAllowed: () => Promise.reject(new Error("session store down")) }));
    expect(throwing.status).toBe(500);
    expect(await throwing.json()).toEqual({ error: "jobs.failed" });

    const unavailable = await call(createRoute({ getContext: () => Promise.reject(new Error("no database")) }));
    expect(unavailable.status).toBe(503);
    expect(await unavailable.json()).toEqual({ error: "jobs.unavailable" });

    await test.database.close();
    const failed = await call(createRoute());
    expect(failed.status).toBe(500);
    expect(await failed.json()).toEqual({ error: "jobs.failed" });
    expect(logged).toHaveBeenCalledTimes(3);
    test = await createTestJobs();
  });

  it("reads the registered config's database by default", () => {
    expect(typeof createJobsChangeRoute({ isAllowed: () => Promise.resolve(true) }).GET).toBe("function");
  });
});
