"use client";

import { useEffect, useState, useSyncExternalStore, type ComponentType } from "react";
import type { ToasterProps } from "sonner";

import type { ToastStackProps } from "./toast-stack.js";
import { getIsToastStackWanted, handleToastStackListening, subscribeToWantedToasts } from "./toast-store.js";

function getServerIsWanted(): boolean {
  return false;
}

/**
 * `Toaster` that loads with the first toast. It renders nothing until `deferredToast` is first called anywhere in the
 * page, then loads the theme's toast stack (sonner) and shows what was asked meanwhile. Takes `Toaster`'s props. A
 * failed load (the network dropped) is tried again by the next mount; the toasts keep waiting.
 */
export function DeferredToaster(props: ToasterProps) {
  const isStackWanted = useSyncExternalStore(subscribeToWantedToasts, getIsToastStackWanted, getServerIsWanted);
  const [ToastStack, setToastStack] = useState<ComponentType<ToastStackProps> | null>(null);

  useEffect(() => {
    if (!isStackWanted) return;
    let isMounted = true;
    import("./toast-stack.js").then(
      (module) => {
        if (isMounted) setToastStack(() => module.ToastStack);
      },
      () => undefined,
    );
    return () => {
      isMounted = false;
    };
  }, [isStackWanted]);

  return ToastStack === null ? null : <ToastStack {...props} onListening={handleToastStackListening} />;
}
