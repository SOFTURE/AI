import { runChangelog } from "./changelog-command.js";
import { runBackup, runDerivedTables, runRowCounts, runSchemaGuard } from "./db-commands.js";
import { runEnvRender } from "./env-command.js";
import { CliFailure, USAGE_EXIT_CODE } from "./failure.js";
import { runInit } from "./init-command.js";
import { runIntegrationLookup, runIntegrationRecord, runIntegrationRun } from "./integration-command.js";
import type { CliIo } from "./io.js";
import { runReleaseNotes } from "./release-notes-command.js";
import { runReleaseReport } from "./release-report-command.js";
import { runRemoteCleanup, runRemoteReport, runRemoteScript } from "./remote-command.js";
import { runServerSettings } from "./server-settings-command.js";
import { runSmokeCommand } from "./smoke-command.js";
import { runVerifyCommand } from "./verify-command.js";

export const USAGE = [
  "Usage: softure-deploy <command> [flags]",
  "",
  "  env render [--compose=docker/prod/docker-compose.yml] [--out=.env.prod] [--from-json-env=<NAME>]...",
  "       [--min-length=<NAME>=<n>]...",
  "      writes the env file from the environment for every ${NAME:?} of the compose file, and every ${NAME:-} the",
  "      environment sets; --from-json-env takes the values from the JSON objects in those variables only;",
  "      --min-length refuses a value shorter than n characters; prints names",
  "  release-notes [--to=HEAD] [--from=<tag>] [--match=<glob>] [--repo-url=<url>] [--locale=en] [--out=<file>]",
  "       [--roadmap=<roadmap.md>|auto] [--body=<release body>]",
  "      the release report since the previous tag matching --match (default *); --roadmap adds its done_code items",
  "      (auto: context/foundation/roadmap.md, else the roadmaps archived since the previous tag);",
  "      --body writes the report into its section of that release body",
  "  release-report --body=<release body> --summary=<deploy-report.json> [--locale=en] [--out=<file>]",
  "      writes the deploy run's pipeline status and a deployment row (newest first) into their sections of the body",
  "  backup [--dir=backups] [--prefix=db] [--keep=7] [--max-age-days=<n>] [--exclude-table-data=<a,b.c>]",
  "       [--exclude-derived] [--url-env=DATABASE_URL] [--pg-dump=pg_dump] | [--stdin]",
  "      a pg_dump of the database before a deploy; keeps the newest --keep dumps of --prefix, none older than",
  "      --max-age-days; --exclude-table-data leaves those tables' rows out, --exclude-derived those of the",
  "      derived tables (see derived-tables); --stdin keeps a finished dump from stdin",
  "  schema-guard --migrations-dir=<dir> [--app-journal=<file> [--app-ledger=drizzle.__drizzle_migrations]]",
  "       [--url-env=DATABASE_URL | --stdin]",
  "      refuses the deploy when the ledger cannot take the image's exported migrations (checksum, order, missing),",
  "      or the app ledger ran more migrations than the image's journal lists; --stdin reads the snapshot that",
  "      `schema-guard --print-query [--app-ledger=…]` prints the statement of",
  "  row-counts [--tables=<a,b.c> | --config=deploy.json] [--out=<file>] [--compare=<file>]",
  "       [--url-env=DATABASE_URL | --stdin]",
  "      counts the --tables, else database.rowCountTables of deploy.json (a missing table is absent); with --compare,",
  "      fails when a table has fewer rows than in the earlier file, was not in it, or is absent now; --stdin reads",
  "      the snapshot that `row-counts --print-query` prints the statement of",
  "  derived-tables [--less=<a,b.c>] [--url-env=DATABASE_URL | --stdin]",
  "      the tables the database marks as derived (manifest derivedTables, @softure-ai/db), as a comma list; with",
  "      --less, that list without them; --stdin reads the snapshot that `derived-tables --print-query` prints the",
  "      statement of",
  "  server-settings --config=<deploy.json> --out-dir=<dir>",
  "      validates deploy.json and writes the database access, app ledger, backup exclusions, hooks and cron lines",
  "      init's deploy.sh reads, one file each",
  "  verify <url> [--config=deploy.json] [--timeout=<ms>] [--concurrency=4] [--origin=<host>[:<port>]]",
  "      checks every route of deploy.json against <url>; exits 1 when a check fails",
  "  smoke <url> --tag=<tag> [--commit=<sha>] [--deployed-at=<iso>] [--path=/api/health/build]",
  "       [--headers-file=<file>] [--timeout=<ms>] [--tolerance-seconds=60] [--expect-file=<json>]",
  "      reads the app's build info (@softure-ai/ops); exits 1 when its release is not --tag, its commit is not",
  "      --commit, it started before --deployed-at, or a field the expect file names differs from its value",
  "  changelog [--roadmaps=2] [--fields=<column>,...] [--out=<file>]",
  "      the done and done_code items (id, change id, status, and the named roadmap columns) of the open and the",
  "      newest archived roadmaps as JSON, for the build info route",
  "  init --domain=<host> --image=<registry/name> [--dir=.] [--name=<slug>] [--paths=/] [--www] [--acme-email=<email>]",
  "       [--env=NAME,...] [--tables=a,b.c] [--workflows-ref=<sha>] [--cdn=cloudflare] [--report-role=<role>]",
  "       [--edge=<network>] [--force]",
  "      writes the app's Dockerfile, production compose, Traefik rules, deploy.sh, hooks/lib.sh, deploy and release",
  "      workflows and deploy.json; --cdn=cloudflare adds the origin firewall and its range refresh hook; --edge",
  "      publishes the app with labels on another stack's Traefik network instead of its own Traefik; keeps",
  "      existing files unless --force",
  "  integration run [--name=<n>] [--sha=HEAD] [--wait-minutes=30] [--remote=origin] [--main=<branch>] [--poll-seconds=15]",
  "       [--ref-prefix=integration/] [--notes-ref=refs/notes/integration]",
  "      pushes the commit to integration/<name> and waits for its result note; exit 0 green, 1 red, 75 no result in time",
  "  integration lookup [--sha=HEAD] [--remote=origin] [--main=<branch>] [--notes-ref=refs/notes/integration]",
  "      prints the stored result of the commit; exit 0 green, 1 red, 3 none",
  "  integration record --sha=<sha> --ref=<ref> --result=green|red [--results=<file> [--format=junit|playwright-json]]",
  "       [--fail-on-flaky] [--run=<url>] [--name=<n>] [--remote=origin] [--ref-prefix=integration/]",
  "       [--notes-ref=refs/notes/integration]",
  "      stores a run's result as the note on the tested commit and pushes it (deploy-integration.yml's last step)",
  "  run --host=<ssh host> [--port=<n>] [--ssh=ssh] <script> [--key[=value]]...",
  "      the ops script of the live image on the server (deploy.sh's forced command); a dry run unless --commit",
  "  run --local [--url-env=DATABASE_URL] [--scripts-dir=scripts/ops] [--tsx=tsx] <script> [--key[=value]]...",
  "      the same script from <scripts-dir>/<script>.ts on this machine, against DATABASE_URL (or --url-env)",
  "  report --host=<ssh host> [--port=<n>] [--ssh=ssh] <file.sql> [--key=value]...",
  "      the SQL file read only through psql on the server, each --key=value a psql variable",
  "  cleanup --host=<ssh host> [--port=<n>] [--ssh=ssh] [--keep=<n>] [--commit]",
  "      frees the server's disk: release folders and this app's image tags beyond the newest <n> (releases.keep),",
  "      old tools images, dangling images and build cache; a dry run that names what would go unless --commit",
  "  help",
  "",
].join("\n");

