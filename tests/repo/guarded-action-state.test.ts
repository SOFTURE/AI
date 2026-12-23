import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listRepoFiles, REPO_ROOT } from "./repo-files.js";

// A form that hands its server action straight to React's `useActionState` crashes to the error boundary when the
// action rejects (a dropped network, a stale action after a deploy) and loses what the user typed. Package forms use
// `useGuardedActionState` from `@softure-ai/ui` instead; this guard fails on any other source file that calls React's.

/** The files allowed to call React's `useActionState`: the guarded hook itself and `ActionForm`, which catches on its own. */
const ALLOWED = new Set(["foundation/ui/src/ui/guarded-action-state.ts", "foundation/ui/src/ui/action-form.tsx"]);

const SOURCE_FILE = /^(foundation|modules|themes|tools)\/[^/]+\/src\/.+\.(ts|tsx|mts)$/;

/** Whether the source calls React's `useActionState` (a mention in a comment or a string does not count). */
function isCallingUseActionState(source: string): boolean {
  return /(^|[^\w.])useActionState\s*(<[^()]*>)?\s*\(/m.test(source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, ""));
}

describe("isCallingUseActionState", () => {
  it("finds a call, with or without type arguments", () => {
    expect(isCallingUseActionState("const [s, a] = useActionState(action, IDLE);")).toBe(true);
    expect(isCallingUseActionState("const [s, a] = useActionState<State, FormData>(action, IDLE);")).toBe(true);
  });

  it("ignores comments, the guarded hook and other names", () => {
    expect(isCallingUseActionState("// posts through `useActionState(action)`\n/** useActionState( */")).toBe(false);
    expect(isCallingUseActionState("useGuardedActionState(action, IDLE, onRejected);")).toBe(false);
    expect(isCallingUseActionState("React.useActionStateLike(x);")).toBe(false);
  });
});

describe("package forms guard their server actions", () => {
  it("no package source outside @softure-ai/ui calls React's useActionState", () => {
    const offenders = listRepoFiles()
      .filter((path) => SOURCE_FILE.test(path) && !ALLOWED.has(path))
      .filter((path) => isCallingUseActionState(readFileSync(join(REPO_ROOT, path), "utf8")));
    expect(offenders, "use useGuardedActionState from @softure-ai/ui, so a rejected action becomes a form error").toEqual([]);
  });
});
