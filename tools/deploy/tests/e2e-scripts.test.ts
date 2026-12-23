import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { E2E_APP_DIR, planE2eAppFiles } from "../scripts/write-e2e-app.js";
import { getDeployMessages } from "../src/messages/index.js";
import { writeReleaseReport, type DeployReport } from "../src/notes/release-report.js";

// DF-3, DF-15: the end-to-end test of deploy-app.yml (.github/workflows/e2e-deploy.yml) sends a release to its own
// runner set up as the server, whose forced command (forced-command.sh) records what it received (record.sh) and runs
// the shipped deploy.sh; check-received.sh then compares the recording with the tag. Here the pieces run together
// without SSH or Docker: the workflow's pack step in a fake checkout of the committed e2e app, record.sh and
// forced-command.sh with the archive on stdin and a stub deploy.sh, the npx stand-in, and check-received.sh.

const REPO_ROOT = join(import.meta.dirname, "../../..");
const ACTION = join(REPO_ROOT, ".github/actions/deploy/action.yml");
const RECORD = join(import.meta.dirname, "../e2e/server/record.sh");
const CHECK = join(import.meta.dirname, "../e2e/check-received.sh");
const FORCED_COMMAND = join(import.meta.dirname, "../e2e/server/forced-command.sh");
const NPX = join(import.meta.dirname, "../e2e/server/bin/npx");
const START_SERVER = join(import.meta.dirname, "../e2e/start-server.sh");
const FREE_HOST_PORTS = join(import.meta.dirname, "../e2e/free-host-ports.sh");

const APP = "tools/deploy/e2e/app";
const COMPOSE_FILE = `${APP}/docker/prod/docker-compose.yml`;
const SERVER_SCRIPT = `${APP}/docker/server/deploy.sh`;
const DEPLOY_CONFIG = `${APP}/deploy.json`;
const TAG = "0123456789abcdef0123456789abcdef01234567";
const IMAGE = "localhost:5000/softure/ai-deploy-e2e";
const ENV_NAMES = ["AUTH_SECRET", "POSTGRES_PASSWORD", "SOFTURE_APP_PASSWORD", "SOFTURE_MIGRATOR_PASSWORD"];
const ENV_PROD = ENV_NAMES.map((name) => `${name}=placeholder-${name.toLowerCase()}\n`).join("");

interface Step {
  name?: string;
  run?: string;
}

interface Result {
  status: number | null;
  stdout: string;
  stderr: string;
}

function getPackScript(): string {
  const action = parse(readFileSync(ACTION, "utf8")) as { runs: { steps: Step[] } };
  const step = action.runs.steps.find((candidate) => candidate.name === "Pack the release");
  if (step?.run === undefined) throw new Error("the deploy action has no 'Pack the release' step");
  return step.run;
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((path) => statSync(join(dir, path)).isFile())
    .map((path) => relative(dir, join(dir, path)))
    .sort();
}

let root: string;
let checkout: string;
let received: string;

