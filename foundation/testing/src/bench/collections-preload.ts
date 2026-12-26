// Preload for a benchmarked server: `node --import @softure-ai/testing/bench/collections-preload server.js`, with
// SOFTURE_BENCH_COLLECTIONS_FILE naming the file to write and SOFTURE_BENCH_COLLECTIONS_PAUSE_MS the pause threshold.
// Watches the server's garbage collections and writes their totals every second and on exit (issue #2111).
import { readCollectionWatchEnv, startCollectionWatch } from "./collections.js";

startCollectionWatch(readCollectionWatchEnv(process.env));
