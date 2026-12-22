# Plan review: crawler-robots-cache-limit

Verdict: approve. The test fails without the limit (three reads, the first origin still cached) and passes with it.
The sweep is linear in at most 1000 entries and runs only when a robots.txt is read, never on a hit. The option is
optional, so the handler and apps that call `createRobotsChecker` keep working.