function run(command: string, args: string[], options: { cwd: string; env: Record<string, string>; input?: Buffer }): Result {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    env: { PATH: process.env.PATH ?? "", ...options.env },
    input: options.input,
    encoding: "utf8",
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function pack(): Buffer {
  const result = run("bash", ["-euo", "pipefail", "-c", getPackScript()], {
    cwd: checkout,
    env: { RUNNER_TEMP: root, COMPOSE_FILE, SERVER_SCRIPT, DEPLOY_CONFIG, REGISTRY_TOKEN: "placeholder-token" },
  });
  expect(result.status, result.stdout + result.stderr).toBe(0);
  return readFileSync(join(checkout, "release.tar.gz"));
}

function record(input: Buffer, command = `deploy ${TAG}`): Result {
  return run("sh", [RECORD], { cwd: root, env: { RECEIVED_DIR: received, SSH_ORIGINAL_COMMAND: command }, input });
}

function check(overrides: Record<string, string> = {}): Result {
  return run("bash", [CHECK], {
    cwd: checkout,
    env: {
      RECEIVED_DIR: received,
      COMPOSE_FILE,
      SERVER_SCRIPT,
      DEPLOY_CONFIG,
      TAG,
      IMAGE: `${IMAGE}:${TAG}`,
      EXPECTED_IMAGE: IMAGE,
      EXPECTED_ENV_NAMES: ENV_NAMES.join(" "),
      ...overrides,
    },
  });
}

function readRecorded(name: string): string {
  return readFileSync(join(received, name), "utf8");
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "deploy-e2e-"));
  checkout = join(root, "checkout");
  received = join(root, "received");
  cpSync(E2E_APP_DIR, join(checkout, APP), { recursive: true });
  writeFileSync(join(checkout, ".env.prod"), ENV_PROD, { mode: 0o600 });
  mkdirSync(received);
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("the committed e2e app", () => {
  it("is what init writes for the example app; run `npm run e2e-app -w @softure-ai/deploy` after a template change", () => {
    const planned = planE2eAppFiles();
    expect(listFiles(E2E_APP_DIR)).toEqual(planned.map((file) => file.path).sort());
    for (const file of planned) expect(readFileSync(join(E2E_APP_DIR, file.path), "utf8"), file.path).toBe(file.text);
  });

  it("requires exactly the env names e2e-deploy.yml expects", () => {
    const compose = readFileSync(join(REPO_ROOT, COMPOSE_FILE), "utf8");
    const required = [...new Set([...compose.matchAll(/\$\{([A-Z_][A-Z0-9_]*):?\?\}/g)].map((match) => match[1]))].sort();
    expect(required).toEqual(ENV_NAMES);
  });
});

describe("record.sh, the e2e server's forced command", () => {
  it("records the command line, the files, their hashes, the modes of .env.prod and the token, never a value", () => {
    const result = record(pack());
    expect(result.status, result.stderr).toBe(0);
    // The release counts only on deploy.sh's own result line; the recorder never prints one (DF-15).
    expect(result.stdout).not.toContain("result|");
    expect(readRecorded("command")).toBe(`deploy ${TAG}\n`);
    expect(readRecorded("files")).toBe(
      [
        "./.env.prod",
        "./.registry-token",
        "./deploy.json",
        "./deploy.sh",
        "./docker-compose.yml",
        "./hooks/lib.sh",
        "./initdb/01-roles.sql",
        "./traefik.yml",
      ].join("\n") + "\n",
    );
    const hashes = readRecorded("sha256").trim().split("\n");
    expect(hashes.map((line) => line.replace(/^[0-9a-f]{64} {2}/, ""))).toEqual([
      "./deploy.json",
      "./deploy.sh",
      "./docker-compose.yml",
      "./hooks/lib.sh",
      "./initdb/01-roles.sql",
      "./traefik.yml",
    ]);
    expect(readRecorded("env-mode")).toBe("-rw-------\n");
    expect(readRecorded("token-mode")).toBe("-rw-------\n");
    expect(readRecorded("env-names")).toBe(`${ENV_NAMES.join("\n")}\n`);
    for (const name of readdirSync(received)) expect(readRecorded(name)).not.toContain("placeholder-");
  });

  it("refuses an empty stdin", () => {
    const result = record(Buffer.alloc(0));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("stdin was empty");
  });

  it("refuses a stdin that is not a gzip tar archive", () => {
    const result = record(Buffer.from(ENV_PROD));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("not a gzip tar archive");
  });
});

