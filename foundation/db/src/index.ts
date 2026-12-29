// Public API of @softure-ai/db: the database client and the module migrator
// (docs/02-module-standard.md §4). Test databases: `@softure-ai/db/testing`; CLI: `@softure-ai/db/cli`.
export {
  createDatabase,
  getPostgresPoolSettings,
  createPgliteHandle,
  createPostgresHandle,
  isDatabaseHandle,
  type CreateDatabaseOptions,
  type PostgresPoolSettings,
  type Database,
  type DatabaseHandle,
  type DatabaseSchema,
  type PgliteClientDatabase,
  type PostgresDatabase,
  type Queryable,
  type QueryableResult,
  type QueryableResultHKT,
} from "./client.js";
export { serializeClientQueries, serializePoolQueries, type SerializableClient } from "./serialized-queries.js";
export { batchPart, readBatch, type BatchField, type BatchPart, type BatchResult } from "./batch.js";
export { DEFAULT_WRITE_BATCH_SIZE, writeBatch, type WriteBatchOptions } from "./write-batch.js";
export {
  createJoinedDatabase,
  createJoinedPostgresDatabase,
  createJoiningPool,
  MAX_JOINED_READS,
  MAX_JOINED_ROWS,
  MAX_JOINED_VALUES,
  type JoiningOptions,
} from "./turn-join.js";
export { closeSharedDatabase, closeSharedDatabases, getSharedDatabase } from "./shared.js";
export { closeProcessDatabases, createProcessDatabase, type ProcessDatabase, type ProcessDatabaseOptions } from "./process.js";
export { openRawDatabase, queryDatabase, type RawDatabase } from "./raw.js";
export { findDriverError, isConstraintViolation, type ConstraintViolation, type DriverError } from "./driver-errors.js";
export { closeConfiguredDatabases, getConfiguredDatabase, openCommandDatabase, type CommandDatabase } from "./configured.js";
export { registerCloudflareSockets, type CloudflareConnect } from "./sockets-bridge.js";
export { getRequestDatabase, isWorkersRuntime, withRequestDatabase, type RequestDatabaseOptions, type RequestDatabaseScope } from "./request.js";
export { computeChecksum, readMigrationFiles, type MigrationFile } from "./migrations/files.js";
export {
  describeProblem,
  type MigrationErrorCode,
  type MigrationFailure,
  type MigrationProblem,
  type MigrationResult,
} from "./migrations/problems.js";
export {
  migrate,
  planMigrations,
  runAppMigrations,
  type AppMigrationHook,
  type AppMigrationPhase,
  type AppMigrations,
  type MigrateOptions,
  type MigrationPlan,
  type MigrationReport,
  type MigrationStep,
} from "./migrations/migrator.js";
export { DERIVED_TABLE_COMMENT } from "./migrations/derived.js";
export { drizzleAppMigrations, type DrizzleAppMigrationsOptions } from "./migrations/drizzle.js";
export { adoptModule, type AdoptionReport, type AdoptOptions } from "./migrations/adopt.js";
export { exportMigrations } from "./migrations/export.js";
export {
  checkExportedMigrations,
  type ExportedMigration,
  type ExportedMigrationsCheck,
} from "./migrations/exported.js";
export { readJournal, type JournalRow, type MigrationMethod } from "./migrations/ledger.js";
export type { MigrationSession } from "./migrations/session.js";
