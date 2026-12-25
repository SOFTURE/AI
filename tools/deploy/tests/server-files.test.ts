import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import type { AppFacts } from "../src/init/app-facts.js";
import type { InitAnswers } from "../src/init/answers.js";
import { planInitFiles } from "../src/init/generate.js";
import { IMAGE_PINS } from "../src/init/image-pins.js";
import { readReportRoleSql } from "./report-role-sql.js";

// DF-7: the deploy workflow packs the server files with .env.prod into one archive, and the deploy.sh `init` writes
// unpacks and installs it. Both halves run here together: the workflow's pack step with bash in a fake checkout of
// the tag, then the generated deploy.sh with that archive on stdin and a stub `docker` on PATH.

const ACTION = join(import.meta.dirname, "../../../.github/actions/deploy/action.yml");

const ANSWERS: InitAnswers = {
  domain: "example.com",
  image: "ghcr.io/acme/app",
  name: "acme-app",
  paths: ["/"],
  www: false,
  env: [],
  tables: [],
};

const NO_DATABASE: AppFacts = {
  packageName: "acme-app",
  hasDatabase: false,
  hasHealthRoute: true,
  hasPublicDir: false,
  nextConfigFile: "next.config.ts",
  isStandalone: true,
};

const ENV_PROD = "AUTH_SECRET='s3cret'\n";

// The database steps run the CLI through npx; the stub records the call, prints what backup prints and writes the
// row-counts file of --out (COUNTS_JSON, else two tables), like the CLI. server-settings and --print-query run the
// real CLI (REAL_CLI through tsx): what deploy.sh reads from them is the package's own output. Called as
// softure-deploy in the helper image, the stub gets the arguments without npx's.
const STUB_NPX = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$NPX_LOG"
if [ -n "\${FAIL_NPX_ON:-}" ] && [[ " $* " == *"$FAIL_NPX_ON"* ]]; then exit 1; fi
if [ "\${1:-}" = "--yes" ]; then shift 3; fi
# The off-site copy (issue #1210): records the settings it got in its environment, writes the status SQL and the
# summary of OFFSITE_RESULT (ok, failed, crash).
if [[ " $* " == *" upload "* ]]; then
  printf '%s|%s|%s\\n' "\${BACKUP_S3_BUCKET:-}" "\${BACKUP_S3_SECRET_ACCESS_KEY:-}" "\${BACKUP_AGE_RECIPIENT:-}" >> "$NPX_LOG.env"
  summary=/dev/null
  for arg in "$@"; do
    case "$arg" in
      --status-sql=*) printf 'INSERT INTO backup.runs;\\n' > "\${arg#--status-sql=}" ;;
      --summary=*) summary="\${arg#--summary=}" ;;
    esac
  done
  case "\${OFFSITE_RESULT:-ok}" in
    ok) echo "ok|2 object(s), 3072 bytes in 0.5 s" > "$summary" ;;
    failed) echo "failed|upload_denied|the store refused acme-app/db.dump.age: HTTP 403" > "$summary"; exit 1 ;;
    *) exit 3 ;;
  esac
  exit 0
fi
# The CLI reads all of a --stdin input; a writer to a pipe nobody drains could die of SIGPIPE.
if [[ " $* " == *" --stdin "* ]]; then cat > /dev/null; fi
case " $* " in
  *" server-settings "* | *" --print-query "*) exec "$REAL_NODE" --conditions=@softure-ai/source --import "$TSX_LOADER" "$REAL_CLI" "$@" ;;
esac
# derived-tables (issue #2053) answers from DERIVED_TABLES (a comma list, none by default): the list, or with --less
# that list without them.
if [[ " $* " == *" derived-tables "* ]]; then
  derived="\${DERIVED_TABLES:-}" less="" has_less=""
  for arg in "$@"; do
    case "$arg" in --less=*) less="\${arg#--less=}"; has_less="yes" ;; esac
  done
  if [ -z "$has_less" ]; then echo "$derived"; exit 0; fi
  kept=""
  IFS=',' read -ra parts <<< "$less"
  for table in "\${parts[@]}"; do
    case ",$derived," in *",$table,"*) ;; *) kept="\${kept:+$kept,}$table" ;; esac
  done
  echo "$kept"
  exit 0
fi
for arg in "$@"; do
  case "$arg" in
    --dir=*) echo "backup: wrote \${arg#--dir=}/db-20261006-120000.dump (2048 bytes)" ;;
    --out=*)
      counts='{"users":3,"billing.subscriptions":2}'
      printf '{"takenAt":"2026-10-06T12:00:00.000Z","counts":%s}\\n' "\${COUNTS_JSON:-$counts}" > "\${arg#--out=}"
      ;;
  esac
done
exit 0
`;

// FAIL_DOCKER_ON fails the calls whose arguments hold that text; `image ls`, `ps` and `inspect` answer from the
// environment like a server with those images and containers would.
// DF-11: a command run under a DOCKER_CONFIG is also logged with that folder, and the login's stdin is kept.
const STUB_DOCKER = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$DOCKER_LOG"
if [ -n "\${DOCKER_CONFIG:-}" ]; then printf '%s %s\\n' "$1" "$DOCKER_CONFIG" >> "$DOCKER_CONFIG_LOG"; fi
if [ "$1" = "login" ]; then cat > "$LOGIN_STDIN"; fi
if [ -n "\${FAIL_COMPOSE_CONFIG:-}" ] && [[ " $* " == *" config "* ]]; then exit 1; fi
# FAIL_BUILD_OUTPUT: \`build\` prints it (both streams, as docker does) and fails.
if [ "$1" = "build" ] && [ -n "\${FAIL_BUILD_OUTPUT:-}" ]; then printf '%s\\n' "$FAIL_BUILD_OUTPUT"; exit 1; fi
if [ -n "\${FAIL_DOCKER_ON:-}" ] && [[ " $* " == *"$FAIL_DOCKER_ON"* ]]; then exit 1; fi
# The helper image of a host without Node: absent until \`build\` ran; \`run\` executes the command after the image name
# on the host, with TOOLS_BIN (softure-deploy, node) first on PATH.
if [ "$1" = "image" ] && [ "$2" = "inspect" ] && [[ "$3" == softure-deploy-tools* ]]; then
  [ -f "$DOCKER_LOG.tools-image" ] && exit 0
  exit 1
fi
if [ "$1" = "build" ]; then cat > "$DOCKER_LOG.tools-image"; exit 0; fi
# FAIL_TOOLS_RUN_ONCE: the first \`run\` finds its image gone (another app's cleanup removed it) and exits 125 as docker
# does when it cannot pull a local-only image.
if [ "$1" = "run" ] && [ -n "\${FAIL_TOOLS_RUN_ONCE:-}" ] && [ ! -f "$DOCKER_LOG.run-failed" ]; then
  : > "$DOCKER_LOG.run-failed"
  rm -f "$DOCKER_LOG.tools-image"
  exit 125
fi
if [ "$1" = "run" ]; then
  shift
  while [ "$#" -gt 0 ] && [[ "$1" != softure-deploy-tools* ]]; do shift; done
  shift
  PATH="$TOOLS_BIN:$PATH" exec "$@"
fi
# \`compose exec\` (run and report): the live image holds the scripts of OPS_SCRIPTS; the command's stdin is kept in
# EXEC_STDIN and it exits with EXEC_STATUS.
if [ "$1" = "compose" ] && [[ " $* " == *" exec "* ]]; then
  case " $* " in
    *" test -f ops/"*)
      script="\${!#}"; script="\${script#ops/}"
      [[ " \${OPS_SCRIPTS:-grant-access set-password} " == *" \${script%.mjs} "* ]] && exit 0
      exit 1
      ;;
    *" ls ops "*) for script in \${OPS_SCRIPTS:-grant-access set-password}; do echo "$script.mjs"; done; exit 0 ;;
    *" pg_restore "*) cat > "$EXEC_STDIN.restore"; exit 0 ;;
    # The off-site status file (issue #1210); STATUS_EXIT fails it like a missing backup.runs table.
    *" psql "*" -f - "*) cat > "$EXEC_STDIN.status"; exit "\${STATUS_EXIT:-0}" ;;
    # The report's read-only role (issue #1876); REPORT_ROLE_EXIT fails it like a role that can change data.
    *" PGOPTIONS=-c softure.report_role="*) cat > "$EXEC_STDIN.report-role"; exit "\${REPORT_ROLE_EXIT:-0}" ;;
  esac
  cat > "$EXEC_STDIN"
  echo "exec: done"
  exit "\${EXEC_STATUS:-0}"
fi
# Issue #1171: the host's images are DOCKER_IMAGES, one "<repository>:<tag> [<id> [<bytes>]]" per line (the id defaults
# to one per reference, the size to 1000); containers use the image ids of USED_IMAGE_IDS.
if [ "$1" = "image" ] && [ "$2" = "ls" ] && [ "$3" != "--quiet" ]; then
  if [ -n "\${IMAGE_LS_FAILS:-}" ]; then exit 1; fi
  while read -r ref id size; do
    if [ -n "$ref" ] && [ "\${ref%:*}" = "$3" ]; then echo "\${ref##*:}"; fi
  done <<< "\${DOCKER_IMAGES:-}"
  exit 0
fi
if [ "$1" = "image" ] && [ "$2" = "inspect" ] && [ "$3" = "--format" ]; then
  while read -r ref id size; do
    if [ -n "$ref" ] && [ "$ref" = "$5" ]; then echo "\${id:-id-$ref} \${size:-1000}"; exit 0; fi
  done <<< "\${DOCKER_IMAGES:-}"
  exit 1
fi
case " $* " in
  *" container ls --all --quiet "*) [ -z "\${USED_IMAGE_IDS:-}" ] || printf 'c1\\nc2\\n' ;;
  *" container inspect --format {{.Image}} "*) printf '%s\\n' \${USED_IMAGE_IDS:-} ;;
  *" image ls --quiet --filter dangling=true "*) printf 'd1\\nd2\\nd1\\n' ;;
  # Issue #2022: this app's helper builds (the description filter) reclaim 120MB; BUILDER_FILTER_REFUSED refuses the
  # filter like an older daemon.
  *" builder prune --force --filter description~="*)
    if [ -n "\${BUILDER_FILTER_REFUSED:-}" ]; then echo "invalid filter 'description~'" >&2; exit 1; fi
    printf 'Deleted: y\\nTotal reclaimed space: 120MB\\n'
    ;;
  *" image prune "* | *" builder prune "*) printf 'Deleted: x\\nTotal reclaimed space: 1.5GB\\n' ;;
  *" info --format "*) echo "\${DOCKER_ROOT:-/}" ;;
  *" system df "*) printf 'Images 16.3GB, reclaimable 10.4GB (63%%)\\nBuild Cache 1.6GB, reclaimable 1.6GB\\n' ;;
  *" ps --quiet postgres "*) [ -n "\${NO_POSTGRES:-}" ] || echo beef ;;
  *" ps --quiet app "*) [ -n "\${NO_APP:-}" ] || echo c0ffee ;;
  *" ps --all "*) printf 'traefik:Up 2 hours\\napp:Up 2 hours (healthy)\\n' ;;
  *" inspect "*) echo healthy ;;
  *" create "*) echo c0ffee ;;
  *" run --rm --no-deps -T --label traefik.enable=false --entrypoint tar app "*) printf 'TAR-stub' ;;
  # The data folders' listing (issue #1001): its own script runs on the host, over DATA_VOLUME for the mount path.
  *" run --rm --no-deps -T --label traefik.enable=false --entrypoint sh app "*)
    while [ "$1" != "app" ]; do shift; done
    script="$3"
    shift 5
    exec sh -c "$script" sh "$DATA_VOLUME" "$@"
    ;;
  *" exec -T postgres pg_dump "*) printf 'PGDMP-stub' ;;
  *" exec -T postgres psql "*) printf '{"softure":[],"app":null}\\n' ;;
esac
exit 0
`;

// A crontab kept in a file, as \`crontab -l\` and \`crontab -\` would on the host.
const STUB_CRONTAB = `#!/usr/bin/env bash
if [ "$1" = "-l" ]; then
  if [ -f "$CRONTAB_FILE" ]; then cat "$CRONTAB_FILE"; exit 0; fi
  echo "no crontab for $USER" >&2
  exit 1
fi
if [ "$1" = "-" ]; then cat > "$CRONTAB_FILE"; exit 0; fi
exit 2
`;

// verify-backup runs on Sunday (\`date +%u\` is 7); WEEKDAY sets the day, Wednesday unless a test names one.
const STUB_DATE = `#!/usr/bin/env bash
if [ "$*" = "+%u" ]; then echo "\${WEEKDAY:-3}"; exit 0; fi
exec /bin/date "$@"
`;

// flock is not on every developer machine (macOS); the lock itself is the kernel's, not this script's.
const STUB_FLOCK = `#!/usr/bin/env bash
exit 0
`;

// The build-cache step with the stub's prunes: this app's helper builds reclaim 120MB, the host's unused cache 1.5GB.
const BUILD_CACHE_STEP = "step|build-cache|ok|this app's helper builds reclaimed 120MB; pruned what was unused for 24h, reclaimed 1.5GB";

// images-prune after the stub's prunes (1.5GB dangling, 120MB and 1.5GB build cache) and <bytes> of removed tags.
function imagesPruneStep(kept: string, tagBytes = 0): string {
  const bytes = 1_500_000_000 + 120_000_000 + 1_500_000_000 + tagBytes;
  return `step|images-prune|ok|kept ${kept}, reclaimed about ${String(bytes)} bytes (${(bytes / 1e9).toFixed(1)}GB)`;
}

// The cleanup steps of a maintain run that finds nothing to remove (issue #1171) on a host whose only release is v1.
const QUIET_CLEANUP_STEPS = [
  "step|releases|ok|removed 0, kept the newest 5",
  "step|images|ok|removed 0, about 0 bytes",
  "step|tools-images|ok|removed 0, about 0 bytes",
  "step|dangling|ok|removed those older than 24h, reclaimed 1.5GB",
  BUILD_CACHE_STEP,
  imagesPruneStep("v1"),
];

// The cleanup a deploy runs once it is live, on a host where it finds nothing of this app's to remove.
function deployCleanupSteps(kept: string): unknown[] {
  return [
    "step|images|ok|removed 0, about 0 bytes",
    "step|tools-images|ok|removed 0, about 0 bytes",
    "step|dangling|ok|removed those older than 24h, reclaimed 1.5GB",
    BUILD_CACHE_STEP,
    imagesPruneStep(kept),
    expect.stringMatching(/^step\|disk-after\|ok\|\/ /) as unknown,
  ];
}

// The docker calls of that cleanup and of its disk report.
const CLEANUP_CALL = /^(container (ls|inspect) |image (ls|inspect|rm|prune) |builder prune |info --format |system df )/;

interface Step {
  name?: string;
  run?: string;
}

interface BashResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

function getDeployStepScript(name: string): string {
  const action = parse(readFileSync(ACTION, "utf8")) as { runs: { steps: Step[] } };
  const step = action.runs.steps.find((candidate) => candidate.name === name);
  if (step?.run === undefined) throw new Error(`the deploy action has no '${name}' step`);
  return step.run;
}

const PACK_SCRIPT = getDeployStepScript("Pack the release");
const SEND_SCRIPT = getDeployStepScript("Send the release to the server");

let root: string;
let checkout: string;
let server: string;
let dockerLog: string;
let stubBin: string;
let npxLog: string;
let crontabFile: string;

function write(path: string, text: string, mode = 0o644): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  chmodSync(path, mode);
}

function writeCheckout(
  options: { facts?: AppFacts; tables?: string[]; envProd?: string; edge?: string; answers?: Partial<InitAnswers> } = {},
): void {
  const answers = {
    ...ANSWERS,
    tables: options.tables ?? [],
    ...(options.edge === undefined ? {} : { edge: options.edge }),
    ...options.answers,
  };
  const files = planInitFiles({ answers, facts: options.facts ?? NO_DATABASE, cliVersion: "9.9.9" });
  for (const file of files) write(join(checkout, file.path), file.text, file.mode);
  writeFileSync(join(checkout, ".env.prod"), options.envProd ?? ENV_PROD);
}

