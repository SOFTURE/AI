// Public API of @softure-ai/testing/pg: SQL statement counts of a node-postgres process (issue #2050).
export {
  installStatementCounter,
  readProcessStatements,
  startStatementCountService,
  STATEMENT_COUNT_MESSAGE,
  STATEMENT_COUNTER_PRELOAD,
  type InstallStatementCounterOptions,
  type PgModuleLike,
  type ReadProcessStatementsOptions,
  type ReadStatementCount,
  type StatementCountAnswer,
  type StatementCountHost,
  type StatementCountRequest,
} from "./statement-counter.js";
