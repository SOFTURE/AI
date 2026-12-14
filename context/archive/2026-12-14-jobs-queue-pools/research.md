# Research: jobs-queue-pools

## How it works today
- `src/worker/run-job-worker.ts`: each round loops the worker's queues in configured order; `free = concurrency -
  running`; `claimJobs(queue, limit: free)` claims oldest due first within that queue.
- `src/server/tick.ts`: the same loop for the Workers tick.
- `src/options.ts`: queue options are parsed per queue; nothing ties queues together. `checkNames` checks queue and
  schedule names. The word "slot" is taken by schedules (`getScheduleSlot`), so the new name is "pool".
- `src/worker/process.ts`: the pool of database connections is the summed concurrency + 1; a pool only lowers how many
  jobs run at once, so that stays enough.

## Options
1. A pool option (chosen): a top-level `pools` map and a queue `pool`; the loop caps each queue's free claims by its
   pool's room and, when a pool with room has more than one queue, orders those queues by their oldest due pending job
   (one grouped `min(run_at)` read).
2. One claim across several queues in a single statement: would mix per-queue rate limits, pauses and breakers into
   one query; rejected as far larger.

## Risks
- Starvation by order: covered by the oldest-due ordering (tested with the later queue's job older).
- A failed order read: the round claims nothing and logs it through the outage (worker) or ends the tick.