describe("check-received.sh", () => {
  beforeEach(() => {
    expect(record(pack()).status).toBe(0);
  });

  it("passes when the server received the tag's files, command line and env names", () => {
    const result = check();
    expect(result.status, result.stdout).toBe(0);
    expect(result.stdout.match(/^ok: /gm)).toHaveLength(7);
  });

  it.each([
    ["a wrong command line", () => writeFileSync(join(received, "command"), "deploy other\n"), "command line"],
    ["a 0644 .env.prod", () => writeFileSync(join(received, "env-mode"), "-rw-r--r--\n"), ".env.prod mode"],
    ["a 0644 registry token", () => writeFileSync(join(received, "token-mode"), "-rw-r--r--\n"), ".registry-token mode"],
    [
      "no registry token",
      () => writeFileSync(join(received, "files"), readRecorded("files").replace("./.registry-token\n", "")),
      "files",
    ],
    ["a missing env name", () => writeFileSync(join(received, "env-names"), "AUTH_SECRET\n"), "env names"],
    [
      "an extra env name",
      () => writeFileSync(join(received, "env-names"), `${ENV_NAMES.join("\n")}\nUNUSED_SECRET\n`),
      "env names",
    ],
    [
      "a missing file",
      () => writeFileSync(join(received, "files"), readRecorded("files").replace("./traefik.yml\n", "")),
      "files",
    ],
    ["an extra file", () => writeFileSync(join(received, "files"), `${readRecorded("files")}./extra.txt\n`), "files"],
    [
      "a changed byte",
      () => writeFileSync(join(received, "sha256"), readRecorded("sha256").replace(/^[0-9a-f]/, (digit) => (digit === "0" ? "1" : "0"))),
      "differs from the tag",
    ],
    ["no recorded files at all", () => rmSync(join(received, "files")), "recorded no files"],
  ])("fails on %s, naming the check", (_case, mutate, message) => {
    mutate();
    const result = check();
    expect(result.status).toBe(1);
    expect(result.stdout).toContain(message);
  });

  it("fails on a wrong image reference", () => {
    const result = check({ IMAGE: `${IMAGE}:latest` });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("image");
  });
});

describe("check-report.sh", () => {
  const CHECK_REPORT = join(import.meta.dirname, "../e2e/check-report.sh");
  const OWNER_TEXT = "Release text written by the owner.\n";
  const report: DeployReport = {
    version: 1,
    tag: TAG,
    environment: "",
    image: `${IMAGE}:${TAG}`,
    digest: "sha256:0123456789abcdef0123456789abcdef",
    runUrl: "https://github.com/SOFTURE/AI/actions/runs/1/attempts/1",
    finishedAt: "2026-10-06T12:00:00Z",
    jobs: [
      { name: "check", result: "success" },
      { name: "build", result: "success" },
      { name: "deploy", result: "success" },
      { name: "verify", result: "skipped" },
    ],
    serverLines: ["result|ok"],
  };

  function checkReport(body: string): Result {
    const bodyFile = join(root, "release-body.md");
    writeFileSync(bodyFile, body);
    return run("bash", [CHECK_REPORT], { cwd: root, env: { BODY_FILE: bodyFile, IMAGE: `${IMAGE}:${TAG}` } });
  }

  it("passes on the body release-report writes for the e2e run", () => {
    const result = checkReport(writeReleaseReport(OWNER_TEXT, report, getDeployMessages("en")));
    expect(result.status, result.stdout).toBe(0);
    expect(result.stdout.match(/^ok: /gm)).toHaveLength(7);
  });

  it.each([
    ["the owner's text is gone", () => writeReleaseReport("", report, getDeployMessages("en")), "owner's text"],
    [
      "a job failed",
      () => writeReleaseReport(OWNER_TEXT, { ...report, jobs: report.jobs.map((job) => (job.name === "build" ? { ...job, result: "failure" } : job)) }, getDeployMessages("en")),
      "no row '| build | ✅ success |'",
    ],
    [
      "two rows",
      () => {
        const once = writeReleaseReport(OWNER_TEXT, report, getDeployMessages("en"));
        return writeReleaseReport(once, report, getDeployMessages("en"));
      },
      "has 2 rows",
    ],
    ["another image", () => writeReleaseReport(OWNER_TEXT, { ...report, image: `${IMAGE}:other` }, getDeployMessages("en")), "deployed with"],
  ])("fails when %s", (_case, makeBody, message) => {
    const result = checkReport(makeBody());
    expect(result.status).toBe(1);
    expect(result.stdout).toContain(message);
  });

  it("fails when there is no body", () => {
    const result = run("bash", [CHECK_REPORT], { cwd: root, env: { BODY_FILE: join(root, "none.md"), IMAGE } });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("no release body");
  });
});

