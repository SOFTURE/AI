import type { useSortable } from "@dnd-kit/sortable";
import type { Ref } from "react";

import type { SortableItemBinding } from "./sortable-context.js";

// Fills `{name}` placeholders of an announcement; an unknown placeholder stays as written.
export function fillAnnouncement(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

export function assignRef<T>(ref: Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") ref(node);
  else if (ref) ref.current = node;
}

export type SortableListeners = ReturnType<typeof useSortable>["listeners"];

// The keyboard sensor binds `onKeyDown`; the pointer sensors bind the rest.
export function splitListeners(listeners: SortableListeners): { keyboard: SortableListeners; pointer: SortableListeners } {
  const entries = Object.entries(listeners ?? {});
  return {
    keyboard: Object.fromEntries(entries.filter(([name]) => name === "onKeyDown")),
    pointer: Object.fromEntries(entries.filter(([name]) => name !== "onKeyDown")),
  };
}

// The drag props the row element itself carries.
export function getRowBinding(binding: SortableItemBinding) {
  if (binding.isDisabled || binding.dragBy === "handle") return {};
  if (binding.dragBy === "activator") return { ...binding.attributes, ...splitListeners(binding.listeners).keyboard };
  return { ...binding.attributes, ...binding.listeners };
}
