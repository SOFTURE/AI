"use client";

import type { useSortable } from "@dnd-kit/sortable";
import { createContext } from "react";

import type { SortableDragBy } from "../notion/Sortable.js";

// What a sortable container (a `SortableList`, a `Board`) tells its rows.
export interface SortableListContextValue {
  readonly dragBy: SortableDragBy;
  readonly isDisabled: boolean;
}

export const SortableListContext = createContext<SortableListContextValue>({ dragBy: "row", isDisabled: false });

// A row's drag binding, read by `SortableHandle` and `SortableActivator` inside it.
export interface SortableItemBinding extends Pick<ReturnType<typeof useSortable>, "attributes" | "listeners" | "setActivatorNodeRef"> {
  readonly dragBy: SortableDragBy;
  readonly isDisabled: boolean;
}

export const SortableItemContext = createContext<SortableItemBinding | null>(null);
