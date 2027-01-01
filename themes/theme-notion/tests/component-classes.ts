import { COMPONENT_CLASSES } from "../src/component-classes.js";
import { cn } from "../src/lib/utils.js";
import type { ReactNode } from "react";
import { renderToStaticMarkup as renderMarkup } from "react-dom/server";

const UTILITIES_BY_CLASS: ReadonlyMap<string, string> = new Map(COMPONENT_CLASSES);

const MARKUP_ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;" };

/**
 * A class list with every component class (`notion-btn`, `notion-badge-ghost`…) replaced by the utilities its rule
 * applies, then merged by the theme's `cn`: the utilities the component rendered before issue 2176, for a test that
 * asserts a component's look by its utilities.
 */
export function expandComponentClasses(classes: string): string {
  const names = classes.split(/\s+/).filter((name) => name !== "");
  if (!names.some((name) => UTILITIES_BY_CLASS.has(name))) return classes;
  return cn(names.map((name) => UTILITIES_BY_CLASS.get(name) ?? name).join(" "));
}

/** The class list of an element with its component classes expanded (`expandComponentClasses`). */
export function readLook(element: Element | null | undefined): string {
  return expandComponentClasses(element?.getAttribute("class") ?? "");
}

/** Rendered markup with the component classes of every `class` attribute expanded, escaped as React escapes them. */
export function expandMarkup(html: string): string {
  return html.replace(/ class="([^"]*)"/g, (_, classes: string) => {
    const plain = classes.replace(/&(amp|lt|gt|quot|#x27);/g, (entity) => Object.entries(MARKUP_ESCAPES).find(([, code]) => code === entity)?.[0] ?? entity);
    return ` class="${expandComponentClasses(plain).replace(/[&<>"']/g, (char) => MARKUP_ESCAPES[char] ?? char)}"`;
  });
}

/** `renderToStaticMarkup` with the component classes expanded (`expandMarkup`). */
export function renderToStaticMarkup(node: ReactNode): string {
  return expandMarkup(renderMarkup(node));
}
