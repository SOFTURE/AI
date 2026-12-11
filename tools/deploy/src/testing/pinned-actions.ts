// A guard over GitHub Actions workflow and composite action files (issue #1727): every remote action or reusable
// workflow a `uses:` names (`owner/repo[/path]@ref`) is pinned to a full 40-character commit SHA, since a tag or a
// branch can be moved by whoever controls it and change what runs in the job, secrets included. Local actions
// (`./...`), `docker://` images and template placeholders (`@{{ref}}`) are out of scope. Pure: the file text in, the
// findings out. It reads lines rather than parsing YAML, so templates with placeholders can be checked too.

/** One `uses:` that is not pinned to a commit SHA. */
export interface UnpinnedAction {
  /** The 1-based line of the `uses:`. */
  readonly line: number;
  /** The value as written, without quotes (`actions/checkout@v7`). */
  readonly uses: string;
  /** The part after `@` (`v7`). */
  readonly ref: string;
}

export interface PinnedActionsOptions {
  /** Owners whose actions may use any ref, such as the app's own organization (`acme`); compared case-insensitively. */
  readonly allowOwners?: readonly string[];
}

const USES_LINE = /^\s*(?:-\s+)?uses:\s*(['"]?)([^\s'"#]+)\1/u;
const REMOTE_REF = /^([A-Za-z0-9_.-]+)\/[A-Za-z0-9_.-]+(?:\/[^@\s]*)?@(.+)$/u;
const COMMIT_SHA = /^[0-9a-f]{40}$/u;

/** Lists every remote `uses:` in a workflow or action file whose ref is not a full commit SHA. */
export function findUnpinnedActions(text: string, options: PinnedActionsOptions = {}): UnpinnedAction[] {
  const allowed = new Set((options.allowOwners ?? []).map((owner) => owner.toLowerCase()));
  const findings: UnpinnedAction[] = [];
  text.split(/\r?\n/u).forEach((content, index) => {
    const uses = USES_LINE.exec(content)?.[2];
    if (uses === undefined) return;
    const remote = REMOTE_REF.exec(uses);
    if (!remote) return;
    const [, owner = "", ref = ""] = remote;
    if (allowed.has(owner.toLowerCase()) || ref.startsWith("{{") || COMMIT_SHA.test(ref)) return;
    findings.push({ line: index + 1, uses, ref });
  });
  return findings;
}