describe("forced-command.sh, the e2e server's forced command", () => {
  let appDir: string;
  let envFile: string;

  beforeEach(() => {
    appDir = join(root, "srv");
    mkdirSync(appDir);
    // A stand-in for the app's deploy.sh: what it was called with, what reached its stdin, and which npx it would run.
    writeFileSync(
      join(appDir, "deploy.sh"),
      [
        "#!/usr/bin/env bash",
        'printf "%s\\n" "$SSH_ORIGINAL_COMMAND" > "$(dirname "$0")/called"',
        'cat > "$(dirname "$0")/stdin"',
        'command -v npx > "$(dirname "$0")/npx-path"',
        'echo "result|ok"',
      ].join("\n") + "\n",
      { mode: 0o755 },
    );
    envFile = join(root, "forced-command.env");
    writeFileSync(
      envFile,
      [`APP_DIR=${appDir}`, `NODE_BIN=${join(root, "no-node")}`, "DEPLOY_CLI=/nowhere/main.js", `RECEIVED_DIR=${received}`].join(
        "\n",
      ) + "\n",
    );
  });

  function runForcedCommand(command: string, input: Buffer): Result {
    return run("bash", [FORCED_COMMAND, envFile], { cwd: root, env: { SSH_ORIGINAL_COMMAND: command }, input });
  }

  it("records a deploy, then hands deploy.sh the same archive and command line, its own lines the only answer", () => {
    const archive = pack();
    const result = runForcedCommand(`deploy ${TAG}`, archive);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe("result|ok\n");
    expect(result.stderr).toContain("e2e server: recorded 8 files");
    expect(readRecorded("command")).toBe(`deploy ${TAG}\n`);
    expect(readFileSync(join(appDir, "called"), "utf8")).toBe(`deploy ${TAG}\n`);
    expect(readFileSync(join(appDir, "stdin")).equals(archive)).toBe(true);
    expect(readFileSync(join(appDir, "npx-path"), "utf8")).toBe(`${NPX}\n`);
  });

  it("passes another command to deploy.sh without recording it", () => {
    const result = runForcedCommand("status", Buffer.alloc(0));
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(join(appDir, "called"), "utf8")).toBe("status\n");
    expect(readdirSync(received)).toEqual([]);
  });

  it("fails without deploy.sh when the recorder refuses the archive", () => {
    const result = runForcedCommand(`deploy ${TAG}`, Buffer.from(ENV_PROD));
    expect(result.status).not.toBe(0);
    expect(readdirSync(appDir)).toEqual(["deploy.sh"]);
  });
});

describe("bin/npx, the e2e server's stand-in for the unpublished CLI version", () => {
  it("runs deploy.sh's `npx --yes --ignore-scripts @softure-ai/deploy@<version> <command>` with the CLI built from the tag", () => {
    const cli = join(root, "main.js");
    writeFileSync(cli, "console.log(JSON.stringify(process.argv.slice(2)));\n");
    const result = run("bash", [NPX, "--yes", "--ignore-scripts", "@softure-ai/deploy@0.0.0", "backup", "--keep=7"], {
      cwd: root,
      env: { SOFTURE_DEPLOY_E2E_CLI: cli },
    });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe('["backup","--keep=7"]\n');
  });

  it("refuses any other package", () => {
    const result = run("bash", [NPX, "--yes", "cowsay", "hi"], { cwd: root, env: { SOFTURE_DEPLOY_E2E_CLI: "/nowhere" } });
    expect(result.status).toBe(127);
    expect(result.stderr).toContain("only @softure-ai/deploy");
  });
});

