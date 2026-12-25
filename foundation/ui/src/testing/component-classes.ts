import { COMPONENT_RULES } from "../ui/component-classes.js";

const UTILITIES_BY_CLASS: ReadonlyMap<string, string> = new Map(COMPONENT_RULES);

/**
 * A class list with every component class (`sft-button`, `sft-icon-button-sm`…) replaced by the `sft:` utilities its
 * rule applies, other classes kept in place: for a test that asserts the look of a rendered component by its utilities.
 */
export function expandComponentClasses(classes: string): string {
  return classes
    .split(/\s+/)
    .filter((name) => name !== "")
    .map((name) => UTILITIES_BY_CLASS.get(name) ?? name)
    .join(" ");
}
