// @vitest-environment node
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { type FormStateAction, useGuardedActionState } from "../src/index.js";

// On the server the hook hands React the action as it is, so a server action reference keeps its no-JavaScript
// form post. React renders a real form action only from a server reference (`$$FORM_ACTION`); for a plain client
// function it renders a `javascript:` placeholder that only hydration replaces.

interface State {
  readonly status: "idle" | "error";
}

const IDLE: State = { status: "idle" };

/** A stand-in for a server action reference as React's server renderer sees it. */
function createServerReference(): FormStateAction<State, FormData> {
  const formAction = () => ({ name: "$ACTION_ID_test", action: "", encType: "multipart/form-data", method: "POST", data: null });
  const action = () => Promise.resolve(IDLE);
  const bind = () => Object.assign(() => Promise.resolve(IDLE), { $$FORM_ACTION: formAction });
  return Object.assign(action, { $$FORM_ACTION: formAction, bind });
}

function ServerForm({ action }: { action: FormStateAction<State, FormData> }) {
  const [, dispatch] = useGuardedActionState<State, FormData>(action, IDLE, () => ({ status: "error" }));
  return (
    <form action={dispatch}>
      <button type="submit">Save</button>
    </form>
  );
}

describe("useGuardedActionState on the server", () => {
  it("keeps a server action's form post, so the form works without JavaScript", () => {
    const html = renderToString(<ServerForm action={createServerReference()} />);
    expect(html).toContain('method="POST"');
    expect(html).toContain("$ACTION_ID_test");
    expect(html).not.toContain("javascript:");
  });
});