describe("start-server.sh's inputs", () => {
  const inputs = {
    SSH_PORT: "2222",
    GITHUB_OUTPUT: "/dev/null",
    IMAGE_ARCHIVE: "/nowhere/image.tar",
    IMAGE_REF: `${IMAGE}:${TAG}`,
    SERVER_SCRIPT,
    COMPOSE_FILE,
    APP_URL: "https://deploy-e2e.example.com",
    DEPLOY_CLI: "/nowhere/main.js",
  };

  it.each([
    ["an image outside a localhost registry", { IMAGE_REF: `ghcr.io/softure/ai-deploy-e2e:${TAG}` }, "localhost:<port> registry"],
    ["an app URL without a host name", { APP_URL: "https://" }, "no host name"],
    ["a path sshd's config cannot hold", { DEPLOY_CLI: "/no where/main.js" }, "not a plain path"],
  ])("refuses %s before it changes anything", (_case, override, message) => {
    const e2eDir = join(root, "e2e-server");
    const result = run("bash", [START_SERVER], { cwd: checkout, env: { ...inputs, E2E_DIR: e2eDir, ...override } });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain(message);
    expect(() => statSync(e2eDir)).toThrow();
  });
});

// Issue #1951: the stack's Traefik binds host ports 80 and 443 on the runner; whatever already listens there is
// stopped before deploy.sh runs. Stubs stand for sudo, ss, ps, kill, systemctl and docker; files in a state folder
// stand for the sockets that listen (`listen`, in `ss -Hltnp` form), the units of the processes (`units`, "<pid>
// <unit>"), systemd's listening sockets (`sockets`), the containers that publish a port (`containers`, "<id> <port>")
// and the holders that ignore a signal (`sticky`). Every call lands in `calls`.
describe("free-host-ports.sh, the e2e server's guard for the stack's host ports", () => {
  const STUBS: Record<string, string> = {
    sudo: 'exec "$@"',
    ss: [
      'port="$(printf %s "$*" | sed -n "s/.*sport = :\\([0-9]*\\).*/\\1/p")"',
      'grep -E " [^ ]*:$port [^ ]+ " "$STATE/listen" || true',
    ].join("\n"),
    ps: 'pid="$4"; unit="$(awk -v pid="$pid" \'$1 == pid { print $2 }\' "$STATE/units")"; echo "${unit:-session-1.scope}"',
    kill: [
      'echo "kill $*" >> "$STATE/calls"',
      'if ! grep -qx "$1" "$STATE/sticky"; then drop "pid=$1,"; fi',
    ].join("\n"),
    systemctl: [
      'if [ "$1" = list-sockets ]; then cat "$STATE/sockets"; exit 0; fi',
      'shift',
      'for unit in "$@"; do',
      '  echo "systemctl stop $unit" >> "$STATE/calls"',
      '  for pid in $(awk -v unit="$unit" \'$2 == unit { print $1 }\' "$STATE/units"); do drop "pid=$pid,"; done',
      'done',
    ].join("\n"),
    docker: [
      'if [ "$1" = ps ]; then for arg in "$@"; do port="${arg#publish=}"; done; awk -v port="$port" \'$2 == port { print $1 }\' "$STATE/containers"; exit 0; fi',
      'echo "docker $*" >> "$STATE/calls"',
      'port="$(awk -v id="$3" \'$1 == id { print $2 }\' "$STATE/containers")"',
      'drop "\\"docker-proxy\\".*:$port |:$port .*\\"docker-proxy\\""',
    ].join("\n"),
  };

  // Removes the sockets whose line matches an extended regex; plain grep and mv, since BSD and GNU `sed -i` differ.
  const DROP = 'drop() { grep -Ev -- "$1" "$STATE/listen" > "$STATE/listen.new" || true; mv "$STATE/listen.new" "$STATE/listen"; }';

  let state: string;
  let bin: string;

  const listen = (port: number, name: string, pid: number) =>
    `LISTEN 0 4096 0.0.0.0:${port} 0.0.0.0:* users:(("${name}",pid=${pid},fd=6))\n`;

  function setUp(files: Partial<Record<"listen" | "units" | "sockets" | "containers" | "sticky", string>> = {}) {
    for (const name of ["listen", "units", "sockets", "containers", "sticky", "calls"]) {
      writeFileSync(join(state, name), files[name as keyof typeof files] ?? "");
    }
  }

  function freePorts(): Result & { calls: string[] } {
    const result = run("bash", [FREE_HOST_PORTS, COMPOSE_FILE], {
      cwd: checkout,
      env: { PATH: `${bin}:${process.env.PATH ?? ""}`, STATE: state, FREE_PORTS_TIMEOUT: "1" },
    });
    const calls = readFileSync(join(state, "calls"), "utf8").split("\n").filter(Boolean);
    return { ...result, calls };
  }

  beforeEach(() => {
    state = join(root, "state");
    bin = join(root, "bin");
    mkdirSync(state);
    mkdirSync(bin);
    for (const [name, body] of Object.entries(STUBS)) {
      writeFileSync(join(bin, name), `#!/bin/sh\n${DROP}\n${body}\n`);
      chmodSync(join(bin, name), 0o755);
    }
  });

  it("is in the e2e folder, next to start-server.sh, which runs it before sshd", () => {
    expect(existsSync(FREE_HOST_PORTS)).toBe(true);
    const startServer = readFileSync(START_SERVER, "utf8");
    const call = startServer.indexOf('free-host-ports.sh" "$COMPOSE_FILE"');
    expect(call).toBeGreaterThan(-1);
    expect(call).toBeLessThan(startServer.indexOf("sudo /usr/sbin/sshd -f"));
  });

  it("leaves free ports alone", () => {
    setUp({ listen: listen(8080, "other", 77) });
    const result = freePorts();
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(result.calls).toEqual([]);
    expect(result.stdout).not.toContain("already taken");
  });

  it("stops a process outside any service that holds port 443, then goes on", () => {
    setUp({ listen: listen(443, "stray", 4242) });
    const result = freePorts();
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(result.stdout).toContain("::warning::e2e server: host port 443 is already taken");
    expect(result.stdout).toContain('"stray",pid=4242');
    expect(result.calls).toEqual(["kill 4242"]);
    expect(result.stdout).toContain("host port 443 is free.");
  });

  it("stops the systemd service that holds port 80 instead of signalling its process", () => {
    setUp({ listen: listen(80, "nginx", 900), units: "900 nginx.service\n" });
    const result = freePorts();
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(result.calls).toEqual(["systemctl stop nginx.service"]);
  });

  it("removes a container that publishes port 443", () => {
    setUp({ listen: listen(443, "docker-proxy", 3100), containers: "c0ffee 443\n" });
    const result = freePorts();
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(result.calls).toEqual(["docker rm --force c0ffee"]);
  });

  it("stops a socket unit when systemd itself listens, never signalling pid 1", () => {
    setUp({
      listen: listen(443, "systemd", 1),
      units: "1 web.socket\n",
      sockets: "[::]:443 web.socket web.service\n0.0.0.0:4430 other.socket other.service\n",
    });
    const result = freePorts();
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(result.calls).toEqual(["systemctl stop web.socket", "systemctl stop web.service"]);
  });

  it("fails naming the holder when the port stays taken", () => {
    setUp({ listen: listen(443, "stubborn", 4343), sticky: "4343\n" });
    const result = freePorts();
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("::error::e2e server: host port 443 is still taken after 1s");
    expect(result.stdout).toContain('"stubborn",pid=4343');
  });
});
