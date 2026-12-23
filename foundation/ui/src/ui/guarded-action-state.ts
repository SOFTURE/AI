"use client";

import { useActionState } from "react";

// `useActionState` for a form whose server action may reject. A rejected action (the network drops mid-submit, a
// stale server action after a deploy) would throw to the nearest error boundary: the page shows its error screen and
// everything the user typed is lost. `useGuardedActionState` turns the rejection into the form's own error state
// (built by `onRejected`, which can carry the submitted values back) and reports the cause with `console.error`.
//
// On the server the action is handed to React as it is: a server action reference keeps its no-JavaScript form
// post (React renders the form's `action` only from a server reference). In the browser the wrapper runs instead;
// the form's markup is the same either way, so hydration matches.

/** The action `useActionState` takes: the previous state and the submitted payload, to the next state. */
export type FormStateAction<State, Payload> = (previous: Awaited<State>, payload: Payload) => State | Promise<State>;

/** What the form's state becomes when its action rejects. */
export interface ActionRejection<State, Payload> {
  readonly error: unknown;
  readonly previous: Awaited<State>;
  readonly payload: Payload;
}

/** Builds the error state after a rejection: the module's "unexpected" error and, where the form has any, the typed non-secret values. */
export type RejectedStateBuilder<State, Payload> = (rejection: ActionRejection<State, Payload>) => Awaited<State>;

/** Wraps an action so that a rejection resolves to the state `onRejected` builds, reporting the cause. */
export function guardFormAction<State, Payload>(
  action: FormStateAction<State, Payload>,
  onRejected: RejectedStateBuilder<State, Payload>,
): (previous: Awaited<State>, payload: Payload) => Promise<Awaited<State>> {
  return async (previous: Awaited<State>, payload: Payload): Promise<Awaited<State>> => {
    try {
      const next: Awaited<State> = await action(previous, payload);
      return next;
    } catch (error: unknown) {
      console.error("A form's server action rejected", error);
      return onRejected({ error, previous, payload });
    }
  };
}

/** Whether this render runs on the server (no `window`), where the raw action keeps the no-JavaScript form post. */
function isServerRender(): boolean {
  return typeof window === "undefined";
}

/**
 * `useActionState` with a rejection turned into a form state: use it instead of `useActionState` for every form
 * posting to a server action. `onRejected` gets the error, the previous state and the payload (the `FormData`).
 * Never copy a password or another secret from the payload into the state.
 */
export function useGuardedActionState<State, Payload>(
  action: FormStateAction<State, Payload>,
  initialState: Awaited<State>,
  onRejected: RejectedStateBuilder<State, Payload>,
): [state: Awaited<State>, dispatch: (payload: Payload) => void, isPending: boolean] {
  return useActionState<State, Payload>(isServerRender() ? action : guardFormAction(action, onRejected), initialState);
}

/** A text field of a submitted form, for an `onRejected` state that keeps what was typed; none for a file or a missing field. */
export function getSubmittedText(formData: FormData, name: string): string | undefined {
  const value = formData.get(name);
  return typeof value === "string" ? value : undefined;
}
