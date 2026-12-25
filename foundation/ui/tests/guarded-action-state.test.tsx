// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Component, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type FormStateAction,
  getSubmittedText,
  guardFormAction,
  isNextControlFlowError,
  useGuardedActionState,
} from "../src/index.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

interface State {
  readonly status: "idle" | "ok" | "error";
  readonly name?: string;
}

const IDLE: State = { status: "idle" };

function NameForm({ action }: { action: FormStateAction<State, FormData> }) {
  const [state, dispatch] = useGuardedActionState<State, FormData>(action, IDLE, ({ payload }) => {
    const name = getSubmittedText(payload, "name");
    return { status: "error", ...(name === undefined ? {} : { name }) };
  });
  return (
    <form action={dispatch}>
      <label>
        Name
        <input name="name" defaultValue={state.name ?? ""} />
      </label>
      <p role="status">{state.status}</p>
      <button type="submit">Save</button>
    </form>
  );
}

async function submit(): Promise<void> {
  await act(async () => {
    fireEvent.submit(screen.getByRole("button", { name: "Save" }).closest("form") as HTMLFormElement);
    await Promise.resolve();
  });
}

describe("useGuardedActionState", () => {
  it("turns a rejected action into the state onRejected builds, keeps what was typed and reports the cause", async () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failure = new TypeError("Failed to fetch");
    render(<NameForm action={() => Promise.reject(failure)} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Typed" } });
    await submit();
    expect(screen.getByRole("status").textContent).toBe("error");
    expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Typed");
    expect(report).toHaveBeenCalledWith("A form's server action rejected", failure);
  });

  it("passes a resolved state through as it is", async () => {
    const action = vi.fn<FormStateAction<State, FormData>>(() => Promise.resolve({ status: "ok" }));
    render(<NameForm action={action} />);
    await submit();
    expect(screen.getByRole("status").textContent).toBe("ok");
    expect(action).toHaveBeenCalledOnce();
  });
});

describe("guardFormAction", () => {
  it("hands onRejected the error, the previous state and the payload", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failure = new Error("stale action");
    const onRejected = vi.fn(() => ({ status: "error" }) as const);
    const payload = new FormData();
    const guarded = guardFormAction<State, FormData>(() => Promise.reject(failure), onRejected);
    await expect(guarded(IDLE, payload)).resolves.toEqual({ status: "error" });
    expect(onRejected).toHaveBeenCalledWith({ error: failure, previous: IDLE, payload });
  });

  it("guards an action that throws before it returns a promise", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const guarded = guardFormAction<State, FormData>(
      () => {
        throw new Error("thrown at once");
      },
      () => ({ status: "error" }),
    );
    await expect(guarded(IDLE, new FormData())).resolves.toEqual({ status: "error" });
  });
});

/** An error shaped like the one Next.js rejects a server action with after `redirect()`. */
function createRedirectError(): Error {
  return Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/dashboard;307;" });
}

class CaughtBoundary extends Component<{ readonly children: ReactNode }, { readonly caught: string | null }> {
  override state = { caught: null as string | null };

  static getDerivedStateFromError(error: unknown): { caught: string } {
    return { caught: error instanceof Error ? error.message : "unknown" };
  }

  override render(): ReactNode {
    return this.state.caught === null ? this.props.children : <p role="alert">{this.state.caught}</p>;
  }
}

describe("Next.js control flow from a server action", () => {
  it("lets a redirect reach the error boundary instead of the form's error state, without reporting it", async () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(
      <CaughtBoundary>
        <NameForm action={() => Promise.reject(createRedirectError())} />
      </CaughtBoundary>,
    );
    await submit();
    expect(screen.getByRole("alert").textContent).toBe("NEXT_REDIRECT");
    expect(screen.queryByRole("status")).toBeNull();
    expect(report).not.toHaveBeenCalledWith("A form's server action rejected", expect.anything());
  });

  it.each([
    ["a redirect", "NEXT_REDIRECT;push;/a;b;303;"],
    ["notFound()", "NEXT_HTTP_ERROR_FALLBACK;404"],
    ["forbidden()", "NEXT_HTTP_ERROR_FALLBACK;403"],
    ["unauthorized()", "NEXT_HTTP_ERROR_FALLBACK;401"],
  ])("guardFormAction rethrows %s without onRejected or a report", async (_name, digest) => {
    const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const onRejected = vi.fn(() => ({ status: "error" }) as const);
    const control = Object.assign(new Error("control flow"), { digest });
    const guarded = guardFormAction<State, FormData>(() => Promise.reject(control), onRejected);
    await expect(guarded(IDLE, new FormData())).rejects.toBe(control);
    expect(onRejected).not.toHaveBeenCalled();
    expect(report).not.toHaveBeenCalled();
  });

  it("still turns an error with another digest into the rejected state", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failure = Object.assign(new Error("server failure"), { digest: "2840115283" });
    const guarded = guardFormAction<State, FormData>(() => Promise.reject(failure), () => ({ status: "error" }));
    await expect(guarded(IDLE, new FormData())).resolves.toEqual({ status: "error" });
  });

  it("isNextControlFlowError reads only a string digest with a Next.js control-flow prefix", () => {
    expect(isNextControlFlowError(createRedirectError())).toBe(true);
    expect(isNextControlFlowError({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" })).toBe(true);
    expect(isNextControlFlowError({ digest: "NEXT_REDIRECTED" })).toBe(false);
    expect(isNextControlFlowError({ digest: 307 })).toBe(false);
    expect(isNextControlFlowError(new Error("NEXT_REDIRECT"))).toBe(false);
    expect(isNextControlFlowError("NEXT_REDIRECT;replace;/;307;")).toBe(false);
    expect(isNextControlFlowError(null)).toBe(false);
    expect(isNextControlFlowError(undefined)).toBe(false);
  });
});

describe("getSubmittedText", () => {
  it("reads a text field and leaves out a file or a missing field", () => {
    const formData = new FormData();
    formData.set("name", "Ada");
    formData.set("avatar", new File(["x"], "a.png"));
    expect(getSubmittedText(formData, "name")).toBe("Ada");
    expect(getSubmittedText(formData, "avatar")).toBeUndefined();
    expect(getSubmittedText(formData, "missing")).toBeUndefined();
  });
});
