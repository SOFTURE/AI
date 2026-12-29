import type { ReactNode } from "react";
import type { ExternalToast, toast } from "sonner";

/** The kinds of toast a deferred call can ask for; `message` is sonner's plain toast. */
export type DeferredToastKind = "message" | "success" | "error" | "info" | "warning";

/** Shows a toast in the app's `DeferredToaster`, now or once the toast stack has loaded. */
export type ShowDeferredToast = (message: ReactNode, options?: ExternalToast) => void;

export type DeferredToast = ShowDeferredToast & Readonly<Record<Exclude<DeferredToastKind, "message">, ShowDeferredToast>>;

interface WaitingToast {
  readonly kind: DeferredToastKind;
  readonly message: ReactNode;
  readonly options: ExternalToast | undefined;
}

/** Sonner's `toast`, by type only: this module must not load sonner. */
export type ShowToast = typeof toast;

/** Toasts asked for while no stack listens, oldest first. */
const waiting: WaitingToast[] = [];
/** Sonner's `toast` while a stack listens. */
let show: ShowToast | null = null;
/** Whether any toast was ever asked for: a mounted `DeferredToaster` loads the stack from then on. */
let isWanted = false;
const listeners = new Set<() => void>();

export function subscribeToWantedToasts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getIsToastStackWanted(): boolean {
  return isWanted;
}

function showNow(showToast: ShowToast, { kind, message, options }: WaitingToast): void {
  if (kind === "message") showToast(message, options);
  else showToast[kind](message, options);
}

function ask(kind: DeferredToastKind, message: ReactNode, options: ExternalToast | undefined): void {
  const asked = { kind, message, options };
  if (show !== null) {
    showNow(show, asked);
    return;
  }
  waiting.push(asked);
  if (isWanted) return;
  isWanted = true;
  listeners.forEach((listener) => {
    listener();
  });
}

/** Takes the stack's `toast` once it listens and shows what waited, in the order asked; null when the stack goes. */
export function handleToastStackListening(showToast: ShowToast | null): void {
  show = showToast;
  if (showToast === null) return;
  for (const asked of waiting.splice(0)) showNow(showToast, asked);
}

/**
 * `toast` for an app whose layout mounts `DeferredToaster`: the same toasts, without sonner in the page's first
 * scripts. A toast asked before the stack has loaded waits and is shown when it has, in the order asked; with no
 * `DeferredToaster` mounted it waits for one. Plain toasts and the four kinds only: sonner's `toast` returns an id and
 * has `promise`, `dismiss` and `custom`, which a queue cannot keep; an app that needs those mounts `Toaster` and
 * calls `toast`. Call it from client code.
 */
export const deferredToast: DeferredToast = Object.assign(
  (message: ReactNode, options?: ExternalToast): void => {
    ask("message", message, options);
  },
  {
    success: (message: ReactNode, options?: ExternalToast): void => {
      ask("success", message, options);
    },
    error: (message: ReactNode, options?: ExternalToast): void => {
      ask("error", message, options);
    },
    info: (message: ReactNode, options?: ExternalToast): void => {
      ask("info", message, options);
    },
    warning: (message: ReactNode, options?: ExternalToast): void => {
      ask("warning", message, options);
    },
  },
);

/** Forgets every waiting toast and that one was asked, for a test that checks the first load. */
export function resetDeferredToastForTest(): void {
  waiting.length = 0;
  show = null;
  isWanted = false;
}
