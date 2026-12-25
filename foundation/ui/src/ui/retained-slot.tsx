"use client";

import { createContext, type ReactNode, useContext, useState } from "react";

// Keeps a part of the page that the server renders only on its own tab. Drawing a form hidden on every tab so that a
// draft survives a tab change sends its markup with every tab; with this slot the server renders the form only when
// it is shown, and the slot keeps the last element it was given and goes on rendering it while the server sends none
// (`null`, `undefined` or a boolean, so `{isOpen && <Form />}` works). When the server sends a fresh element, React
// reconciles it with the kept one in place, so what was typed stays. The kept element was rendered as shown, so
// whether it is shown now travels beside it: `useIsSlotActive`.

const SlotActiveContext = createContext<boolean | null>(null);

/** Whether the enclosing {@link RetainedSlot} is shown now; `null` outside one. */
export function useIsSlotActive(): boolean | null {
  return useContext(SlotActiveContext);
}

export interface RetainedSlotProps {
  /** The slot's content is the one shown now (its tab is active). */
  readonly isActive: boolean;
  /** The element to show, or nothing on a render that does not send it. */
  readonly children?: ReactNode;
}

/** Renders the last children it was given while it is given none. */
export function RetainedSlot({ isActive, children }: RetainedSlotProps) {
  const isSent = hasContent(children);
  const [kept, setKept] = useState<ReactNode>(isSent ? children : null);

  // Adjusting state while rendering, not in an effect: the new element is on screen in the same pass.
  if (isSent && children !== kept) {
    setKept(children);
  }

  return <SlotActiveContext value={isActive}>{isSent ? children : kept}</SlotActiveContext>;
}

function hasContent(children: ReactNode): boolean {
  return children !== null && children !== undefined && typeof children !== "boolean";
}
