"use client";

import { useEffect } from "react";
import { toast, type ToasterProps } from "sonner";

import { Toaster } from "../ui/sonner.js";

export interface ToastStackProps extends ToasterProps {
  /** Called once the stack listens for toasts, with the function that shows one; and with null when it goes. */
  readonly onListening: (show: typeof toast | null) => void;
}

/** Tells its parent after the effects of the `Toaster` before it ran: sonner's stack subscribes in an effect. */
function ListeningSignal({ onListening }: Pick<ToastStackProps, "onListening">): null {
  useEffect(() => {
    onListening(toast);
    return () => {
      onListening(null);
    };
  }, [onListening]);
  return null;
}

/**
 * The theme's `Toaster` with sonner, as one module `DeferredToaster` loads on the first toast. Sonner shows only the
 * toasts fired after its stack subscribed, so the signal is a sibling after the stack: its effect runs second.
 */
export function ToastStack({ onListening, ...props }: ToastStackProps) {
  return (
    <>
      <Toaster {...props} />
      <ListeningSignal onListening={onListening} />
    </>
  );
}
