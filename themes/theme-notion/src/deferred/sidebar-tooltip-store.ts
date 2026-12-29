import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

import type { SidebarMenuTooltip } from "./sidebar-menu-tooltip.js";

type SidebarMenuTooltipComponent = typeof SidebarMenuTooltip;

const MENU_BUTTON = '[data-sidebar="menu-button"]';

let loaded: SidebarMenuTooltipComponent | null = null;
let isRequested = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getLoaded(): SidebarMenuTooltipComponent | null {
  return loaded;
}

function getServerLoaded(): null {
  return null;
}

/** The place of the focused menu button among the page's menu buttons, or -1 when none holds the focus. */
function findFocusedMenuButton(): number {
  const focused = document.activeElement?.closest(MENU_BUTTON) ?? null;
  return focused === null ? -1 : [...document.querySelectorAll(MENU_BUTTON)].indexOf(focused);
}

/**
 * Hands the loaded label to every menu button. Wrapping a button in its tooltip remounts it, so the button that
 * held the focus gets it back: the buttons keep their order, and the swap is flushed before the focus moves.
 */
function adopt(component: SidebarMenuTooltipComponent): void {
  const focusedIndex = findFocusedMenuButton();
  flushSync(() => {
    loaded = component;
    listeners.forEach((listener) => {
      listener();
    });
  });
  if (focusedIndex === -1) return;
  const button = document.querySelectorAll<HTMLElement>(MENU_BUTTON)[focusedIndex];
  if (button !== undefined && !button.contains(document.activeElement)) button.focus({ preventScroll: true });
}

/**
 * Starts loading the sidebar's label, once. A failed load (the network dropped) is tried again by the next request:
 * the menu works without the labels meanwhile.
 */
export function requestSidebarTooltip(): void {
  if (isRequested) return;
  isRequested = true;
  import("./sidebar-menu-tooltip.js").then(
    (module) => {
      adopt(module.SidebarMenuTooltip);
    },
    () => {
      isRequested = false;
    },
  );
}

/** The sidebar's label component once it has loaded, null before. */
export function useSidebarTooltip(): SidebarMenuTooltipComponent | null {
  return useSyncExternalStore(subscribe, getLoaded, getServerLoaded);
}

/** Forgets the loaded label, for a test that checks the first load. */
export function resetSidebarTooltipForTest(): void {
  loaded = null;
  isRequested = false;
}
