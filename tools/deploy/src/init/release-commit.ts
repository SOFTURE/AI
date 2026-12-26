import { readFileSync } from "node:fs";
import { z } from "zod";

/**
 * The stamp a release build writes (`scripts/write-release-commit.mjs`): the tag `deploy@<version>` and its commit.
 * It sits in `dist/`, one folder above both `dist/cli/main.js` (the bundled CLI) and `dist/init/`; a run from the
 * sources looks for `src/release-commit.json`, which no build writes.
 */
const RELEASE_COMMIT_URL = new URL("../release-commit.json", import.meta.url);

const releaseCommitSchema = z.object({
  tag: z.string(),
  commit: z.string().regex(/^[0-9a-f]{40}$/),
});

/** The commit of the release tag `deploy@<cliVersion>`, or null when the text is no stamp of that version. */
export function parseReleaseCommit(text: string, cliVersion: string): string | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = releaseCommitSchema.safeParse(value);
  if (!parsed.success || parsed.data.tag !== `deploy@${cliVersion}`) return null;
  return parsed.data.commit;
}

/** The release commit stamped into this build, or null for a build that is no release (a stale stamp included). */
export function readReleaseCommit(cliVersion: string): string | null {
  let text: string;
  try {
    text = readFileSync(RELEASE_COMMIT_URL, "utf8");
  } catch {
    // No stamp: a local or branch build, which falls back to master with a warning.
    return null;
  }
  return parseReleaseCommit(text, cliVersion);
}
