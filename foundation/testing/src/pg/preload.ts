// Preload for a benchmarked server: `node --import @softure-ai/testing/pg/preload server.js`, spawned with an IPC
// channel. Counts every statement the process sends through the `pg` its working directory resolves (the instance a
// standalone Next.js build keeps external), answers the parent's count questions over IPC and exits when the parent
// disconnects (issue #2050).
import { installStatementCounter, startStatementCountService } from "./statement-counter.js";

startStatementCountService(installStatementCounter(), process);
