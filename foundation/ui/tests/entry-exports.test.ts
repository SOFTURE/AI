import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import * as ui from "../src/index.js";

// The client modules whose every export is public. The entry names their exports (a star over a `"use client"` module
// cannot be narrowed by a bundler from the server side, `tests/repo/client-star-exports.test.ts`), so a new export of
// one of them must be added to the entry by hand: this test says which.
const WHOLE_CLIENT_MODULES = [
  "action-form",
  "action-form-modal",
  "app-menus",
  "chat",
  "checklist",
  "color-field",
  "confirm-action-button",
  "copy-button",
  "disclosure-menu",
  "external-link",
  "first-rows",
  "form-fields",
  "guarded-action-state",
  "hint",
  "modal",
  "retained-slot",
  "segmented-control",
  "select",
  "stepper",
  "suggested-amount-field",
  "switch",
  "tabs",
  "toast",
  "use-dismissed",
] as const;

function isComponentFile(name: string): boolean {
  return existsSync(new URL(`../src/ui/${name}.tsx`, import.meta.url));
}

function readSource(name: string): string {
  return readFileSync(new URL(`../src/ui/${name}.${isComponentFile(name) ? "tsx" : "ts"}`, import.meta.url), "utf8");
}

// One import per extension: the test runner resolves a dynamic import by its literal ending.
async function importModule(name: string): Promise<Record<string, unknown>> {
  return (isComponentFile(name) ? await import(`../src/ui/${name}.tsx`) : await import(`../src/ui/${name}.ts`)) as Record<string, unknown>;
}

describe("@softure-ai/ui entry", () => {
  it("exports every value of the client modules it re-exports whole", async () => {
    const missing: string[] = [];
    for (const name of WHOLE_CLIENT_MODULES) {
      expect([name, readSource(name).trimStart().startsWith('"use client"')]).toEqual([name, true]);
      const module = await importModule(name);
      expect([name, Object.keys(module).length > 0]).toEqual([name, true]);
      for (const exported of Object.keys(module)) if (!(exported in ui)) missing.push(`${name}: ${exported}`);
    }
    expect(missing).toEqual([]);
  });

  it("exports no undefined value", () => {
    expect(Object.entries(ui).filter(([, value]) => value === undefined)).toEqual([]);
  });
});
