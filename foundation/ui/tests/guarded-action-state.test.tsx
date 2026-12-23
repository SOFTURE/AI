// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type FormStateAction, getSubmittedText, guardFormAction, useGuardedActionState } from "../src/index.js";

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
