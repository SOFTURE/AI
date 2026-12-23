// A guard over workflow, action, Dockerfile and shell files (issue #1971): every `npx` either runs only what the
// project already installed (`--no-install`) or names an exact version and runs with `--ignore-scripts`. A bare
// `npx <tool>` in CI or a Docker build installs the newest release when the project lacks the tool, and an install
// runs the lifecycle scripts of every package it fetches, in a job that may hold production secrets. Pure: the file
// text in, the findings out. It reads lines rather than parsing, so templates with placeholders can be checked too.

/** One `npx` that is not pinned or that may run install scripts. */
export interface UnpinnedNpx {
  /** The 1-based line of the `npx`. */
  readonly line: number;
  /** The command from `npx` to the end of the line or the next shell separator. */
  readonly command: string;
  /** Why it is refused. */
  readonly reason: "unpinned" | "install-scripts";
}

const NPX_START = /(?:^|[\s"'`(;|&[,])npx(?=\s)/gu;
const COMMENT_LINE = /^\s*(?:#|\/\/)/u;
const SEPARATORS = new Set(["&&", "||", "|", ";", "\\"]);
// `command -v npx` and the like name the program without running it.
const LOOKUP_WORDS = ["-v", "which", "type"];
const NO_INSTALL = new Set(["--no-install", "--no"]);
// `<name>@<version>`: an exact version, a template placeholder (`{{cliVersion}}`) or a version variable.
const PINNED_SPEC =
  /^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*@(?:\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?|\{\{\s*\w+\s*\}\}|\$\{?\w+\}?)$/u;
// A whole spec held in one variable (`"$DEPLOY_CLI"`): pinned where the variable is set.
const VARIABLE_SPEC = /^\$\{?\w+\}?$/u;

function unquote(token: string): string {
  // A loop rather than a trailing-class regex, which backtracks on long runs of commas.
  let end = token.length;
  while (end > 0 && (token[end - 1] === "," || token[end - 1] === "]")) end -= 1;
  return token.slice(0, end).replace(/["']/gu, "");
}

function isLookup(before: string): boolean {
  const words = before.trimEnd().split(" ");
  const last = words.at(-1) ?? "";
  return LOOKUP_WORDS.includes(last) && (last !== "-v" || words.at(-2) === "command");
}

function readArguments(rest: string): string[] {
  const tokens: string[] = [];
  for (const raw of rest.trim().split(/\s+/u)) {
    if (raw === "" || SEPARATORS.has(raw) || /^\d?[<>]/u.test(raw)) break;
    tokens.push(unquote(raw));
  }
  return tokens;
}

function findSpec(tokens: readonly string[]): string | undefined {
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index] ?? "";
    if (token.startsWith("--package=")) return token.slice("--package=".length);
    if (token === "--package" || token === "-p") return tokens[index + 1];
    if (!token.startsWith("-")) return token;
  }
  return undefined;
}

function checkCommand(tokens: readonly string[]): UnpinnedNpx["reason"] | null {
  if (tokens.some((token) => NO_INSTALL.has(token))) return null;
  const spec = findSpec(tokens) ?? "";
  if (!PINNED_SPEC.test(spec) && !VARIABLE_SPEC.test(spec)) return "unpinned";
  return tokens.includes("--ignore-scripts") ? null : "install-scripts";
}

/** Lists every `npx` in a file that may install an unpinned package or run install scripts. */
export function findUnpinnedNpx(text: string): UnpinnedNpx[] {
  const findings: UnpinnedNpx[] = [];
  text.split(/\r?\n/u).forEach((content, index) => {
    if (COMMENT_LINE.test(content)) return;
    for (const match of content.matchAll(NPX_START)) {
      const start = match.index + match[0].length;
      if (isLookup(content.slice(0, start - "npx".length))) continue;
      const tokens = readArguments(content.slice(start));
      const reason = checkCommand(tokens);
      if (reason) findings.push({ line: index + 1, command: ["npx", ...tokens].join(" "), reason });
    }
  });
  return findings;
}