function pack(env: Record<string, string> = {}): BashResult {
  const result = spawnSync("bash", ["-euo", "pipefail", "-c", PACK_SCRIPT], {
    cwd: checkout,
    encoding: "utf8",
    env: {
      PATH: process.env.PATH,
      RUNNER_TEMP: join(root, "runner"),
      COMPOSE_FILE: "docker/prod/docker-compose.yml",
      SERVER_SCRIPT: "docker/server/deploy.sh",
      DEPLOY_CONFIG: "deploy.json",
      ...env,
    },
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function runServer(command: string, input: Buffer | string, env: Record<string, string> = {}): BashResult {
  const result = spawnSync("bash", [join(server, "deploy.sh")], {
    input,
    encoding: "utf8",
    env: {
      PATH: `${stubBin}:${process.env.PATH ?? ""}`,
      SSH_ORIGINAL_COMMAND: command,
      DOCKER_LOG: dockerLog,
      DOCKER_CONFIG_LOG: join(root, "docker-config.log"),
      LOGIN_STDIN: join(root, "login-stdin"),
      EXEC_STDIN: join(root, "exec-stdin"),
      DATA_VOLUME: join(root, "data-volume"),
      NPX_LOG: npxLog,
      CRONTAB_FILE: crontabFile,
      REAL_NODE: process.execPath,
      TSX_LOADER: import.meta.resolve("tsx"),
      REAL_CLI: join(import.meta.dirname, "../src/cli/main.ts"),
      ...env,
    },
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function deploy(tag: string, input: Buffer | string, env: Record<string, string> = {}): BashResult {
  return runServer(`deploy ${tag}`, input, env);
}

function readLines(output: string, kind: string): string[] {
  return output.split("\n").filter((line) => line.startsWith(`${kind}|`));
}

function packArchive(): Buffer {
  const result = pack();
  expect(result.stderr + result.stdout).not.toContain("::error::");
  expect(result.status).toBe(0);
  return readFileSync(join(checkout, "release.tar.gz"));
}

function tarDirectory(dir: string, members: string[], extraArgs: string[] = []): Buffer {
  const out = join(root, `archive-${String(Date.now())}-${String(Math.random()).slice(2)}.tar.gz`);
  const result = spawnSync("tar", ["-czf", out, ...extraArgs, "-C", dir, ...members], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(`tar failed: ${result.stderr}`);
  return readFileSync(out);
}

const BACKSLASH_REFUSED =
  "deploy: the SQL file holds a backslash; psql would read it as a meta-command. Write the SQL without one.\n";

const ARGUMENT_BACKSLASH_REFUSED =
  "deploy: report argument values may not hold a backslash; psql would read it as a meta-command: --a=\\!\n";

function readDockerLog(): string[] {
  return existsSync(dockerLog) ? readFileSync(dockerLog, "utf8").trim().split("\n") : [];
}

function expectNothingInstalled(): void {
  expect(readdirSync(server).filter((name) => name !== "releases" && name !== ".deploy.lock")).toEqual(["deploy.sh"]);
  if (existsSync(join(server, "releases"))) expect(readdirSync(join(server, "releases"))).toEqual([]);
  expect(readDockerLog().filter((line) => line.startsWith("pull") || line.includes(" up "))).toEqual([]);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "softure-deploy-server-files-"));
  checkout = join(root, "checkout");
  server = join(root, "srv", "acme-app");
  stubBin = join(root, "bin");
  dockerLog = join(root, "docker.log");
  npxLog = join(root, "npx.log");
  crontabFile = join(root, "crontab");
  writeCheckout();
  // The first setup: the owner copies deploy.sh once and binds the deploy key to it.
  write(join(server, "deploy.sh"), readFileSync(join(checkout, "docker/server/deploy.sh"), "utf8"), 0o755);
  write(join(stubBin, "docker"), STUB_DOCKER, 0o755);
  write(join(stubBin, "npx"), STUB_NPX, 0o755);
  write(join(stubBin, "crontab"), STUB_CRONTAB, 0o755);
  write(join(stubBin, "flock"), STUB_FLOCK, 0o755);
  write(join(stubBin, "date"), STUB_DATE, 0o755);
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("a release archive packed by deploy-app.yml and installed by deploy.sh", () => {
  it("installs the tag's server files next to deploy.sh and runs the release", () => {
    const result = deploy("v1.2.3", packArchive());
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);

    for (const path of ["docker-compose.yml", "traefik.yml", "deploy.json"]) {
      const source = path === "deploy.json" ? path : `docker/prod/${path}`;
      expect(readFileSync(join(server, path), "utf8")).toBe(readFileSync(join(checkout, source), "utf8"));
      expect(statSync(join(server, path)).mode & 0o777).toBe(0o644);
    }
    expect(readFileSync(join(server, "deploy.sh"), "utf8")).toBe(readFileSync(join(checkout, "docker/server/deploy.sh"), "utf8"));
    expect(statSync(join(server, "deploy.sh")).mode & 0o777).toBe(0o755);
    expect(readFileSync(join(server, ".env.prod"), "utf8")).toBe(`${ENV_PROD}TAG=v1.2.3\n`);
    expect(statSync(join(server, ".env.prod")).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(server, ".deployed-tag"), "utf8")).toBe("v1.2.3\n");
    expect(readdirSync(join(server, "releases"))).toEqual(["v1.2.3"]);
    expect(existsSync(join(server, "releases/v1.2.3/.env.prod"))).toBe(false);
    expect(readDockerLog().filter((line) => !CLEANUP_CALL.test(line))).toEqual([
      expect.stringMatching(/^compose .*--file .*releases\/v1\.2\.3\/docker-compose\.yml config --quiet$/) as unknown,
      "pull --quiet ghcr.io/acme/app:v1.2.3",
      "compose --env-file .env.prod --file docker-compose.yml up --detach --wait --remove-orphans traefik app",
    ]);
    expect(readLines(result.stdout, "step")).toEqual([
      "step|archive|ok",
      "step|files|ok",
      "step|settings|ok",
      "step|pull|ok",
      "step|switch|ok",
      "step|tag|ok",
      "step|cron|ok",
      ...deployCleanupSteps("v1.2.3"),
    ]);
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe("result|ok");
    expect(readFileSync(crontabFile, "utf8")).toBe(
      `17 3 * * * PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin SSH_ORIGINAL_COMMAND=maintain ${server}/deploy.sh 2>&1 | logger -t acme-app-maintain # softure-deploy:acme-app\n`,
    );
    expect(existsSync(join(server, ".env.prod.prev"))).toBe(false);
  });

  it("keeps the rules' inode, recreates Traefik when they change and replaces deploy.sh by a rename", () => {
    expect(deploy("v1", packArchive()).status).toBe(0);
    const rulesInode = statSync(join(server, "traefik.yml")).ino;
    const scriptInode = statSync(join(server, "deploy.sh")).ino;
    rmSync(dockerLog);

    writeFileSync(join(checkout, "docker/prod/traefik.yml"), `${readFileSync(join(checkout, "docker/prod/traefik.yml"), "utf8")}# v2\n`);
    const result = deploy("v2", packArchive());
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(readFileSync(join(server, "traefik.yml"), "utf8")).toMatch(/# v2\n$/);
    expect(statSync(join(server, "traefik.yml")).ino).toBe(rulesInode);
    expect(statSync(join(server, "deploy.sh")).ino).not.toBe(scriptInode);
    expect(readDockerLog().filter((line) => !CLEANUP_CALL.test(line)).at(-1)).toBe("compose --env-file .env.prod --file docker-compose.yml up --detach --wait --force-recreate traefik");
    expect(readLines(result.stdout, "step")).toContain("step|traefik|ok");
    expect(readdirSync(join(server, "releases")).sort()).toEqual(["v1", "v2"]);
  });

  it("does not recreate Traefik when its rules did not change", () => {
    expect(deploy("v1", packArchive()).status).toBe(0);
    expect(deploy("v2", packArchive()).status).toBe(0);
    expect(readDockerLog().filter((line) => line.includes("force-recreate"))).toEqual([]);
  });

  it("keeps the newest five release folders", () => {
    const archive = packArchive();
    for (const tag of ["v1", "v2", "v3", "v4", "v5", "v6", "v7"]) expect(deploy(tag, archive).status).toBe(0);
    expect(readdirSync(join(server, "releases")).sort()).toEqual(["v3", "v4", "v5", "v6", "v7"]);
  });

  it("ships no deploy.json when deploy-config is empty", () => {
    expect(pack({ DEPLOY_CONFIG: "" }).status).toBe(0);
    expect(deploy("v1", readFileSync(join(checkout, "release.tar.gz"))).status).toBe(0);
    expect(existsSync(join(server, "deploy.json"))).toBe(false);
  });
});

describe("deploy.sh of an app on another stack's edge network (issue #516)", () => {
  beforeEach(() => {
    rmSync(checkout, { recursive: true, force: true });
    writeCheckout({ edge: "proxy" });
    write(join(server, "deploy.sh"), readFileSync(join(checkout, "docker/server/deploy.sh"), "utf8"), 0o755);
  });

  it("switches the app alone, ships no Traefik rules and has no Traefik step", () => {
    const first = deploy("v1", packArchive());
    expect(first.stderr).toBe("");
    expect(first.status).toBe(0);
    expect(existsSync(join(server, "traefik.yml"))).toBe(false);
    expect(readDockerLog().filter((line) => !CLEANUP_CALL.test(line)).at(-1)).toBe("compose --env-file .env.prod --file docker-compose.yml up --detach --wait --remove-orphans app");

    writeFileSync(join(checkout, "docker/prod/docker-compose.yml"), `${readFileSync(join(checkout, "docker/prod/docker-compose.yml"), "utf8")}# v2\n`);
    const second = deploy("v2", packArchive());
    expect(second.status).toBe(0);
    expect(readLines(second.stdout, "step")).toEqual([
      "step|archive|ok",
      "step|files|ok",
      "step|settings|ok",
      "step|pull|ok",
      "step|switch|ok",
      "step|tag|ok",
      "step|cron|ok",
      ...deployCleanupSteps("v2 and v1"),
    ]);
    expect(readDockerLog().filter((line) => line.includes("traefik"))).toEqual([]);
  });
});

describe("deploy.sh with a database counts the tables of the deploy.json the release shipped", () => {
  const WITH_DATABASE: AppFacts = { ...NO_DATABASE, hasDatabase: true };
  const DATABASE_ENV = "POSTGRES_PASSWORD='pw'\nSOFTURE_MIGRATOR_PASSWORD='m'\nSOFTURE_APP_PASSWORD='a'\n";

  function setUp(tables: string[]): void {
    writeCheckout({ facts: WITH_DATABASE, tables, envProd: DATABASE_ENV });
    write(join(server, "deploy.sh"), readFileSync(join(checkout, "docker/server/deploy.sh"), "utf8"), 0o755);
  }

  function readRowCountCalls(): string[] {
    const calls = existsSync(npxLog) ? readFileSync(npxLog, "utf8").trim().split("\n") : [];
    return calls.filter((line) => line.includes(" row-counts "));
  }

  function setDeployJson(edit: (config: Record<string, unknown>) => Record<string, unknown>): void {
    const path = join(checkout, "deploy.json");
    writeFileSync(path, JSON.stringify(edit(JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>)));
  }

  it("counts before and compares after the switch on a later release, with the release's own deploy.json", () => {
    setUp(["users", "billing.subscriptions"]);
    const first = deploy("v1", packArchive());
    expect(first.stderr).toBe("");
    expect(first.status).toBe(0);
    // The first release has no rows to lose (and no tables yet).
    expect(readRowCountCalls()).toEqual([]);

    rmSync(dockerLog);
    const second = deploy("v2", packArchive());
    expect(second.stderr).toBe("");
    expect(second.status).toBe(0);
    const config = join(server, "releases/v2/deploy.json");
    expect(readRowCountCalls()).toEqual([
      expect.stringMatching(new RegExp(`^--yes --ignore-scripts @softure-ai/deploy@9\\.9\\.9 row-counts --config=${config} --out=\\S+/counts-before\\.json$`)) as unknown,
      expect.stringMatching(new RegExp(`^--yes --ignore-scripts @softure-ai/deploy@9\\.9\\.9 row-counts --config=${config} --compare=\\S+/counts-before\\.json --out=\\S+/counts-after\\.json$`)) as unknown,
    ]);
    expect(readDockerLog()).toContain("compose --env-file .env.prod --file docker-compose.yml up --detach --wait --remove-orphans traefik app");
  });

  it("puts the backup file and the counts before and after on its step lines for the release report", () => {
    setUp(["users", "billing.subscriptions"]);
    expect(deploy("v1", packArchive()).status).toBe(0);
    const second = deploy("v2", packArchive());
    expect(second.status).toBe(0);
    const steps = second.stdout.split("\n").filter((line) => /^step\|(backup|row-counts)/.test(line));
    expect(steps).toEqual([
      "step|backup|ok|db-20261006-120000.dump",
      "step|row-counts-before|ok|users=3,billing.subscriptions=2",
      "step|row-counts-after|ok|users=3,billing.subscriptions=2",
    ]);
    expect(deploy("v3", packArchive(), { COUNTS_JSON: "{}" }).stdout).toContain("step|row-counts-before|ok\n");
  });

  it("skips the comparison when the shipped deploy.json lists no tables", () => {
    setUp([]);
    expect(deploy("v1", packArchive()).status).toBe(0);
    const result = deploy("v2", packArchive());
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(readRowCountCalls()).toEqual([]);
  });

  it("skips the comparison when the release ships no deploy.json, even if an older one is installed", () => {
    setUp(["users"]);
    expect(deploy("v1", packArchive()).status).toBe(0);
    expect(pack({ DEPLOY_CONFIG: "" }).status).toBe(0);
    const result = deploy("v2", readFileSync(join(checkout, "release.tar.gz")));
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(existsSync(join(server, "deploy.json"))).toBe(true);
    expect(readRowCountCalls()).toEqual([]);
  });

  it("takes a table added to deploy.json with the release that ships it", () => {
    setUp(["users"]);
    expect(deploy("v1", packArchive()).status).toBe(0);
    setDeployJson((config) => ({ ...config, database: { rowCountTables: ["users", "orders"] } }));
    expect(deploy("v2", packArchive()).status).toBe(0);
    expect(JSON.parse(readFileSync(join(server, "releases/v2/deploy.json"), "utf8"))).toMatchObject({
      database: { rowCountTables: ["users", "orders"] },
    });
    expect(readRowCountCalls()).toHaveLength(2);
  });

  it("stops before the switch when the shipped deploy.json cannot be read", () => {
    setUp(["users"]);
    expect(deploy("v1", packArchive()).status).toBe(0);
    rmSync(dockerLog);
    writeFileSync(join(checkout, "deploy.json"), "{ not json");
    const result = deploy("v2", packArchive());
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("result|failed|settings|cannot read the release's deploy.json, or it is not valid; nothing was restarted.");
    expect(result.stderr).toContain("server-settings: cannot read");
    expect(result.stderr).toContain("deploy: the previous release is v1; redeploy it to roll back.");
    expect(readDockerLog().filter((line) => line.includes("traefik app"))).toEqual([]);
    expect(readRowCountCalls()).toEqual([]);
  });
});

describe("deploy.sh with a database on a host without Node", () => {
  const WITH_DATABASE: AppFacts = { ...NO_DATABASE, hasDatabase: true };
  const DATABASE_ENV = "POSTGRES_PASSWORD='pw'\nSOFTURE_MIGRATOR_PASSWORD='m'\nSOFTURE_APP_PASSWORD='a'\n";
  // No /usr/local/bin or the Node folder: bash, tar and the coreutils only, the docker stub and no npx.
  const HOST_PATH = "/usr/bin:/bin";
  let toolsBin: string;

  beforeEach(() => {
    writeCheckout({ facts: WITH_DATABASE, tables: ["users"], envProd: DATABASE_ENV });
    write(join(server, "deploy.sh"), readFileSync(join(checkout, "docker/server/deploy.sh"), "utf8"), 0o755);
    rmSync(join(stubBin, "npx"));
    toolsBin = join(root, "tools-bin");
    write(join(toolsBin, "softure-deploy"), STUB_NPX, 0o755);
    symlinkSync(process.execPath, join(toolsBin, "node"));
  });

  function deployWithoutNode(tag: string): BashResult {
    return deploy(tag, packArchive(), { PATH: `${stubBin}:${HOST_PATH}`, TOOLS_BIN: toolsBin });
  }

  it("builds the helper image once and runs every database step in it", () => {
    expect(spawnSync("bash", ["-c", "command -v node npx"], { env: { PATH: `${stubBin}:${HOST_PATH}` } }).status).not.toBe(0);
    const first = deployWithoutNode("v1");
    expect(first.stderr).toBe("");
    expect(first.status).toBe(0);
    const second = deployWithoutNode("v2");
    expect(second.stderr).toBe("");
    expect(second.status).toBe(0);
    expect(second.stdout).toMatch(/^step\|row-counts-after\|ok\|users=3,billing\.subscriptions=2$/m);

    const docker = readDockerLog();
    expect(docker.filter((line) => line.startsWith("build "))).toEqual(["build --tag softure-deploy-tools-acme-app:9.9.9-pg16 -"]);
    // The Postgres image of the compose file's major carries its client tools; Node comes from node:22-alpine (#1673);
    // both pinned to a version and digest (#1732).
    expect(readFileSync(`${dockerLog}.tools-image`, "utf8")).toBe(
      [
        `FROM ${IMAGE_PINS.postgresAlpine["16"] ?? ""}`,
        "ENTRYPOINT []",
        `COPY --from=${IMAGE_PINS.node} /usr/local/bin/node /usr/local/bin/node`,
        `COPY --from=${IMAGE_PINS.node} /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm`,
        "RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm && node --version && npm install --global --ignore-scripts --no-audit --no-fund @softure-ai/deploy@9.9.9 @softure-ai/backup@0.1.0 # softure-deploy-tools-acme-app",
        "",
      ].join("\n"),
    );
    const runs = docker.filter((line) => line.startsWith("run "));
    expect(runs.every((line) => line.includes(` --network host --user ${String(process.getuid?.())}:`) && line.includes(`--volume ${server}:${server}`))).toBe(true);
    const commands = readFileSync(npxLog, "utf8").trim().split("\n").map((line) => line.split(" ")[0]);
    expect(commands).toEqual(["server-settings", "backup", "schema-guard", "server-settings", "backup", "schema-guard", "row-counts", "row-counts"]);
    expect(runs.filter((line) => line.includes(" node -e "))).toHaveLength(4);
  });

  it("runs the off-site copy in the helper image and hands it the settings by name only (issue #1210)", () => {
    const secret = "wJalrXUtnFEMI-secret-key";
    writeCheckout({
      facts: WITH_DATABASE,
      tables: ["users"],
      envProd: `${DATABASE_ENV}BACKUP_S3_BUCKET='acme-backups'\nBACKUP_S3_SECRET_ACCESS_KEY='${secret}'\nBACKUP_AGE_RECIPIENT='age1recipient'\n`,
    });
    write(join(server, "deploy.sh"), readFileSync(join(checkout, "docker/server/deploy.sh"), "utf8"), 0o755);
    write(join(toolsBin, "softure-backup"), STUB_NPX, 0o755);
    expect(deployWithoutNode("v1").status).toBe(0);
    const result = runServer("maintain", "", { PATH: `${stubBin}:${HOST_PATH}`, TOOLS_BIN: toolsBin });
    expect(result.status).toBe(0);
    expect(readLines(result.stdout, "step")).toContain("step|offsite-backup|ok|2 object(s), 3072 bytes in 0.5 s");
    const upload = readDockerLog().find((line) => line.startsWith("run ") && line.includes(" softure-backup upload "));
    expect(upload).toContain(" --env BACKUP_S3_BUCKET --env BACKUP_S3_PREFIX --env BACKUP_S3_ACCESS_KEY_ID --env BACKUP_S3_SECRET_ACCESS_KEY ");
    expect(upload).not.toContain(secret);
    expect(readFileSync(`${npxLog}.env`, "utf8")).toBe(`acme-backups|${secret}|age1recipient\n`);
  });

  it("builds the helper image again and retries once when docker cannot start it (issue #1852)", () => {
    expect(deployWithoutNode("v1").status).toBe(0);
    rmSync(dockerLog);
    const result = runServer("maintain", "", { PATH: `${stubBin}:${HOST_PATH}`, TOOLS_BIN: toolsBin, FAIL_TOOLS_RUN_ONCE: "1" });
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe("result|ok");
    expect(result.status).toBe(0);
    expect(result.stderr).toBe(
      "deploy: docker could not start the helper image softure-deploy-tools-acme-app:9.9.9-pg16 (exit 125); building it if it is missing and trying once more.\n",
    );
    const docker = readDockerLog();
    expect(docker.filter((line) => line.startsWith("build "))).toEqual(["build --tag softure-deploy-tools-acme-app:9.9.9-pg16 -"]);
    const runs = docker.filter((line) => line.startsWith("run "));
    expect(runs[1]).toBe(runs[0]);
  });

  it("does not retry when the command itself fails (issue #1852)", () => {
    expect(deployWithoutNode("v1").status).toBe(0);
    rmSync(dockerLog);
    write(join(toolsBin, "softure-deploy"), "#!/usr/bin/env bash\nexit 3\n", 0o755);
    const result = runServer("maintain", "", { PATH: `${stubBin}:${HOST_PATH}`, TOOLS_BIN: toolsBin });
    expect(result.status).toBe(1);
    expect(result.stderr).not.toContain("exit 125");
    expect(readDockerLog().filter((line) => line.startsWith("build "))).toEqual([]);
  });

  const BUILD_ERROR = "ERROR: unable to select packages:\n  postgresql16-client (no such package)";

  it("stops before anything restarts when the helper image cannot be built, naming the build and its output (#1673)", () => {
    const result = deploy("v1", packArchive(), { PATH: `${stubBin}:${HOST_PATH}`, TOOLS_BIN: toolsBin, FAIL_BUILD_OUTPUT: BUILD_ERROR });
    expect(result.status).toBe(1);
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe(
      "result|failed|tools-image|cannot build the helper image softure-deploy-tools-acme-app:9.9.9-pg16 (its output is above); nothing was restarted.",
    );
    expect(result.stderr).toContain(`${BUILD_ERROR}\ndeploy: cannot build the helper image softure-deploy-tools-acme-app:9.9.9-pg16.\n`);
    expect(existsSync(npxLog) ? readFileSync(npxLog, "utf8") : "").toBe("");
    expect(readDockerLog().filter((line) => line.includes("traefik app"))).toEqual([]);
  });

  it("names the helper image build when maintain cannot build it (#1673)", () => {
    expect(deployWithoutNode("v1").status).toBe(0);
    rmSync(`${dockerLog}.tools-image`);
    const result = runServer("maintain", "", { PATH: `${stubBin}:${HOST_PATH}`, TOOLS_BIN: toolsBin, FAIL_BUILD_OUTPUT: BUILD_ERROR });
    expect(result.status).toBe(1);
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe(
      "result|failed|tools-image|cannot build the helper image softure-deploy-tools-acme-app:9.9.9-pg16 (its output is above); nothing was run.",
    );
    expect(result.stderr).toContain(BUILD_ERROR);
  });
});

describe("deploy.sh runs the hooks of the release's deploy.json", () => {
  // A host script the release ships in docker/prod/hooks/: it records what it saw and prints a line deploy.sh must keep
  // off stdout; HOOK_EXIT makes it fail.
  const CHECK_SCRIPT = `printf 'tag=%s image=%s previous=%s cwd=%s\\n' "$TAG" "$IMAGE" "$PREVIOUS_TAG" "$PWD" >> "$HOOK_LOG"
echo "result|ok"
exit "\${HOOK_EXIT:-0}"
`;

  function setHooks(hooks: Record<string, unknown>): void {
    const path = join(checkout, "deploy.json");
    writeFileSync(path, JSON.stringify({ ...(JSON.parse(readFileSync(path, "utf8")) as object), hooks }));
  }

  const HOOKS = {
    "pre-migrate": [{ name: "check-env", run: ["bash", "hooks/check.sh"] }],
    "post-up": [{ name: "publish", compose: ["exec", "-T", "app", "node", "publish.mjs", "--commit"] }],
    maintain: [
      { name: "daily-report", run: ["bash", "hooks/check.sh"] },
      { name: "purge", schedule: "*/15 * * * *", compose: ["exec", "-T", "app", "node", "purge.mjs"] },
    ],
  };

  let hookLog: string;

  beforeEach(() => {
    hookLog = join(root, "hook.log");
    write(join(checkout, "docker/prod/hooks/check.sh"), CHECK_SCRIPT);
    setHooks(HOOKS);
  });

  function deployWithHooks(tag: string, env: Record<string, string> = {}): BashResult {
    return deploy(tag, packArchive(), { HOOK_LOG: hookLog, ...env });
  }

  it("runs pre-migrate before the switch and post-up once the release is live, with their output on stderr", () => {
    expect(deployWithHooks("v1").status).toBe(0);
    const result = deployWithHooks("v2");
    expect(result.status).toBe(0);
    expect(readLines(result.stdout, "step")).toEqual([
      "step|archive|ok",
      "step|files|ok",
      "step|settings|ok",
      "step|pull|ok",
      "step|check-env|ok",
      "step|switch|ok",
      "step|tag|ok",
      "step|cron|ok",
      "step|publish|ok",
      ...deployCleanupSteps("v2 and v1"),
    ]);
    // A hook's own output never counts as the release's result line.
    expect(readLines(result.stdout, "result")).toEqual(["result|ok"]);
    // The stub's own exec output comes from the post-up hook, so it lands on stderr too.
    expect(result.stderr).toBe("result|ok\nexec: done\n");
    expect(readFileSync(hookLog, "utf8").trim().split("\n")).toEqual([
      `tag=v1 image=ghcr.io/acme/app previous= cwd=${server}`,
      `tag=v2 image=ghcr.io/acme/app previous=v1 cwd=${server}`,
    ]);
    expect(readDockerLog()).toContain("compose --env-file .env.prod --file docker-compose.yml exec -T app node publish.mjs --commit");
  });

  it("keeps a hook that reads stdin from swallowing the hooks after it", () => {
    setHooks({
      "pre-migrate": [
        { name: "drain", run: ["bash", "-c", "cat > /dev/null"] },
        { name: "check-env", run: ["bash", "hooks/check.sh"] },
      ],
    });
    const result = deployWithHooks("v1");
    expect(result.status, result.stdout).toBe(0);
    expect(readLines(result.stdout, "step")).toContain("step|drain|ok");
    expect(readLines(result.stdout, "step")).toContain("step|check-env|ok");
  });

  it("gives a scheduled maintain hook its own crontab line and runs only it on maintain <hook>", () => {
    expect(deployWithHooks("v1").status).toBe(0);
    expect(readFileSync(crontabFile, "utf8").split("\n").filter((line) => line !== "")).toEqual([
      `17 3 * * * PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin SSH_ORIGINAL_COMMAND=maintain ${server}/deploy.sh 2>&1 | logger -t acme-app-maintain # softure-deploy:acme-app`,
      `*/15 * * * * PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin SSH_ORIGINAL_COMMAND='maintain purge' ${server}/deploy.sh 2>&1 | logger -t acme-app-purge # softure-deploy:acme-app`,
    ]);
    rmSync(dockerLog);
    rmSync(hookLog);
    const scheduled = runServer("maintain purge", "", { HOOK_LOG: hookLog });
    expect(scheduled.status).toBe(0);
    expect(scheduled.stdout).toBe("step|settings|ok\nstep|purge|ok\nresult|ok\n");
    expect(readDockerLog()).toEqual(["compose --env-file .env.prod --file docker-compose.yml exec -T app node purge.mjs"]);
    expect(existsSync(hookLog)).toBe(false);

    const daily = runServer("maintain", "", { HOOK_LOG: hookLog });
    expect(daily.status).toBe(0);
    expect(readLines(daily.stdout, "step")).toEqual(["step|settings|ok", ...QUIET_CLEANUP_STEPS, "step|daily-report|ok"]);
    expect(readFileSync(hookLog, "utf8")).toBe(`tag=v1 image=ghcr.io/acme/app previous=v1 cwd=${server}\n`);
  });

  it("refuses maintain of a hook the installed deploy.json does not schedule, and a name that is not one", () => {
    expect(deployWithHooks("v1").status).toBe(0);
    const unknown = runServer("maintain daily-report", "");
    expect(unknown.status).toBe(1);
    expect(unknown.stdout).toContain("result|failed|settings|deploy.json has no scheduled maintain hook daily-report.");
    const invalid = runServer("maintain ../x", "");
    expect(invalid.status).toBe(2);
    expect(invalid.stderr).toBe("deploy: the hook name is not a lower-case word of letters, digits and -.\n");
  });

  it("puts the previous files back when a pre-migrate hook fails", () => {
    expect(deployWithHooks("v1").status).toBe(0);
    rmSync(dockerLog);
    writeFileSync(join(checkout, ".env.prod"), "AUTH_SECRET='new'\n");
    const result = deployWithHooks("v2", { HOOK_EXIT: "3" });
    expect(result.status).toBe(1);
    expect(result.stdout.trimEnd().split("\n").slice(-2)).toEqual([
      "step|restore|ok",
      "result|failed|check-env|the hook check-env failed with exit status 3.",
    ]);
    expect(readFileSync(join(server, ".env.prod"), "utf8")).toBe(`${ENV_PROD}TAG=v1\n`);
    expect(readDockerLog().filter((line) => line.includes(" up "))).toEqual([]);
  });

  it("fails the release on a failing post-up hook with the tag recorded and nothing rolled back", () => {
    expect(deployWithHooks("v1").status).toBe(0);
    const result = deployWithHooks("v2", { FAIL_DOCKER_ON: "publish.mjs" });
    expect(result.status).toBe(1);
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe("result|failed|publish|the hook publish failed with exit status 1.");
    expect(result.stdout).not.toContain("step|restore");
    expect(readFileSync(join(server, ".deployed-tag"), "utf8")).toBe("v2\n");
  });

  it("stops at the settings step, files restored, when a hook takes a name of deploy.sh's own steps", () => {
    expect(deployWithHooks("v1").status).toBe(0);
    setHooks({ "post-up": [{ name: "switch", run: ["true"] }] });
    const result = deployWithHooks("v2");
    expect(result.status).toBe(1);
    expect(result.stdout.trimEnd().split("\n").slice(-2)).toEqual([
      "step|restore|ok",
      "result|failed|settings|cannot read the release's deploy.json, or it is not valid; nothing was restarted.",
    ]);
    expect(result.stderr).toContain("hooks.post-up.0");
  });

  it("does not need the CLI when a release without a database ships no hooks", () => {
    const path = join(checkout, "deploy.json");
    const config = JSON.parse(readFileSync(path, "utf8")) as { hooks?: unknown; releases?: unknown };
    delete config.hooks;
    delete config.releases;
    writeFileSync(path, JSON.stringify(config));
    expect(deployWithHooks("v1").status).toBe(0);
    expect(existsSync(npxLog)).toBe(false);
  });
});

describe("deploy.sh with a worker image and a data volume (issue #948)", () => {
  const WORKER_APP: AppFacts = { ...NO_DATABASE, hasDatabase: true, hasJobs: true, jobsVersion: "0.1.6" };
  const DATABASE_ENV = "POSTGRES_PASSWORD='pw'\nSOFTURE_MIGRATOR_PASSWORD='m'\nSOFTURE_APP_PASSWORD='a'\n";

  // The listed folders exist in the data volume unless `existing` names which ones do.
  function setUp(answers: Partial<InitAnswers>, backupPaths?: string[], existing: string[] | undefined = backupPaths): void {
    writeCheckout({ facts: WORKER_APP, envProd: DATABASE_ENV, answers });
    rmSync(join(root, "data-volume"), { recursive: true, force: true });
    mkdirSync(join(root, "data-volume"), { recursive: true });
    for (const folder of existing ?? []) mkdirSync(join(root, "data-volume", folder), { recursive: true });
    if (backupPaths !== undefined) {
      const path = join(checkout, "deploy.json");
      const config = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
      writeFileSync(path, JSON.stringify({ ...config, data: { backupPaths } }));
    }
    write(join(server, "deploy.sh"), readFileSync(join(checkout, "docker/server/deploy.sh"), "utf8"), 0o755);
  }

  function listDataBackups(): string[] {
    return readdirSync(join(server, "backups")).filter((name) => name.startsWith("data-") || name.startsWith(".incoming")).sort();
  }

  it("pulls the worker image with the app's, through the release's registry login too, and starts the worker", () => {
    setUp({ workerDockerfile: "docker/worker.Dockerfile" });
    const result = deploy("v1", packArchive());
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    const log = readDockerLog();
    expect(log).toContain("pull --quiet ghcr.io/acme/app:v1");
    expect(log).toContain("pull --quiet ghcr.io/acme/app-worker:v1");
    expect(log.indexOf("pull --quiet ghcr.io/acme/app-worker:v1")).toBe(log.indexOf("pull --quiet ghcr.io/acme/app:v1") + 1);
    expect(log).toContain("compose --env-file .env.prod --file docker-compose.yml up --detach --wait --remove-orphans traefik app worker");
    expect(readFileSync(join(server, "docker-compose.yml"), "utf8")).toContain("image: ghcr.io/acme/app-worker:${TAG}");
  });

  it("removes the worker image's tags without a release folder in maintain, like the app's", () => {
    setUp({ workerDockerfile: "docker/worker.Dockerfile" });
    expect(deploy("v1", packArchive()).status).toBe(0);
    rmSync(dockerLog);
    const images = ["ghcr.io/acme/app:v0", "ghcr.io/acme/app:v1", "ghcr.io/acme/app-worker:v0", "ghcr.io/acme/app-worker:v1"];
    const result = runServer("maintain", "", { DOCKER_IMAGES: images.join("\n") });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("step|images|ok|removed 2, about 2000 bytes\n");
    expect(readDockerLog()).toEqual(
      expect.arrayContaining([
        "image ls ghcr.io/acme/app --format {{.Tag}}",
        "image rm ghcr.io/acme/app:v0",
        "image ls ghcr.io/acme/app-worker --format {{.Tag}}",
        "image rm ghcr.io/acme/app-worker:v0",
      ]),
    );
  });

  it("archives the listed folders of the data volume after the database backup, with the newest seven kept", () => {
    setUp({ dataVolume: "/app/data" }, ["cache/paid", "exports"]);
    mkdirSync(join(server, "backups"), { recursive: true });
    for (let day = 1; day <= 8; day += 1) writeFileSync(join(server, "backups", `data-202610${String(day).padStart(2, "0")}-030000.tar.gz`), "old");
    const result = deploy("v1", packArchive());
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    const steps = readLines(result.stdout, "step");
    const archive = steps.find((line) => line.startsWith("step|backup-data|ok|"))?.split("|")[3] ?? "";
    expect(archive).toMatch(/^data-[0-9]{8}-[0-9]{6}\.tar\.gz$/);
    expect(steps.indexOf(`step|backup-data|ok|${archive}`)).toBe(steps.indexOf("step|backup|ok|db-20261006-120000.dump") + 1);
    expect(readFileSync(join(server, "backups", archive), "utf8")).toBe("TAR-stub");
    expect(statSync(join(server, "backups", archive)).mode & 0o777).toBe(0o600);
    expect(readDockerLog()).toContain(
      "compose --env-file .env.prod --file docker-compose.yml run --rm --no-deps -T --label traefik.enable=false --entrypoint tar app -czf - -C /app/data ./cache/paid ./exports",
    );
    const kept = listDataBackups();
    expect(kept).toHaveLength(7);
    expect(kept).toContain(archive);
    expect(kept).not.toContain("data-20261001-030000.tar.gz");
    expect(kept).not.toContain("data-20261002-030000.tar.gz");
  });

  it("archives them in maintain too, and writes no archive without backupPaths", () => {
    setUp({ dataVolume: "/app/data" }, ["cache/paid"]);
    expect(deploy("v1", packArchive()).status).toBe(0);
    const result = runServer("maintain", "");
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/step\|backup\|ok\|db-20261006-120000\.dump\nstep\|backup-data\|ok\|data-[0-9-]+\.tar\.gz\nstep\|offsite-backup\|ok\|not configured\nstep\|verify-backup/);

    setUp({ dataVolume: "/app/data" });
    rmSync(join(server, "backups"), { recursive: true, force: true });
    const plain = deploy("v2", packArchive());
    expect(plain.status).toBe(0);
    expect(plain.stdout).not.toContain("backup-data");
    expect(readDockerLog().filter((line) => line.includes("--entrypoint tar"))).toHaveLength(2);
  });

  it("passes the first release on an empty volume, skipping the folders that do not exist yet (issue #1001)", () => {
    setUp({ dataVolume: "/app/data" }, ["reels/cache", "exports"], []);
    const result = deploy("v1", packArchive());
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    const steps = readLines(result.stdout, "step");
    expect(steps.indexOf("step|backup-data|ok|skipped reels/cache exports")).toBe(steps.indexOf("step|backup|ok|db-20261006-120000.dump") + 1);
    expect(readLines(result.stdout, "result")).toEqual(["result|ok"]);
    expect(readDockerLog().filter((line) => line.includes("--entrypoint tar"))).toEqual([]);
    expect(existsSync(join(server, "backups")) ? listDataBackups() : []).toEqual([]);
  });

  it("archives only the listed folders that exist and names the skipped ones in the step line", () => {
    setUp({ dataVolume: "/app/data" }, ["reels/cache", "exports"], ["exports"]);
    const result = deploy("v1", packArchive());
    expect(result.status).toBe(0);
    const line = readLines(result.stdout, "step").find((step) => step.startsWith("step|backup-data|ok|")) ?? "";
    expect(line).toMatch(/^step\|backup-data\|ok\|data-[0-9]{8}-[0-9]{6}\.tar\.gz \(skipped reels\/cache\)$/);
    expect(readDockerLog()).toContain(
      "compose --env-file .env.prod --file docker-compose.yml run --rm --no-deps -T --label traefik.enable=false --entrypoint tar app -czf - -C /app/data ./exports",
    );
    expect(listDataBackups()).toHaveLength(1);
  });

  it("skips only a path that does not exist: a file at a listed path still goes to tar", () => {
    setUp({ dataVolume: "/app/data" }, ["exports"], []);
    writeFileSync(join(root, "data-volume", "exports"), "not a folder");
    const result = deploy("v1", packArchive());
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/step\|backup-data\|ok\|data-[0-9-]+\.tar\.gz\n/);
  });

  it("stops the release when listing the data folders fails", () => {
    setUp({ dataVolume: "/app/data" }, ["cache/paid"]);
    const result = deploy("v1", packArchive(), { FAIL_DOCKER_ON: "--entrypoint sh" });
    expect(result.status).toBe(1);
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe("result|failed|backup-data|listing the data folders failed.");
    expect(readDockerLog().filter((line) => line.includes(" up --detach --wait --remove-orphans"))).toEqual([]);
  });

  it("stops the release before anything restarts when tar fails, and keeps no partial archive", () => {
    setUp({ dataVolume: "/app/data" }, ["cache/paid"]);
    const result = deploy("v1", packArchive(), { FAIL_DOCKER_ON: "--entrypoint tar" });
    expect(result.status).toBe(1);
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe("result|failed|backup-data|the backup of the data folders failed.");
    expect(listDataBackups()).toEqual([]);
    expect(readDockerLog().filter((line) => line.includes(" up --detach --wait --remove-orphans"))).toEqual([]);
  });
});

describe("deploy.sh with database.access compose-exec", () => {
  const WITH_DATABASE: AppFacts = { ...NO_DATABASE, hasDatabase: true };
  // No POSTGRES_PASSWORD: compose-exec runs as the service's own user over its socket.
  const DATABASE_ENV = "POSTGRES_USER='appuser'\nPOSTGRES_DB='app_db'\nSOFTURE_MIGRATOR_PASSWORD='m'\nSOFTURE_APP_PASSWORD='a'\n";

  beforeEach(() => {
    writeCheckout({ facts: WITH_DATABASE, tables: ["users"], envProd: DATABASE_ENV });
    write(join(server, "deploy.sh"), readFileSync(join(checkout, "docker/server/deploy.sh"), "utf8"), 0o755);
    const path = join(checkout, "deploy.json");
    const config = JSON.parse(readFileSync(path, "utf8")) as { database: object };
    config.database = {
      ...config.database,
      access: "compose-exec",
      appMigrations: { journal: "/app/drizzle/meta/_journal.json" },
      excludeTableData: ["security.rate_limits"],
    };
    writeFileSync(path, JSON.stringify(config));
  });

  function readNpxCalls(): string[] {
    return readFileSync(npxLog, "utf8").trim().split("\n").map((line) => line.replace(/^--yes --ignore-scripts @softure-ai\/deploy@9\.9\.9 /, ""));
  }

  it("dumps, guards and counts through the postgres service as POSTGRES_USER on POSTGRES_DB", () => {
    expect(deploy("v1", packArchive()).status).toBe(0);
    rmSync(dockerLog);
    rmSync(npxLog);
    const result = deploy("v2", packArchive());
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(readLines(result.stdout, "step")).toContain("step|backup|ok|db-20261006-120000.dump");
    expect(readLines(result.stdout, "step")).toContain("step|row-counts-after|ok|users=3,billing.subscriptions=2");

    const compose = "compose --env-file .env.prod --file docker-compose.yml";
    const docker = readDockerLog();
    expect(docker).toContain(
      `${compose} exec -T postgres pg_dump --format=custom --no-password -U appuser -d app_db --exclude-table-data=security.rate_limits`,
    );
    expect(docker.filter((line) => line.startsWith(`${compose} exec -T postgres psql -X -q -v ON_ERROR_STOP=1 -At -U appuser -d app_db -c SELECT `))).toHaveLength(4);
    expect(docker.some((line) => /^cp c0ffee:\/app\/drizzle\/meta\/_journal\.json \S+\/app-journal\.json$/.test(line))).toBe(true);

    const calls = readNpxCalls();
    const work = /--migrations-dir=(\S+)\/migrations/.exec(calls.find((call) => call.startsWith("schema-guard --stdin")) ?? "")?.[1] ?? "";
    const config = `${server}/releases/v2/deploy.json`;
    expect(calls).toEqual([
      `server-settings --config=${config} --out-dir=${work}/settings`,
      "derived-tables --print-query",
      "derived-tables --stdin",
      `backup --stdin --dir=${server}/backups --prefix=db --keep=7 --max-age-days=30`,
      "schema-guard --print-query --app-ledger=drizzle.__drizzle_migrations",
      `schema-guard --stdin --migrations-dir=${work}/migrations --app-journal=${work}/app-journal.json --app-ledger=drizzle.__drizzle_migrations`,
      `row-counts --print-query --config=${config}`,
      `row-counts --stdin --config=${config} --out=${work}/counts-before.json`,
      `row-counts --print-query --config=${config}`,
      `row-counts --stdin --config=${config} --compare=${work}/counts-before.json --out=${work}/counts-after.json`,
    ]);
    expect(readdirSync(join(server, "backups"))).toEqual([]);
  });

  it("leaves out the rows of the tables the database marks as derived, next to excludeTableData (issue #2053)", () => {
    expect(deploy("v1", packArchive()).status).toBe(0);
    rmSync(dockerLog);
    const result = deploy("v2", packArchive(), { DERIVED_TABLES: "jobs.derived_results,jobs.result_readers" });
    expect(result.status).toBe(0);
    expect(readDockerLog()).toContain(
      "compose --env-file .env.prod --file docker-compose.yml exec -T postgres pg_dump --format=custom --no-password -U appuser -d app_db " +
        "--exclude-table-data=security.rate_limits --exclude-table-data=jobs.derived_results --exclude-table-data=jobs.result_readers",
    );
  });

  it("stops at the backup when the derived tables cannot be read, before pg_dump runs", () => {
    expect(deploy("v1", packArchive()).status).toBe(0);
    rmSync(dockerLog);
    const result = deploy("v2", packArchive(), { FAIL_NPX_ON: "derived-tables --stdin" });
    expect(result.status).toBe(1);
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe("result|failed|backup|the backup failed; nothing was restarted.");
    expect(readDockerLog().filter((line) => line.includes(" pg_dump "))).toEqual([]);
  });

  it("stops at the backup when pg_dump fails, keeping no partial dump and calling no CLI to keep one", () => {
    expect(deploy("v1", packArchive()).status).toBe(0);
    rmSync(npxLog);
    const result = deploy("v2", packArchive(), { FAIL_DOCKER_ON: "pg_dump" });
    expect(result.status).toBe(1);
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe("result|failed|backup|the backup failed; nothing was restarted.");
    expect(readNpxCalls().filter((call) => call.startsWith("backup"))).toEqual([]);
    expect(readdirSync(join(server, "backups"))).toEqual([]);
  });

  it("stops at the schema step when the image has no app journal", () => {
    const result = deploy("v1", packArchive(), { FAIL_DOCKER_ON: "cp c0ffee:/app/drizzle" });
    expect(result.status).toBe(1);
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe(
      "result|failed|schema|the image v1 has no /app/drizzle/meta/_journal.json (database.appMigrations.journal); nothing was restarted.",
    );
  });
});

describe("deploy.sh refuses a release archive", () => {
  function expectRefused(result: BashResult, message: string): void {
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(message);
    expectNothingInstalled();
  }

  it("when nothing arrives on stdin", () => {
    expectRefused(deploy("v1", ""), "deploy: no release archive arrived on stdin.");
  });

  it("when stdin is not an archive", () => {
    expectRefused(deploy("v1", ENV_PROD), "deploy: the release archive cannot be read.");
  });

  it("with a symlink in it", () => {
    const dir = join(root, "evil");
    write(join(dir, ".env.prod"), ENV_PROD);
    symlinkSync("/etc/passwd", join(dir, "traefik.yml"));
    expectRefused(deploy("v1", tarDirectory(dir, ["."])), "deploy: the release archive holds something other than files and folders.");
  });

  it("with a member outside the release folder", () => {
    const dir = join(root, "evil", "inner");
    write(join(dir, ".env.prod"), ENV_PROD);
    write(join(root, "evil", "escape"), "x");
    expectRefused(deploy("v1", tarDirectory(dir, ["./.env.prod", "../escape"], ["-P"])), "deploy: the release archive holds a path that is not allowed: ../escape");
  });

  it("without .env.prod", () => {
    const dir = join(root, "partial");
    write(join(dir, "docker-compose.yml"), "services: {}\n");
    write(join(dir, "deploy.sh"), "#!/usr/bin/env bash\n");
    expectRefused(deploy("v1", tarDirectory(dir, ["."])), "deploy: the release archive has no .env.prod.");
  });

  it("that carries a name the server keeps for itself", () => {
    const dir = join(root, "reserved");
    write(join(dir, ".env.prod"), ENV_PROD);
    write(join(dir, "deploy.sh"), "#!/usr/bin/env bash\n");
    write(join(dir, "docker-compose.yml"), "services: {}\n");
    write(join(dir, ".env.prod.prev"), "AUTH_SECRET='old'\n");
    expectRefused(deploy("v1", tarDirectory(dir, ["."])), "deploy: the release archive holds .env.prod.prev, a name this server keeps for itself.");
  });

  it("when its compose file does not parse", () => {
    expectRefused(deploy("v1", packArchive(), { FAIL_COMPOSE_CONFIG: "1" }), "deploy: the compose file of v1 is not valid; nothing was installed.");
  });
});

describe("the registry token of a release (DF-11)", () => {
  const TOKEN = "ghs_short-lived-token";

  function packWithToken(): Buffer {
    const result = pack({ REGISTRY_TOKEN: TOKEN });
    expect(result.stdout).not.toContain("::error::");
    expect(result.status).toBe(0);
    return readFileSync(join(checkout, "release.tar.gz"));
  }

  function readDockerConfigLog(): string[] {
    const path = join(root, "docker-config.log");
    return existsSync(path) ? readFileSync(path, "utf8").trim().split("\n") : [];
  }

  it("rides in the archive as .registry-token, readable by its owner only", () => {
    const listing = spawnSync("tar", ["-tvzf", "-"], { input: packWithToken(), encoding: "utf8" }).stdout;
    // GNU tar lists the owner as `0/0`, bsdtar (macOS) as `0 0` in two columns after the link count.
    expect(listing).toMatch(/^-rw------- +(0\/0|\d+ +0 +0) .* \.\/\.registry-token$/m);
    expect(pack().status).toBe(0);
    const without = spawnSync("tar", ["-tzf", join(checkout, "release.tar.gz")], { encoding: "utf8" }).stdout;
    expect(without).not.toContain(".registry-token");
  });

  it("logs in and pulls through a throwaway Docker config, and is installed nowhere", () => {
    const result = deploy("v1.2.3", packWithToken());
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(readDockerLog().filter((line) => !CLEANUP_CALL.test(line))).toEqual([
      expect.stringMatching(/ config --quiet$/) as unknown,
      "login ghcr.io --username softure-deploy --password-stdin",
      "pull --quiet ghcr.io/acme/app:v1.2.3",
      "compose --env-file .env.prod --file docker-compose.yml up --detach --wait --remove-orphans traefik app",
    ]);
    expect(readFileSync(join(root, "login-stdin"), "utf8")).toBe(`${TOKEN}\n`);
    const configs = readDockerConfigLog();
    expect(configs.map((line) => line.split(" ")[0])).toEqual(["login", "pull"]);
    const config = configs[0]?.split(" ")[1] ?? "";
    expect(config).toMatch(/\/docker-config$/);
    expect(configs[1]?.split(" ")[1]).toBe(config);
    expect(existsSync(config)).toBe(false);
    expect(existsSync(join(server, ".registry-token"))).toBe(false);
    expect(existsSync(join(server, "releases/v1.2.3/.registry-token"))).toBe(false);
  });

  it("pulls with the host's own login when the release carries none", () => {
    expect(deploy("v1", packArchive()).status).toBe(0);
    expect(readDockerLog().filter((line) => line.startsWith("login"))).toEqual([]);
    expect(readDockerConfigLog()).toEqual([]);
  });

  it("stops the release when the login fails, before anything is pulled", () => {
    const result = deploy("v1", packWithToken(), { FAIL_DOCKER_ON: "login " });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("deploy: cannot log in to ghcr.io with the release's registry token.");
    expect(readDockerLog().filter((line) => line.startsWith("pull"))).toEqual([]);
  });

  it("refuses an empty token with nothing installed", () => {
    const dir = join(root, "empty-token");
    mkdirSync(dir);
    for (const name of ["docker-compose.yml", "traefik.yml"]) {
      write(join(dir, name), readFileSync(join(checkout, "docker/prod", name), "utf8"));
    }
    write(join(dir, "deploy.sh"), "#!/usr/bin/env bash\n");
    write(join(dir, ".env.prod"), ENV_PROD, 0o600);
    write(join(dir, ".registry-token"), "", 0o600);
    const result = deploy("v1", tarDirectory(dir, ["."]));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("deploy: the release archive's .registry-token is empty or not a file.");
    expectNothingInstalled();
  });

  it("is a name the compose folder may not use", () => {
    write(join(checkout, "docker/prod/.registry-token"), "x\n");
    const result = pack();
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain("::error::docker/prod/.registry-token is reserved on the server; rename it.");
  });
});

describe("the pack step of deploy-app.yml refuses the tag's files", () => {
  it("when the compose folder holds a symlink", () => {
    symlinkSync("/etc/passwd", join(checkout, "docker/prod/passwd"));
    const result = pack();
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain("::error::docker/prod holds something other than files and folders: docker/prod/passwd");
  });

  it("when the compose folder holds a name the server reserves", () => {
    write(join(checkout, "docker/prod/deploy.sh"), "#!/usr/bin/env bash\n");
    const result = pack();
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain("::error::docker/prod/deploy.sh is reserved on the server; rename it.");
  });

  it("when the compose folder holds .env.prod.prev, which the server keeps", () => {
    write(join(checkout, "docker/prod/.env.prod.prev"), ENV_PROD);
    const result = pack();
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain("::error::docker/prod/.env.prod.prev is reserved on the server; rename it.");
  });

  it("when the server script or deploy.json is missing from the tag", () => {
    rmSync(join(checkout, "deploy.json"));
    const result = pack();
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain("::error::deploy.json is not a file in the tag.");
  });
});

describe("deploy.sh puts the previous files back when a release fails before the switch", () => {
  function snapshotServer(): Map<string, string> {
    const files = new Map<string, string>();
    for (const name of ["docker-compose.yml", "traefik.yml", "deploy.json", "deploy.sh", ".env.prod", ".deployed-tag"]) {
      files.set(name, readFileSync(join(server, name), "utf8"));
    }
    return files;
  }

  function changeEveryShippedFile(): void {
    for (const path of ["docker/prod/docker-compose.yml", "docker/prod/traefik.yml", "deploy.json", "docker/server/deploy.sh"]) {
      const file = join(checkout, path);
      const text = readFileSync(file, "utf8");
      if (!path.endsWith(".json")) {
        writeFileSync(file, `${text}# v2\n`);
        continue;
      }
      // deploy.json is validated (strict keys), so its change is a different $schema text.
      const config = JSON.parse(text) as { $schema?: string };
      writeFileSync(file, JSON.stringify({ ...config, $schema: `${config.$schema ?? ""}#v2` }));
    }
    write(join(checkout, "docker/prod/extra/added.yml"), "added: true\n");
  }

  it("restores every installed file, keeps the rules' inode and removes what the release added", () => {
    expect(deploy("v1", packArchive()).status).toBe(0);
    const before = snapshotServer();
    const rulesInode = statSync(join(server, "traefik.yml")).ino;
    changeEveryShippedFile();
    writeFileSync(join(checkout, ".env.prod"), "AUTH_SECRET='new'\n");

    const result = deploy("v2", packArchive(), { FAIL_DOCKER_ON: "pull " });
    expect(result.status).toBe(1);
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe("result|failed|pull|cannot pull ghcr.io/acme/app:v2.");
    expect(readLines(result.stdout, "step")).toEqual(["step|archive|ok", "step|files|ok", "step|settings|ok", "step|restore|ok"]);
    expect(result.stderr).toContain("deploy: the previous files and .env.prod are back in place.");
    expect(result.stderr).toContain("deploy: the previous release is v1; redeploy it to roll back.");
    expect(snapshotServer()).toEqual(before);
    expect(readFileSync(join(server, ".env.prod"), "utf8")).toBe(`${ENV_PROD}TAG=v1\n`);
    expect(statSync(join(server, "traefik.yml")).ino).toBe(rulesInode);
    expect(existsSync(join(server, "extra"))).toBe(false);
    expect(existsSync(join(server, ".env.prod.prev"))).toBe(false);
    expect(readDockerLog().filter((line) => line.includes(" up "))).toHaveLength(1);
  });

  it("restores the files when the schema guard refuses the image, with a database", () => {
    writeCheckout({ facts: { ...NO_DATABASE, hasDatabase: true }, envProd: "POSTGRES_PASSWORD='pw'\n" });
    write(join(server, "deploy.sh"), readFileSync(join(checkout, "docker/server/deploy.sh"), "utf8"), 0o755);
    expect(deploy("v1", packArchive()).status).toBe(0);
    const before = snapshotServer();
    changeEveryShippedFile();

    const result = deploy("v2", packArchive(), { FAIL_NPX_ON: " schema-guard " });
    expect(result.status).toBe(1);
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe("result|failed|schema|the schema guard refused v2; nothing was restarted.");
    expect(snapshotServer()).toEqual(before);
    expect(readDockerLog().filter((line) => line.includes("traefik app"))).toHaveLength(1);
  });

  it("restores nothing once the switch started, and keeps the replaced .env.prod as .env.prod.prev", () => {
    expect(deploy("v1", packArchive()).status).toBe(0);
    writeFileSync(join(checkout, ".env.prod"), "AUTH_SECRET='new'\n");
    const result = deploy("v2", packArchive(), { FAIL_DOCKER_ON: "traefik app" });
    expect(result.status).toBe(1);
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe("result|failed|switch|the stack did not become healthy on v2.");
    expect(readLines(result.stdout, "step")).not.toContain("step|restore|ok");
    expect(readFileSync(join(server, ".env.prod"), "utf8")).toBe("AUTH_SECRET='new'\nTAG=v2\n");
    expect(readFileSync(join(server, ".env.prod.prev"), "utf8")).toBe(`${ENV_PROD}TAG=v1\n`);
    expect(statSync(join(server, ".env.prod.prev")).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(server, ".deployed-tag"), "utf8")).toBe("v1\n");
  });

  it("keeps the .env.prod of the release before the last switch as .env.prod.prev", () => {
    expect(deploy("v1", packArchive()).status).toBe(0);
    writeFileSync(join(checkout, ".env.prod"), "AUTH_SECRET='v2'\n");
    expect(deploy("v2", packArchive()).status).toBe(0);
    writeFileSync(join(checkout, ".env.prod"), "AUTH_SECRET='v3'\n");
    expect(deploy("v3", packArchive()).status).toBe(0);
    expect(readFileSync(join(server, ".env.prod.prev"), "utf8")).toBe("AUTH_SECRET='v2'\nTAG=v2\n");
    expect(readFileSync(join(server, ".env.prod"), "utf8")).toBe("AUTH_SECRET='v3'\nTAG=v3\n");
  });

  it("replaces a TAG line the rendered .env.prod already carries", () => {
    writeFileSync(join(checkout, ".env.prod"), "TAG=stale\nAUTH_SECRET='s3cret'\n");
    expect(deploy("v1", packArchive()).status).toBe(0);
    expect(readFileSync(join(server, ".env.prod"), "utf8")).toBe("AUTH_SECRET='s3cret'\nTAG=v1\n");
  });
});

describe("a release runs the deploy.sh it ships (issue #621)", () => {
  const SCRIPT = "docker/server/deploy.sh";
  const SWITCH = "compose --env-file .env.prod --file docker-compose.yml up --detach --wait --remove-orphans";

  // The script of a later release: the same render, but its switch also starts the worker, the case of the issue.
  function shipWorkerInSwitch(edit: (text: string) => string = (text) => text): void {
    const file = join(checkout, SCRIPT);
    const text = readFileSync(file, "utf8").replace("--remove-orphans traefik app", "--remove-orphans traefik app worker");
    writeFileSync(file, edit(text));
  }

  function readSwitchLines(): string[] {
    return readDockerLog().filter((line) => line.startsWith(SWITCH));
  }

  it("hands a release with a changed deploy.sh to that script, which runs it in the app's folder", () => {
    expect(deploy("v1", packArchive()).status).toBe(0);
    rmSync(dockerLog);
    shipWorkerInSwitch();

    const result = deploy("v2", packArchive());
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("deploy: v2 ships a different deploy.sh; it runs the release.\n");
    expect(readSwitchLines()).toEqual([`${SWITCH} traefik app worker`]);
    expect(readLines(result.stdout, "step")).toEqual([
      "step|archive|ok",
      "step|files|ok",
      "step|settings|ok",
      "step|pull|ok",
      "step|switch|ok",
      "step|tag|ok",
      "step|cron|ok",
      ...deployCleanupSteps("v2 and v1"),
    ]);
    expect(readLines(result.stdout, "result")).toEqual(["result|ok"]);
    expect(readFileSync(join(server, "deploy.sh"), "utf8")).toBe(readFileSync(join(checkout, SCRIPT), "utf8"));
    expect(readFileSync(join(server, ".deployed-tag"), "utf8")).toBe("v2\n");
    expect(readFileSync(join(server, ".env.prod"), "utf8")).toBe(`${ENV_PROD}TAG=v2\n`);
    expect(readdirSync(join(server, "releases")).sort()).toEqual(["v1", "v2"]);
    expect(readFileSync(crontabFile, "utf8")).toContain(`SSH_ORIGINAL_COMMAND=maintain ${server}/deploy.sh `);
  });

  it("does not hand the release on once the shipped script is the running one", () => {
    shipWorkerInSwitch();
    expect(deploy("v1", packArchive()).status).toBe(0);
    rmSync(dockerLog);

    const result = deploy("v2", packArchive());
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(readSwitchLines()).toEqual([`${SWITCH} traefik app worker`]);
  });

  it("ends with the shipped script's failure, its own result line and the previous files back", () => {
    expect(deploy("v1", packArchive()).status).toBe(0);
    const previousScript = readFileSync(join(server, "deploy.sh"), "utf8");
    shipWorkerInSwitch();

    const result = deploy("v2", packArchive(), { FAIL_DOCKER_ON: "pull " });
    expect(result.status).toBe(1);
    expect(readLines(result.stdout, "result")).toEqual(["result|failed|pull|cannot pull ghcr.io/acme/app:v2."]);
    expect(readLines(result.stdout, "step")).toEqual(["step|archive|ok", "step|files|ok", "step|settings|ok", "step|restore|ok"]);
    expect(readFileSync(join(server, "deploy.sh"), "utf8")).toBe(previousScript);
    expect(readFileSync(join(server, ".deployed-tag"), "utf8")).toBe("v1\n");
  });

  it("runs a shipped script older than the hand-off itself and installs it for the next release", () => {
    expect(deploy("v1", packArchive()).status).toBe(0);
    rmSync(dockerLog);
    shipWorkerInSwitch((text) => text.replaceAll("SOFTURE_DEPLOY_HANDOFF_FROM", "SOFTURE_DEPLOY_UNKNOWN"));

    const result = deploy("v2", packArchive());
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(readSwitchLines()).toEqual([`${SWITCH} traefik app`]);
    expect(readFileSync(join(server, "deploy.sh"), "utf8")).toBe(readFileSync(join(checkout, SCRIPT), "utf8"));
  });

  // The lock is the kernel's: only a host with flock shows that the handed-off copy keeps it instead of waiting for it
  // (the stub of the other tests always succeeds).
  const realFlock = spawnSync("sh", ["-c", "command -v flock"], { encoding: "utf8" }).stdout.trim();
  it.runIf(realFlock !== "")("keeps the lock through the hand-off instead of waiting for it", () => {
    rmSync(join(stubBin, "flock"));
    expect(deploy("v1", packArchive()).status).toBe(0);
    shipWorkerInSwitch();

    const started = Date.now();
    const result = deploy("v2", packArchive());
    expect(result.status).toBe(0);
    expect(Date.now() - started).toBeLessThan(5000);
    const holder = spawnSync(realFlock, ["--nonblock", join(server, ".deploy.lock"), "true"]);
    expect(holder.status).toBe(0);
  });
});

describe("deploy.sh keeps one maintenance line of its app in the crontab", () => {
  it("rewrites its own line on every release and keeps the other lines, another app's too", () => {
    const foreign = "0 1 * * * /usr/local/bin/other-job # softure-deploy:acme-app-2\n5 * * * * echo keep\n";
    writeFileSync(crontabFile, foreign);
    expect(deploy("v1", packArchive()).status).toBe(0);
    expect(deploy("v2", packArchive()).status).toBe(0);
    const lines = readFileSync(crontabFile, "utf8").trimEnd().split("\n");
    expect(lines.slice(0, 2)).toEqual(foreign.trimEnd().split("\n"));
    expect(lines.filter((line) => line.endsWith(" # softure-deploy:acme-app"))).toHaveLength(1);
    expect(lines).toHaveLength(3);
  });

  it("leaves the crontab alone when it cannot be read", () => {
    writeFileSync(crontabFile, "5 * * * * echo keep\n");
    write(join(stubBin, "crontab"), '#!/usr/bin/env bash\nif [ "$1" = "-l" ]; then echo "crontab: permission denied" >&2; exit 1; fi\ncat > "$CRONTAB_FILE"\n', 0o755);
    const result = deploy("v1", packArchive());
    expect(result.status).toBe(1);
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe("result|failed|cron|cannot read the crontab; v1 is live.");
    expect(readFileSync(crontabFile, "utf8")).toBe("5 * * * * echo keep\n");
  });

  it("reports a failed cron step after the switch, with the tag already recorded", () => {
    write(join(stubBin, "crontab"), '#!/usr/bin/env bash\nif [ "$1" = "-l" ]; then echo "no crontab for deploy" >&2; fi\nexit 1\n', 0o755);
    const result = deploy("v1", packArchive());
    expect(result.status).toBe(1);
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe("result|failed|cron|cannot install the maintenance cron; v1 is live.");
    expect(readFileSync(join(server, ".deployed-tag"), "utf8")).toBe("v1\n");
  });
});

describe("deploy.sh status", () => {
  function listServer(): string[] {
    return readdirSync(server, { recursive: true, encoding: "utf8" })
      .map((path) => `${path}:${String(statSync(join(server, path)).mtimeMs)}`)
      .sort();
  }

  it("reports none before the first release and writes nothing", () => {
    const before = listServer();
    const result = runServer("status", "");
    expect(result.status).toBe(0);
    expect(result.stdout).toBe("status|tag|none\nstatus|env-tag|none\nstatus|containers|none\nstatus|health|none\n");
    expect(listServer()).toEqual(before);
  });

  it("reports the live tag, the tag in .env.prod, the containers and the app's health, read only", () => {
    expect(deploy("v1", packArchive()).status).toBe(0);
    const before = listServer();
    rmSync(dockerLog);
    const result = runServer("status", "");
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toBe(
      "status|tag|v1\nstatus|env-tag|v1\nstatus|containers|traefik:Up 2 hours app:Up 2 hours (healthy)\nstatus|health|healthy\n",
    );
    expect(listServer()).toEqual(before);
    expect(readDockerLog().every((line) => / ps | inspect /.test(` ${line} `))).toBe(true);
  });
});

describe("deploy.sh maintain", () => {
  it("removes this app's images other than the live and the previous tag, and the dangling ones", () => {
    const archive = packArchive();
    for (const tag of ["v1", "v2", "v3", "v4", "v5", "v6"]) expect(deploy(tag, archive).status).toBe(0);
    rmSync(dockerLog);
    const images = ["v1", "v2", "v6", "<none>", "latest"].map((tag) => `ghcr.io/acme/app:${tag}`);
    const result = runServer("maintain", "", { DOCKER_IMAGES: images.join("\n") });
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(readLines(result.stdout, "step")).toEqual([
      "step|settings|ok",
      "step|releases|ok|removed 0, kept the newest 5",
      "step|images|ok|removed 3, about 3000 bytes",
      ...QUIET_CLEANUP_STEPS.slice(2, 5),
      imagesPruneStep("v6 and v5", 3000),
    ]);
    expect(readDockerLog().filter((line) => !line.startsWith("image inspect"))).toEqual([
      "container ls --all --quiet",
      "image ls ghcr.io/acme/app --format {{.Tag}}",
      "image rm ghcr.io/acme/app:v1",
      "image rm ghcr.io/acme/app:v2",
      "image rm ghcr.io/acme/app:latest",
      "image ls softure-deploy-tools-acme-app --format {{.Tag}}",
      "image prune --force --filter until=24h",
      "builder prune --force --filter description~=softure-deploy-tools-acme-app$",
      "builder prune --force --filter until=24h",
    ]);
  });

  it("backs up with the release's retention first when there is a database", () => {
    writeCheckout({ facts: { ...NO_DATABASE, hasDatabase: true }, envProd: "POSTGRES_PASSWORD='pw'\n" });
    write(join(server, "deploy.sh"), readFileSync(join(checkout, "docker/server/deploy.sh"), "utf8"), 0o755);
    expect(deploy("v1", packArchive()).status).toBe(0);
    rmSync(npxLog);
    const result = runServer("maintain", "");
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      `step|settings|ok\nbackup: wrote ${server}/backups/db-20261006-120000.dump (2048 bytes)\nstep|backup|ok|db-20261006-120000.dump\nstep|offsite-backup|ok|not configured\nstep|verify-backup|ok|skipped\n${QUIET_CLEANUP_STEPS.join("\n")}\nresult|ok\n`,
    );
    expect(readFileSync(npxLog, "utf8")).toMatch(
      new RegExp(`--yes --ignore-scripts @softure-ai/deploy@9\\.9\\.9 backup --dir=${server}/backups --prefix=db --keep=7 --max-age-days=30 --exclude-derived\n$`),
    );
  });

  it("fails before anything is deployed", () => {
    const result = runServer("maintain", "");
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("result|failed|env|nothing is deployed here yet.\n");
  });
});

describe("deploy.sh cleanup and the release retention (issue #1171)", () => {
  // The host: this app's tags v1 to v4 and stable (v4's image), three tools images and another project's image.
  const IMAGES = [
    "ghcr.io/acme/app:v1 sha256:a 500",
    "ghcr.io/acme/app:v2 sha256:b 700",
    "ghcr.io/acme/app:v3 sha256:c 900",
    "ghcr.io/acme/app:v4 sha256:d 1100",
    "ghcr.io/acme/app:stable sha256:d 1100",
    "softure-deploy-tools-acme-app:9.9.9 sha256:t1 300",
    "softure-deploy-tools-acme-app:9.9.8 sha256:t2 490",
    "softure-deploy-tools-acme-app:9.9.7-pg17 sha256:t3 490",
    "ghcr.io/other/app:v1 sha256:o1 4000",
    // Another app's tools image on the same host, and one of the shared name before issue #1852.
    "softure-deploy-tools-other-app:9.9.8 sha256:o2 490",
    "softure-deploy-tools:9.9.8 sha256:o3 490",
  ].join("\n");

  function setKeep(keep: number): void {
    const path = join(checkout, "deploy.json");
    const config = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
    writeFileSync(path, JSON.stringify({ ...config, releases: { keep } }));
  }

  // Deploys the tags in order, each release folder a minute newer than the one before.
  function deployTags(tags: string[]): void {
    const archive = packArchive();
    const start = Date.now() / 1000 - 3600;
    tags.forEach((tag, index) => {
      expect(deploy(tag, archive).status).toBe(0);
      utimesSync(join(server, "releases", tag), start + index * 60, start + index * 60);
    });
    rmSync(dockerLog);
  }

  function listReleases(): string[] {
    return readdirSync(join(server, "releases")).sort();
  }

  function readRemovals(): string[] {
    return readDockerLog().filter((line) => /^image rm |prune/.test(line));
  }

  it("writes releases.keep into the deploy.json init generates", () => {
    expect(JSON.parse(readFileSync(join(checkout, "deploy.json"), "utf8"))).toMatchObject({ releases: { keep: 5 } });
  });

  it("names what it would remove and the bytes in a dry run, and removes nothing", () => {
    deployTags(["v1", "v2", "v3", "v4"]);
    const result = runServer("cleanup --keep=2", "", { DOCKER_IMAGES: IMAGES });
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    const steps = readLines(result.stdout, "step");
    expect(steps.filter((line) => !line.startsWith("step|disk-"))).toEqual([
      "step|settings|ok",
      "step|plan|ok|dry run, keep 2",
      "step|releases|ok|would remove 2, kept the newest 2",
      "step|images|ok|would remove 3, about 1200 bytes",
      "step|tools-images|ok|would remove 2, about 980 bytes",
      "step|dangling|ok|would remove those older than 24h, of 2 dangling now",
      "step|build-cache|ok|would prune this app's unused helper builds and what is unused for 24h",
      "step|images-prune|ok|would keep v4 and v3, would reclaim about 2180 bytes of tags (2.2kB) and what the prunes find",
    ]);
    expect(result.stdout).toContain("deploy: would remove releases/v2\ndeploy: would remove releases/v1\n");
    expect(result.stdout).toContain(
      "deploy: would remove ghcr.io/acme/app:v1\ndeploy: would remove ghcr.io/acme/app:v2\ndeploy: would remove ghcr.io/acme/app:stable\n",
    );
    expect(result.stdout).toContain("deploy: a dry run; nothing was removed. cleanup --commit removes it.\nresult|ok\n");
    expect(listReleases()).toEqual(["v1", "v2", "v3", "v4"]);
    expect(readRemovals()).toEqual([]);
  });

  it("reports the disk usage of Docker's root folder and docker system df before and after", () => {
    deployTags(["v1"]);
    const result = runServer("cleanup", "", { DOCKER_IMAGES: IMAGES, DOCKER_ROOT: root });
    const disk = readLines(result.stdout, "step").filter((line) => line.startsWith("step|disk-"));
    expect(disk).toHaveLength(2);
    for (const [index, name] of ["disk-before", "disk-after"].entries()) {
      expect(disk[index]).toMatch(
        new RegExp(`^step\\|${name}\\|ok\\|${root} [0-9]+% used, [0-9]+ KiB free; Images 16\\.3GB, reclaimable 10\\.4GB \\(63%\\); Build Cache 1\\.6GB, reclaimable 1\\.6GB$`),
      );
    }
  });

  it("with --commit keeps the newest N release folders and their tags, the tools image of this script, and removes the rest", () => {
    deployTags(["v1", "v2", "v3", "v4"]);
    const result = runServer("cleanup --commit --keep=2", "", { DOCKER_IMAGES: IMAGES });
    expect(result.status).toBe(0);
    expect(readLines(result.stdout, "step").filter((line) => !line.startsWith("step|disk-"))).toEqual([
      "step|settings|ok",
      "step|plan|ok|commit, keep 2",
      "step|releases|ok|removed 2, kept the newest 2",
      "step|images|ok|removed 3, about 1200 bytes",
      "step|tools-images|ok|removed 2, about 980 bytes",
      "step|dangling|ok|removed those older than 24h, reclaimed 1.5GB",
      BUILD_CACHE_STEP,
      imagesPruneStep("v4 and v3", 2180),
    ]);
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe("result|ok");
    expect(listReleases()).toEqual(["v3", "v4"]);
    expect(readRemovals()).toEqual([
      "image rm ghcr.io/acme/app:v1",
      "image rm ghcr.io/acme/app:v2",
      "image rm ghcr.io/acme/app:stable",
      "image rm softure-deploy-tools-acme-app:9.9.8",
      "image rm softure-deploy-tools-acme-app:9.9.7-pg17",
      "image prune --force --filter until=24h",
      "builder prune --force --filter description~=softure-deploy-tools-acme-app$",
      "builder prune --force --filter until=24h",
    ]);
  });

  it("never touches another project's images, nor any container or volume", () => {
    deployTags(["v1", "v2", "v3"]);
    expect(runServer("cleanup --commit --keep=2", "", { DOCKER_IMAGES: IMAGES }).status).toBe(0);
    expect(runServer("maintain", "", { DOCKER_IMAGES: IMAGES }).status).toBe(0);
    const log = readDockerLog();
    expect(log.filter((line) => line.includes("ghcr.io/other"))).toEqual([]);
    // Issue #1852: another app's tools images, and those of the name all apps shared before, are never listed.
    expect(log.filter((line) => line.includes("softure-deploy-tools-other-app") || line.includes("softure-deploy-tools:"))).toEqual([]);
    expect(log.filter((line) => /^(volume|network|system prune|container (rm|prune|stop)|rm |stop )/.test(line))).toEqual([]);
  });

  it("keeps the live tag, the rollback target and every image a container uses, and no other tag of a kept folder", () => {
    deployTags(["v1", "v2", "v3"]);
    // The release before the last switch is an older one: a rollback to v1 must still need no pull.
    writeFileSync(join(server, ".env.prod.prev"), "AUTH_SECRET='s3cret'\nTAG=v1\n");
    const result = runServer("cleanup --commit --keep=2", "", { DOCKER_IMAGES: IMAGES, USED_IMAGE_IDS: "sha256:t2 sha256:d" });
    expect(result.status).toBe(0);
    expect(listReleases()).toEqual(["v1", "v2", "v3"]);
    expect(result.stdout).toContain("deploy: keeps ghcr.io/acme/app:v4, a container uses it.\n");
    expect(result.stdout).toContain("deploy: keeps softure-deploy-tools-acme-app:9.9.8, a container uses it.\n");
    // Issue #2022: v2 keeps its release folder (releases.keep) but not its image.
    expect(readRemovals().filter((line) => line.startsWith("image rm"))).toEqual([
      "image rm ghcr.io/acme/app:v2",
      "image rm softure-deploy-tools-acme-app:9.9.7-pg17",
    ]);
    expect(readLines(result.stdout, "step")).toContain("step|images|ok|removed 1, about 700 bytes");
    expect(readLines(result.stdout, "step")).toContain(imagesPruneStep("v3 and v1", 700 + 490));
  });

  it("takes releases.keep of the installed deploy.json for the folders when --keep is not given, and maintain applies it", () => {
    setKeep(3);
    deployTags(["v1", "v2", "v3", "v4"]);
    expect(readLines(runServer("cleanup", "", { DOCKER_IMAGES: IMAGES }).stdout, "step")).toContain("step|plan|ok|dry run, keep 3");
    rmSync(dockerLog);
    const result = runServer("maintain", "", { DOCKER_IMAGES: IMAGES });
    expect(result.status).toBe(0);
    expect(readLines(result.stdout, "step")).toEqual([
      "step|settings|ok",
      "step|releases|ok|removed 0, kept the newest 3",
      "step|images|ok|removed 3, about 1200 bytes",
      "step|tools-images|ok|removed 2, about 980 bytes",
      ...QUIET_CLEANUP_STEPS.slice(3, 5),
      imagesPruneStep("v4 and v3", 2180),
    ]);
    expect(readRemovals().filter((line) => line.startsWith("image rm ghcr"))).toEqual([
      "image rm ghcr.io/acme/app:v1",
      "image rm ghcr.io/acme/app:v2",
      "image rm ghcr.io/acme/app:stable",
    ]);
  });

  it("prunes the release folders at a deploy with releases.keep, never the previous tag's", () => {
    setKeep(2);
    deployTags(["v1", "v2", "v3", "v4"]);
    expect(listReleases()).toEqual(["v3", "v4"]);
  });

  it("keeps only the live and the previous tag once a deploy is live, whatever releases.keep says (issue #2022)", () => {
    deployTags(["v1", "v2", "v3"]);
    const images = [IMAGES.replace("ghcr.io/acme/app:stable sha256:d 1100\n", ""), "ghcr.io/acme/app:v5 sha256:e 1300"].join("\n");
    const result = deploy("v5", packArchive(), { DOCKER_IMAGES: images });
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(readLines(result.stdout, "step").slice(-6, -1)).toEqual([
      "step|images|ok|removed 3, about 2300 bytes",
      "step|tools-images|ok|removed 2, about 980 bytes",
      "step|dangling|ok|removed those older than 24h, reclaimed 1.5GB",
      BUILD_CACHE_STEP,
      imagesPruneStep("v5 and v3", 3280),
    ]);
    expect(readRemovals()).toEqual([
      "image rm ghcr.io/acme/app:v1",
      "image rm ghcr.io/acme/app:v2",
      "image rm ghcr.io/acme/app:v4",
      "image rm softure-deploy-tools-acme-app:9.9.8",
      "image rm softure-deploy-tools-acme-app:9.9.7-pg17",
      "image prune --force --filter until=24h",
      "builder prune --force --filter description~=softure-deploy-tools-acme-app$",
      "builder prune --force --filter until=24h",
    ]);
    // The release folders follow releases.keep (5): only the images go.
    expect(listReleases()).toEqual(["v1", "v2", "v3", "v5"]);
    expect(result.stdout).toContain("deploy: removed ghcr.io/acme/app:v1\n");
    expect(result.stdout.trimEnd().split("\n").slice(-2)).toEqual(["deploy: v5 is live.", "result|ok"]);
  });

  it("cleans up only after the switch and the post-up hooks, and reports the disk after it", () => {
    deployTags(["v1"]);
    const result = deploy("v2", packArchive(), { DOCKER_IMAGES: IMAGES, DOCKER_ROOT: root });
    expect(result.status).toBe(0);
    const steps = readLines(result.stdout, "step").map((line) => line.split("|")[1]);
    expect(steps.indexOf("images")).toBeGreaterThan(steps.indexOf("cron"));
    expect(steps.slice(-6)).toEqual(["images", "tools-images", "dangling", "build-cache", "images-prune", "disk-after"]);
    expect(readLines(result.stdout, "step").at(-1)).toMatch(new RegExp(`^step\\|disk-after\\|ok\\|${root} [0-9]+% used, [0-9]+ KiB free; Images 16\\.3GB`));
    const log = readDockerLog();
    expect(log.findIndex((line) => line.startsWith("image rm"))).toBeGreaterThan(log.findIndex((line) => line.includes(" up --detach")));
  });

  it("keeps the tag a rollback redeploy left, so the next rollback needs no pull", () => {
    setKeep(2);
    deployTags(["v1", "v2", "v3"]);
    const result = deploy("v2", packArchive(), { DOCKER_IMAGES: IMAGES });
    expect(result.status).toBe(0);
    expect(readRemovals().filter((line) => line.startsWith("image rm ghcr"))).toEqual([
      "image rm ghcr.io/acme/app:v1",
      "image rm ghcr.io/acme/app:v4",
      "image rm ghcr.io/acme/app:stable",
    ]);
    expect(listReleases()).toEqual(["v2", "v3"]);
  });

  it("keeps the previous release's tag after a redeploy of the live tag (issue #2022)", () => {
    deployTags(["v1", "v2", "v3"]);
    const result = deploy("v3", packArchive(), { DOCKER_IMAGES: IMAGES });
    expect(result.status).toBe(0);
    expect(readRemovals().filter((line) => line.startsWith("image rm ghcr"))).toEqual([
      "image rm ghcr.io/acme/app:v1",
      "image rm ghcr.io/acme/app:v4",
      "image rm ghcr.io/acme/app:stable",
    ]);
    expect(readLines(result.stdout, "step")).toContain(imagesPruneStep("v3 and v2", 500 + 1100 + 980));
  });

  it.each([
    ["the pull", "pull --quiet"],
    ["the health check of the switch", "up --detach --wait --remove-orphans"],
  ])("removes no image and prunes nothing when a deploy fails at %s (issue #2022)", (_step, failing) => {
    deployTags(["v1", "v2"]);
    const result = deploy("v3", packArchive(), { DOCKER_IMAGES: IMAGES, FAIL_DOCKER_ON: failing });
    expect(result.status).toBe(1);
    expect(readLines(result.stdout, "result")).toHaveLength(1);
    expect(readLines(result.stdout, "step").filter((line) => /^step\|(images|tools-images|dangling|build-cache|images-prune)\|/.test(line))).toEqual([]);
    expect(readRemovals()).toEqual([]);
  });

  it("prunes only this app's helper builds by the name its helper image's RUN line ends with (issue #2022)", () => {
    deployTags(["v1"]);
    const result = deploy("v2", packArchive(), { DOCKER_IMAGES: IMAGES });
    expect(result.status).toBe(0);
    expect(readDockerLog().filter((line) => line.startsWith("builder prune"))).toEqual([
      "builder prune --force --filter description~=softure-deploy-tools-acme-app$",
      "builder prune --force --filter until=24h",
    ]);
    // The mark the filter looks for: the last words of the RUN line of the helper image deploy.sh builds.
    expect(readFileSync(join(server, "deploy.sh"), "utf8")).toMatch(/--no-fund \$DEPLOY_CLI # \$TOOLS_REPOSITORY" \\\n/);
    expect(readFileSync(join(server, "deploy.sh"), "utf8")).toContain("TOOLS_REPOSITORY=softure-deploy-tools-acme-app\n");
  });

  it("names this app's helper builds as not pruned when docker refuses the filter, and goes on", () => {
    deployTags(["v1"]);
    const result = runServer("maintain", "", { DOCKER_IMAGES: IMAGES, BUILDER_FILTER_REFUSED: "1" });
    expect(result.status).toBe(0);
    expect(readLines(result.stdout, "step")).toContain(
      "step|build-cache|ok|this app's helper builds were not pruned (docker refused the filter); pruned what was unused for 24h, reclaimed 1.5GB",
    );
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe("result|ok");
  });

  it("never touches another project's images, containers or volumes at a deploy", () => {
    setKeep(2);
    deployTags(["v1", "v2"]);
    expect(deploy("v3", packArchive(), { DOCKER_IMAGES: IMAGES }).status).toBe(0);
    const log = readDockerLog();
    expect(log.filter((line) => line.includes("ghcr.io/other"))).toEqual([]);
    // Issue #1852: another app's tools images, and those of the name all apps shared before, are never listed.
    expect(log.filter((line) => line.includes("softure-deploy-tools-other-app") || line.includes("softure-deploy-tools:"))).toEqual([]);
    expect(log.filter((line) => /^(volume|network|system prune|container (rm|prune|stop)|rm |stop )/.test(line))).toEqual([]);
  });

  it("fails the release at the cleanup with the tag recorded and nothing rolled back when the images cannot be listed", () => {
    deployTags(["v1"]);
    const result = deploy("v2", packArchive(), { DOCKER_IMAGES: IMAGES, IMAGE_LS_FAILS: "1" });
    expect(result.status).toBe(1);
    expect(result.stdout.trimEnd().split("\n").at(-1)).toBe("result|failed|images|cannot list the images of ghcr.io/acme/app.");
    expect(readFileSync(join(server, ".deployed-tag"), "utf8")).toBe("v2\n");
    expect(result.stdout).not.toContain("step|restore");
    expect(readRemovals()).toEqual([]);
  });

  it("refuses a deploy.json whose releases.keep is out of bounds before anything restarts", () => {
    setKeep(1);
    const result = deploy("v1", packArchive());
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("result|failed|settings|cannot read the release's deploy.json, or it is not valid; nothing was restarted.");
    expect(readDockerLog().filter((line) => line.startsWith("pull"))).toEqual([]);
  });

  it.each([
    ["cleanup --keep=1", "deploy: --keep is a number from 2 to 50: --keep=1\n"],
    ["cleanup --keep=51", "deploy: --keep is a number from 2 to 50: --keep=51\n"],
    ["cleanup --keep=two", "deploy: --keep is a number from 2 to 50: --keep=two\n"],
    ["cleanup --keep=2 --keep=3", "deploy: cleanup takes --keep once.\n"],
    ["cleanup --commit --commit", "deploy: cleanup takes --commit once.\n"],
    ["cleanup --force", "deploy: cleanup takes --keep=<n> and --commit: --force\n"],
  ])("refuses %j with exit 2 and removes nothing", (command, stderr) => {
    deployTags(["v1"]);
    const result = runServer(command, "", { DOCKER_IMAGES: IMAGES });
    expect(result.status).toBe(2);
    expect(result.stderr).toBe(stderr);
    expect(readDockerLog()).toEqual([]);
  });

  it("refuses more than two arguments, and fails before anything is deployed", () => {
    expect(runServer("cleanup --keep=2 --commit now", "").status).toBe(2);
    const result = runServer("cleanup", "");
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("result|failed|env|nothing is deployed here yet.\n");
  });

  it("runs on an app with a database too, with the pg tools image kept", () => {
    writeCheckout({ facts: { ...NO_DATABASE, hasDatabase: true }, envProd: "POSTGRES_PASSWORD='pw'\n" });
    write(join(server, "deploy.sh"), readFileSync(join(checkout, "docker/server/deploy.sh"), "utf8"), 0o755);
    deployTags(["v1"]);
    const tools = /^TOOLS_IMAGE="\$TOOLS_REPOSITORY:(9\.9\.9-pg\d+)"$/m.exec(readFileSync(join(server, "deploy.sh"), "utf8"))?.[1] ?? "";
    expect(tools).not.toBe("");
    const images = [
      `softure-deploy-tools-acme-app:${tools}`,
      "softure-deploy-tools-acme-app:9.9.9",
      "softure-deploy-tools-acme-app:9.9.8-pg17",
      "softure-deploy-tools:9.9.8-pg17",
    ].join("\n");
    const result = runServer("cleanup --commit", "", { DOCKER_IMAGES: images });
    expect(result.status).toBe(0);
    expect(readRemovals().filter((line) => line.startsWith("image rm"))).toEqual([
      "image rm softure-deploy-tools-acme-app:9.9.9",
      "image rm softure-deploy-tools-acme-app:9.9.8-pg17",
    ]);
  });
});

describe("deploy.sh maintain test-restores its backup (issue #561)", () => {
  const COMPOSE = "compose --env-file .env.prod --file docker-compose.yml";
  const DUMP = "db-20261006-120000.dump";
  const TABLES = "users,billing.subscriptions";

  function deployWithDatabase(options: { envProd?: string; tables?: string[]; database?: Record<string, unknown> } = {}): void {
    writeCheckout({
      facts: { ...NO_DATABASE, hasDatabase: true },
      tables: options.tables ?? ["users", "billing.subscriptions"],
      envProd: options.envProd ?? "POSTGRES_PASSWORD='pw'\n",
    });
    if (options.database !== undefined) {
      const path = join(checkout, "deploy.json");
      const config = JSON.parse(readFileSync(path, "utf8")) as { database?: object };
      config.database = { ...config.database, ...options.database };
      writeFileSync(path, JSON.stringify(config));
    }
    write(join(server, "deploy.sh"), readFileSync(join(checkout, "docker/server/deploy.sh"), "utf8"), 0o755);
    expect(deploy("v1", packArchive()).status).toBe(0);
    // The stub CLI prints the backup line without writing the dump; the server has it as a real backup would.
    write(join(server, "backups", DUMP), "PGDMP-backup");
    rmSync(dockerLog, { force: true });
    rmSync(npxLog, { force: true });
  }

  function readNpxCalls(): string[] {
    return readFileSync(npxLog, "utf8").trim().split("\n").map((line) => line.replace(/^--yes --ignore-scripts @softure-ai\/deploy@9\.9\.9 /, ""));
  }

  function readVerifyCalls(): string[] {
    return readDockerLog().filter((line) => /softure_verify_backup|pg_restore/.test(line));
  }

  function lastLine(result: BashResult): string {
    return result.stdout.trimEnd().split("\n").at(-1) ?? "";
  }

  it("counts before the dump, restores it into a throwaway database, compares and drops it on Sunday", () => {
    deployWithDatabase();
    const result = runServer("maintain", "", { WEEKDAY: "7" });
    expect(result.status).toBe(0);
    expect(readLines(result.stdout, "step")).toEqual([
      "step|settings|ok",
      `step|backup|ok|${DUMP}`,
      "step|offsite-backup|ok|not configured",
      `step|verify-backup|ok|${DUMP}`,
      ...QUIET_CLEANUP_STEPS,
    ]);
    expect(lastLine(result)).toBe("result|ok");
    const calls = readNpxCalls().filter((call) => !call.startsWith("server-settings"));
    const work = /--out=(\S+)\/counts-at-dump\.json/.exec(calls[0] ?? "")?.[1] ?? "";
    expect(calls).toEqual([
      `row-counts --tables=${TABLES} --out=${work}/counts-at-dump.json`,
      `backup --dir=${server}/backups --prefix=db --keep=7 --max-age-days=30 --exclude-derived`,
      "derived-tables --print-query",
      `derived-tables --stdin --less=${TABLES}`,
      `row-counts --print-query --tables=${TABLES}`,
      `row-counts --stdin --tables=${TABLES} --compare=${work}/counts-at-dump.json`,
    ]);
    const psql = `${COMPOSE} exec -T postgres psql -X -q -v ON_ERROR_STOP=1 -At -U postgres`;
    const verify = readVerifyCalls();
    expect(verify.slice(0, 3)).toEqual([
      `${psql} -d postgres -c DROP DATABASE IF EXISTS softure_verify_backup`,
      `${psql} -d postgres -c CREATE DATABASE softure_verify_backup TEMPLATE template0`,
      `${COMPOSE} exec -T postgres pg_restore --exit-on-error --no-password -U postgres -d softure_verify_backup`,
    ]);
    expect(verify[3]).toMatch(new RegExp(`^${psql} -d softure_verify_backup -c SELECT coalesce\\(json_agg`));
    expect(verify[4]).toMatch(new RegExp(`^${psql} -d softure_verify_backup -c SELECT `));
    expect(verify.slice(5)).toEqual([`${psql} -d postgres -c DROP DATABASE IF EXISTS softure_verify_backup`]);
    expect(readFileSync(join(root, "exec-stdin.restore"), "utf8")).toBe("PGDMP-backup");
  });

  it("compares only the tables the restored copy does not mark as derived (issue #2053)", () => {
    deployWithDatabase();
    const partly = runServer("maintain", "", { WEEKDAY: "7", DERIVED_TABLES: "billing.subscriptions" });
    expect(partly.status).toBe(0);
    expect(readNpxCalls().filter((call) => call.startsWith("row-counts --stdin"))).toEqual([
      expect.stringMatching(/^row-counts --stdin --tables=users --compare=\S+\/counts-at-dump\.json$/) as unknown,
    ]);

    rmSync(npxLog, { force: true });
    const none = runServer("maintain", "", { WEEKDAY: "7", DERIVED_TABLES: TABLES });
    expect(none.status).toBe(0);
    expect(readLines(none.stdout, "step")).toContain(`step|verify-backup|ok|${DUMP}`);
    expect(readNpxCalls().filter((call) => call.startsWith("row-counts --stdin"))).toEqual([]);
  });

  it("skips the restore on other days and with never, and restores every day with daily", () => {
    deployWithDatabase();
    const weekday = runServer("maintain", "");
    expect(weekday.status).toBe(0);
    expect(readLines(weekday.stdout, "step")).toContain("step|verify-backup|ok|skipped");
    expect(readVerifyCalls()).toEqual([]);
    expect(readNpxCalls().filter((call) => call.startsWith("row-counts"))).toEqual([]);

    deployWithDatabase({ database: { verifyBackup: "never" } });
    expect(readLines(runServer("maintain", "", { WEEKDAY: "7" }).stdout, "step")).toContain("step|verify-backup|ok|skipped");
    expect(readVerifyCalls()).toEqual([]);

    deployWithDatabase({ database: { verifyBackup: "daily" } });
    expect(readLines(runServer("maintain", "").stdout, "step")).toContain(`step|verify-backup|ok|${DUMP}`);
    expect(readVerifyCalls()).toHaveLength(6);
  });

  it("fails maintain when the dump does not restore, and still drops the throwaway database", () => {
    deployWithDatabase();
    const result = runServer("maintain", "", { WEEKDAY: "7", FAIL_DOCKER_ON: "pg_restore" });
    expect(result.status).toBe(1);
    expect(lastLine(result)).toBe(`result|failed|verify-backup|${DUMP} does not restore; check the backups in ${server}/backups.`);
    expect(readVerifyCalls().at(-1)).toBe(
      `${COMPOSE} exec -T postgres psql -X -q -v ON_ERROR_STOP=1 -At -U postgres -d postgres -c DROP DATABASE IF EXISTS softure_verify_backup`,
    );
  });

  it("fails maintain when the restored dump holds fewer rows than before the dump", () => {
    deployWithDatabase();
    const result = runServer("maintain", "", { WEEKDAY: "7", FAIL_NPX_ON: "--compare=" });
    expect(result.status).toBe(1);
    expect(lastLine(result)).toBe(`result|failed|verify-backup|the restored ${DUMP} holds fewer rows than the live database had before the dump.`);
    expect(readVerifyCalls().at(-1)).toMatch(/-d postgres -c DROP DATABASE IF EXISTS softure_verify_backup$/);
  });

  it("still backs up when the count before the dump fails, then fails the verify step", () => {
    deployWithDatabase();
    const result = runServer("maintain", "", { WEEKDAY: "7", FAIL_NPX_ON: "--out=" });
    expect(result.status).toBe(1);
    expect(readLines(result.stdout, "step")).toContain(`step|backup|ok|${DUMP}`);
    expect(lastLine(result)).toBe(`result|failed|verify-backup|counting the rows before the backup failed; ${DUMP} was not restored.`);
    expect(readVerifyCalls()).toEqual([]);
  });

  it("leaves excluded tables out of the counts and works through the postgres service with compose-exec", () => {
    deployWithDatabase({
      envProd: "POSTGRES_USER='appuser'\nPOSTGRES_DB='app_db'\n",
      database: { access: "compose-exec", excludeTableData: ["billing.subscriptions"] },
    });
    const result = runServer("maintain", "", { WEEKDAY: "7" });
    expect(result.status).toBe(0);
    expect(readLines(result.stdout, "step")).toContain(`step|verify-backup|ok|${DUMP}`);
    const calls = readNpxCalls().filter((call) => call.startsWith("row-counts"));
    expect(calls.map((call) => call.replace(/=\S+\/counts-at-dump\.json/, "=<work>/counts-at-dump.json"))).toEqual([
      "row-counts --print-query --tables=users",
      "row-counts --stdin --tables=users --out=<work>/counts-at-dump.json",
      "row-counts --print-query --tables=users",
      "row-counts --stdin --tables=users --compare=<work>/counts-at-dump.json",
    ]);
    const docker = readDockerLog();
    expect(docker.some((line) => line.startsWith(`${COMPOSE} exec -T postgres psql -X -q -v ON_ERROR_STOP=1 -At -U appuser -d app_db -c SELECT `))).toBe(true);
    expect(readVerifyCalls()).toContain(`${COMPOSE} exec -T postgres pg_restore --exit-on-error --no-password -U appuser -d softure_verify_backup`);
  });

  it("restores without counting when deploy.json lists no tables", () => {
    deployWithDatabase({ tables: [] });
    const result = runServer("maintain", "", { WEEKDAY: "7" });
    expect(result.status).toBe(0);
    expect(readLines(result.stdout, "step")).toContain(`step|verify-backup|ok|${DUMP}`);
    expect(readNpxCalls().filter((call) => call.startsWith("row-counts"))).toEqual([]);
    expect(readVerifyCalls()).toHaveLength(4);
  });
});

describe("deploy.sh maintain sends an encrypted off-site copy (issue #1210)", () => {
  const DUMP = "db-20261006-120000.dump";
  const SECRET = "wJalrXUtnFEMI-secret-key";
  const OFFSITE_ENV = `POSTGRES_PASSWORD='pw'\nBACKUP_S3_ENDPOINT='https://s3.example.com'\nBACKUP_S3_BUCKET='acme-backups'\nBACKUP_S3_ACCESS_KEY_ID='writer'\nBACKUP_S3_SECRET_ACCESS_KEY='${SECRET}'\nBACKUP_AGE_RECIPIENT='age1recipient'\n`;

  function deployWith(envProd: string): void {
    writeCheckout({ facts: { ...NO_DATABASE, hasDatabase: true }, tables: ["users"], envProd });
    write(join(server, "deploy.sh"), readFileSync(join(checkout, "docker/server/deploy.sh"), "utf8"), 0o755);
    expect(deploy("v1", packArchive()).status).toBe(0);
    rmSync(dockerLog, { force: true });
    rmSync(npxLog, { force: true });
  }

  function readUploadCalls(): string[] {
    if (!existsSync(npxLog)) return [];
    return readFileSync(npxLog, "utf8").trim().split("\n").filter((line) => line.includes(" upload "));
  }

  function lastLine(result: BashResult): string {
    return result.stdout.trimEnd().split("\n").at(-1) ?? "";
  }

  it("skips the step without starting the CLI when BACKUP_S3_BUCKET is not set", () => {
    deployWith("POSTGRES_PASSWORD='pw'\n");
    const result = runServer("maintain", "");
    expect(result.status).toBe(0);
    expect(readLines(result.stdout, "step")).toContain("step|offsite-backup|ok|not configured");
    expect(readUploadCalls()).toEqual([]);
    expect(existsSync(`${npxLog}.env`)).toBe(false);
  });

  it("uploads the new dump with the settings in the CLI's environment and records the run through psql", () => {
    deployWith(OFFSITE_ENV);
    const result = runServer("maintain", "");
    expect(result.status).toBe(0);
    expect(lastLine(result)).toBe("result|ok");
    expect(readLines(result.stdout, "step")).toContain("step|offsite-backup|ok|2 object(s), 3072 bytes in 0.5 s");
    const calls = readUploadCalls();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatch(
      new RegExp(`^--yes --ignore-scripts @softure-ai/backup@0\\.1\\.0 upload --app=\\S+ --file=${server}/backups/${DUMP} --status-sql=\\S+/offsite-status\\.sql --summary=\\S+/offsite-summary$`),
    );
    // The secret reaches the CLI only through its environment: never in an argument, never on stdout or stderr.
    expect(readFileSync(npxLog, "utf8")).not.toContain(SECRET);
    expect(result.stdout + result.stderr).not.toContain(SECRET);
    expect(readFileSync(`${npxLog}.env`, "utf8")).toBe(`acme-backups|${SECRET}|age1recipient\n`);
    expect(readFileSync(join(root, "exec-stdin.status"), "utf8")).toBe("INSERT INTO backup.runs;\n");
    expect(readDockerLog().some((line) => line.includes("exec -T postgres psql -X -q -v ON_ERROR_STOP=1 -U postgres -d ") && line.endsWith(" -f -"))).toBe(true);
  });

  it("runs the steps after a failed upload and fails maintain at the end with the CLI's safe message", () => {
    deployWith(OFFSITE_ENV);
    const result = runServer("maintain", "", { OFFSITE_RESULT: "failed" });
    expect(result.status).toBe(1);
    const steps = readLines(result.stdout, "step");
    expect(steps).not.toContain("step|offsite-backup|ok|not configured");
    expect(steps).toContain("step|verify-backup|ok|skipped");
    expect(steps).toContain(QUIET_CLEANUP_STEPS[0]);
    expect(lastLine(result)).toBe(
      "result|failed|offsite-backup|the off-site backup failed (upload_denied): the store refused acme-app/db.dump.age: HTTP 403",
    );
    // The failed run is recorded too.
    expect(readFileSync(join(root, "exec-stdin.status"), "utf8")).toBe("INSERT INTO backup.runs;\n");
  });

  it("names the exit status when the CLI dies without a summary", () => {
    deployWith(OFFSITE_ENV);
    const result = runServer("maintain", "", { OFFSITE_RESULT: "crash" });
    expect(result.status).toBe(1);
    expect(lastLine(result)).toBe(
      "result|failed|offsite-backup|the off-site backup did not run (exit status 3); see the log of this maintain run",
    );
  });

  it("keeps a good upload ok and says so when the app has no backup.runs table", () => {
    deployWith(OFFSITE_ENV);
    const result = runServer("maintain", "", { STATUS_EXIT: "1" });
    expect(result.status).toBe(0);
    expect(readLines(result.stdout, "step")).toContain(
      "step|offsite-backup|ok|2 object(s), 3072 bytes in 0.5 s; status not recorded (add @softure-ai/backup to the app and migrate)",
    );
  });
});

describe("deploy.sh run: an ops script of the live image (issue #247)", () => {
  const COMPOSE = "compose --env-file .env.prod --file docker-compose.yml";

  function deployWithDatabase(): void {
    writeCheckout({ facts: { ...NO_DATABASE, hasDatabase: true }, envProd: "POSTGRES_PASSWORD='pw'\n" });
    write(join(server, "deploy.sh"), readFileSync(join(checkout, "docker/server/deploy.sh"), "utf8"), 0o755);
    expect(deploy("v1", packArchive()).status).toBe(0);
    rmSync(dockerLog);
  }

  it("runs the script in the app container with the words as arguments and the operator's stdin", () => {
    deployWithDatabase();
    const result = runServer("run grant-access --email=a@example.com --commit", "s3cret\n");
    expect(result.stderr).toBe("deploy: ops script grant-access on v1\n");
    expect(result.status).toBe(0);
    expect(result.stdout).toBe("exec: done\n");
    expect(readDockerLog()).toEqual([
      `${COMPOSE} ps --quiet app`,
      `${COMPOSE} exec -T app test -f ops/grant-access.mjs`,
      `${COMPOSE} exec -T app node ops/grant-access.mjs --email=a@example.com --commit`,
    ]);
    expect(readFileSync(join(root, "exec-stdin"), "utf8")).toBe("s3cret\n");
  });

  it("takes no shell meaning from a word", () => {
    deployWithDatabase();
    const result = runServer("run grant-access --email=$(touch${IFS}pwned);x --note=`id`", "");
    expect(result.status).toBe(0);
    expect(readDockerLog().at(-1)).toBe(`${COMPOSE} exec -T app node ops/grant-access.mjs --email=$(touch\${IFS}pwned);x --note=\`id\``);
    expect(existsSync(join(server, "pwned"))).toBe(false);
  });

  it("ends with the script's exit status and prints no result line", () => {
    deployWithDatabase();
    const result = runServer("run grant-access --email=a@example.com", "", { EXEC_STATUS: "1" });
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("exec: done\n");
  });

  it("names the scripts the live image has when it lacks the one asked for", () => {
    deployWithDatabase();
    const result = runServer("run grant-acces", "");
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe('deploy: the live image (v1) has no ops script "grant-acces"; it has: grant-access set-password.\n');
    expect(readDockerLog().some((line) => line.includes(" node "))).toBe(false);
  });

  it("refuses when the app is not running", () => {
    deployWithDatabase();
    const result = runServer("run grant-access", "", { NO_APP: "1" });
    expect(result.status).toBe(1);
    expect(result.stderr).toBe("deploy: the app is not running; nothing was run.\n");
  });

  it("refuses before the first release", () => {
    writeCheckout({ facts: { ...NO_DATABASE, hasDatabase: true }, envProd: "POSTGRES_PASSWORD='pw'\n" });
    write(join(server, "deploy.sh"), readFileSync(join(checkout, "docker/server/deploy.sh"), "utf8"), 0o755);
    const result = runServer("run grant-access", "");
    expect(result.status).toBe(1);
    expect(result.stderr).toBe("deploy: nothing is deployed here yet.\n");
    expect(readDockerLog()).toEqual([]);
  });

  it.each([
    ["run", "result|failed|command|run needs the name of an ops script: run <script> [--key=value ...].\n", ""],
    ["run ../evil", "", "deploy: the ops script name is not kebab-case: ../evil\n"],
    ["run Grant-Access", "", "deploy: the ops script name is not kebab-case: Grant-Access\n"],
    ["run grant-access email=a", "", "deploy: arguments look like --key or --key=value: email=a\n"],
    ["run grant-access --Email=a", "", "deploy: arguments look like --key or --key=value: --Email=a\n"],
  ])("refuses %j with exit 2 and runs nothing", (command, stdout, stderr) => {
    deployWithDatabase();
    const result = runServer(command, "");
    expect(result.status).toBe(2);
    expect(result.stdout).toBe(stdout);
    if (stderr !== "") expect(result.stderr).toBe(stderr);
    expect(readDockerLog()).toEqual([]);
  });

  it("is not a command of an app without a database", () => {
    expect(deploy("v1", packArchive()).status).toBe(0);
    rmSync(dockerLog);
    const result = runServer("run grant-access", "");
    expect(result.status).toBe(2);
    expect(result.stdout).toBe(
      'result|failed|command|expected the command "deploy <tag>", "status", "maintain [<hook>]" or "cleanup [--keep=<n>] [--commit]".\n',
    );
    expect(readDockerLog()).toEqual([]);
  });
});

describe("deploy.sh report: a SQL file read only through psql (issue #247)", () => {
  const COMPOSE = "compose --env-file .env.prod --file docker-compose.yml";
  // Issue #1876: the report reads as a role that holds SELECT only, kept up to date by the superuser first.
  const ROLE_STEP =
    `${COMPOSE} exec -T --env PGOPTIONS=-c softure.report_role=softure_report postgres psql --no-psqlrc --quiet ` +
    "--set ON_ERROR_STOP=1 --username postgres --dbname acme_app --file -";
  const PSQL =
    `${COMPOSE} exec -T --env PGOPTIONS=-c default_transaction_read_only=on postgres psql --no-psqlrc --quiet ` +
    "--set ON_ERROR_STOP=1 --single-transaction --username softure_report --dbname acme_app";

  beforeEach(() => {
    writeCheckout({ facts: { ...NO_DATABASE, hasDatabase: true }, envProd: "POSTGRES_PASSWORD='pw'\n" });
    write(join(server, "deploy.sh"), readFileSync(join(checkout, "docker/server/deploy.sh"), "utf8"), 0o755);
    expect(deploy("v1", packArchive()).status).toBe(0);
    rmSync(dockerLog);
  });

  it("prepares the read-only role, then sends the file to psql as it, read only, with each argument a psql variable", () => {
    const sql = "select count(*) from users where created_at >= :'since' and plan = :'plan_name';\n";
    const result = runServer("report --since=2026-01-01 --plan-name=pro=yearly", sql);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(result.stdout).toBe("exec: done\n");
    expect(readDockerLog()).toEqual([
      `${COMPOSE} ps --quiet postgres`,
      ROLE_STEP,
      `${PSQL} --set since=2026-01-01 --set plan_name=pro=yearly --file -`,
    ]);
    expect(readFileSync(join(root, "exec-stdin"), "utf8")).toBe(sql);
    expect(readFileSync(join(root, "exec-stdin.report-role"), "utf8")).toBe(readReportRoleSql());
  });

  it("ends with psql's exit status", () => {
    const result = runServer("report", "update users set plan = 'free';\n", { EXEC_STATUS: "3" });
    expect(result.status).toBe(3);
  });

  it("reads nothing when the role cannot be prepared or can change data", () => {
    const result = runServer("report", "select 1;", { REPORT_ROLE_EXIT: "3" });
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      "deploy: the report role softure_report could not be prepared, or it can change data; nothing was read.\n",
    );
    expect(readDockerLog()).toEqual([`${COMPOSE} ps --quiet postgres`, ROLE_STEP]);
  });

  it.each([
    ["report --commit", "select 1;", "deploy: a report is read only; --commit has no meaning here.\n"],
    ["report --verbose", "select 1;", "deploy: report arguments look like --key=value: --verbose\n"],
    ["report", "", "deploy: no SQL arrived on stdin.\n"],
    ["report", "x".repeat(1024 * 1024 + 1), "deploy: the SQL file is larger than 1048576 bytes.\n"],
    ["report", "select 1;\n\\! id\n", BACKSLASH_REFUSED],
    ["report", "select 'a' \\g\n", BACKSLASH_REFUSED],
    ["report", "select E'line\\n';\n", BACKSLASH_REFUSED],
    ["report --a=\\!", "SELECT :a 1;\n", ARGUMENT_BACKSLASH_REFUSED],
    ["report --since=2026\\x", "select :'since';\n", ARGUMENT_BACKSLASH_REFUSED.replace("--a=\\!", "--since=2026\\x")],
  ])("refuses %j with exit 2 and reads nothing", (command, sql, stderr) => {
    const result = runServer(command, sql);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(stderr);
    expect(readDockerLog()).toEqual([]);
  });

  it("refuses when Postgres is not running", () => {
    const result = runServer("report", "select 1;", { NO_POSTGRES: "1" });
    expect(result.status).toBe(1);
    expect(result.stderr).toBe("deploy: Postgres is not running; nothing was read.\n");
  });
});

describe("deploy.sh refuses a command", () => {
  it.each([["", "command"], ["deploy", "command"], ["status now", "command"], ["rm -rf /", "command"], ["deploy v1\nstatus", "command"]])(
    "%j with exit 2 and a failed result",
    (command, step) => {
      const result = runServer(command, "");
      expect(result.status).toBe(2);
      expect(result.stdout).toMatch(new RegExp(`^result\\|failed\\|${step}\\|expected `));
      expect(readDockerLog()).toEqual([]);
    },
  );

  it("with a tag that is not a Docker tag", () => {
    const result = runServer("deploy ../v1", "");
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("result|failed|command|the tag is not a Docker tag (letters, digits, _ . -; at most 128).\n");
  });
});

describe("the send step of deploy-app.yml", () => {
  // The step as GitHub runs it by default (bash -e), with an ssh stub that prints what a server would.
  function send(serverOutput: string, exitCode = 0): BashResult {
    write(join(stubBin, "ssh"), `#!/usr/bin/env bash\ncat > /dev/null\nprintf '%s' "$SERVER_OUTPUT"\nexit ${String(exitCode)}\n`, 0o755);
    writeFileSync(join(checkout, "release.tar.gz"), "archive");
    const result = spawnSync("bash", ["-e", "-c", SEND_SCRIPT], {
      cwd: checkout,
      encoding: "utf8",
      env: {
        PATH: `${stubBin}:${process.env.PATH ?? ""}`,
        RUNNER_TEMP: root,
        GITHUB_OUTPUT: join(root, "github-output"),
        SSH_HOST: "203.0.113.7",
        SSH_USER: "deploy",
        SSH_PRIVATE_KEY: "key",
        SSH_KNOWN_HOSTS: "host",
        SSH_PORT: "22",
        REMOTE_COMMAND: "deploy",
        TAG: "v1",
        SERVER_OUTPUT: serverOutput,
      },
    });
    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  }

  it("passes when the server reports result|ok and keeps its lines", () => {
    const result = send("step|archive|ok\nresult|ok\n");
    expect(result.status).toBe(0);
    expect(result.stdout).toBe("step|archive|ok\nresult|ok\n");
    expect(readFileSync(join(root, "deploy-output.txt"), "utf8")).toBe("step|archive|ok\nresult|ok\n");
  });

  it("records when it sent the release, in UTC, for the smoke check (issue #878)", () => {
    const before = Math.floor(Date.now() / 1000) * 1000;
    expect(send("result|ok\n").status).toBe(0);
    const output = readFileSync(join(root, "github-output"), "utf8");
    const sentAt = /^sent-at=(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)$/m.exec(output)?.[1];
    expect(sentAt).toBeDefined();
    expect(Date.parse(sentAt ?? "")).toBeGreaterThanOrEqual(before);
    expect(Date.parse(sentAt ?? "")).toBeLessThanOrEqual(Date.now());
  });

  it("fails when the session ends without result|ok, even with exit status 0", () => {
    const result = send("step|archive|ok\nstep|files|ok\n");
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("::error::The server did not report result|ok");
  });

  it("fails with the server's status when ssh fails", () => {
    const result = send("result|failed|pull|cannot pull ghcr.io/acme/app:v1.\n", 1);
    expect(result.status).toBe(1);
    expect(result.stdout).not.toContain("::error::");
  });
});