/** A command returns nothing when done, or the exit status of what it ran (`run`, `report`, `cleanup`). */
type Command = (args: string[], io: CliIo) => void | number | Promise<void | number>;

/** Commands by their words. */
const COMMANDS: Record<string, Command> = {
  "env render": runEnvRender,
  "release-notes": runReleaseNotes,
  "release-report": runReleaseReport,
  backup: runBackup,
  "schema-guard": runSchemaGuard,
  "row-counts": runRowCounts,
  "derived-tables": runDerivedTables,
  "server-settings": runServerSettings,
  verify: runVerifyCommand,
  smoke: runSmokeCommand,
  changelog: runChangelog,
  init: runInit,
  "integration run": runIntegrationRun,
  "integration lookup": runIntegrationLookup,
  "integration record": runIntegrationRecord,
  run: runRemoteScript,
  report: runRemoteReport,
  cleanup: runRemoteCleanup,
};

function findCommand(argv: string[]): { words: string; command: Command; args: string[] } | null {
  for (const [words, command] of Object.entries(COMMANDS)) {
    const parts = words.split(" ");
    if (parts.every((part, index) => argv[index] === part)) return { words, command, args: argv.slice(parts.length) };
  }
  return null;
}

/** Runs one command and returns the process exit code; expected failures are one line on stderr. */
export async function runCli(argv: string[], io: CliIo): Promise<number> {
  if (argv.length === 0 || ["help", "--help", "-h"].includes(argv[0] ?? "")) {
    io.stdout(USAGE);
    return argv.length === 0 ? USAGE_EXIT_CODE : 0;
  }
  const found = findCommand(argv);
  if (found === null) {
    io.stderr(`softure-deploy: unknown command "${argv.join(" ")}".\n\n${USAGE}`);
    return USAGE_EXIT_CODE;
  }
  try {
    const status = await found.command(found.args, io);
    return status ?? 0;
  } catch (error) {
    if (error instanceof CliFailure) {
      io.stderr(`${error.message}\n`);
      return error.exitCode;
    }
    // An unexpected failure (a git or file system call) is one line too: no stack trace reaches the user.
    io.stderr(`softure-deploy ${found.words}: ${describeUnexpectedError(error)}\n`);
    return 1;
  }
}

/**
 * One line for a failure no command expected: a child process's last stderr line, else the error's first line, with
 * any credentials of a URL masked.
 */
function describeUnexpectedError(error: unknown): string {
  return readUnexpectedErrorLine(error).replace(/\/\/[^/@\s]*@/g, "//***@");
}

function readUnexpectedErrorLine(error: unknown): string {
  if (typeof error === "object" && error !== null && "stderr" in error) {
    const stderr = error.stderr;
    const text = typeof stderr === "string" ? stderr : Buffer.isBuffer(stderr) ? stderr.toString("utf8") : "";
    const lastLine = text.trim().split("\n").at(-1)?.trim() ?? "";
    if (lastLine !== "") return lastLine;
  }
  const firstLine = (error instanceof Error ? error.message : String(error)).split("\n")[0]?.trim() ?? "";
  return firstLine === "" ? "failed without a message" : firstLine;
}
