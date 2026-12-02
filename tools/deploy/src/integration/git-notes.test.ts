import { execFileSync } from "node:child_process";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchIntegrationNotes, pushCommitToRef, pushIntegrationNotes, readRemoteRef } from "./git-notes.js";

vi.mock("node:child_process", () => ({ execFileSync: vi.fn() }));

const execMock = vi.mocked(execFileSync);
const SHA = "a".repeat(40);
const NOTES_REF = "refs/notes/integration";
const TWO_MINUTES_MS = 2 * 60_000;
const SIXTY_MINUTES_MS = 60 * 60_000;

/** The time limit of the git call whose arguments include `command`. */
function getTimeoutOf(command: string): unknown {
  const call = execMock.mock.calls.find(([, args]) => Array.isArray(args) && args.includes(command));
  const options = call?.[2];
  return typeof options === "object" && options !== null && "timeout" in options ? options.timeout : undefined;
}

function killAtLimit(): never {
  throw Object.assign(new Error("killed"), { status: null, signal: "SIGKILL", stderr: "" });
}

afterEach(() => {
  execMock.mockReset();
});

describe("the time limits of the integration git calls", () => {
  it("gives the push of the integration ref 60 minutes, so the app's pre-push hook can finish", () => {
    execMock.mockReturnValue("");
    expect(pushCommitToRef("/repo", "origin", SHA, "refs/heads/integration/master")).toEqual({ ok: true });
    expect(getTimeoutOf("push")).toBe(SIXTY_MINUTES_MS);
  });

  it("gives the push of the notes 60 minutes", () => {
    execMock.mockReturnValue("");
    expect(pushIntegrationNotes("/repo", "origin", NOTES_REF)).toEqual({ ok: true });
    expect(getTimeoutOf("push")).toBe(SIXTY_MINUTES_MS);
  });

  it("keeps 2 minutes for the network reads", () => {
    execMock.mockReturnValue("");
    fetchIntegrationNotes("/repo", "origin", NOTES_REF);
    readRemoteRef("/repo", "origin", "refs/heads/integration/master");
    expect(getTimeoutOf("fetch")).toBe(TWO_MINUTES_MS);
    expect(getTimeoutOf("ls-remote")).toBe(TWO_MINUTES_MS);
  });

  it("names the push limit and the pre-push hook when a push is killed", () => {
    execMock.mockImplementation(killAtLimit);
    expect(pushCommitToRef("/repo", "origin", SHA, "refs/heads/integration/master")).toEqual({
      ok: false,
      reason: "git push gave no answer within 60 min (the app's pre-push hook runs first)",
      isRace: false,
    });
  });

  it("keeps the read limit in the reason when a read is killed", () => {
    execMock.mockImplementation(killAtLimit);
    expect(readRemoteRef("/repo", "origin", "refs/heads/integration/master")).toEqual({
      kind: "unreachable",
      reason: "git gave no answer within 120 s",
    });
  });
});
