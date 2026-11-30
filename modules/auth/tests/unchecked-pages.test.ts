import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findUncheckedPages } from "../src/testing/index.js";

let appDir: string;

function writePage(relativePath: string, source: string): void {
  const path = join(appDir, relativePath);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, source);
}

const CHECKED = 'import { requireUser } from "@softure-ai/auth/next";\nexport default async function Page() {\n  await requireUser();\n  return null;\n}\n';
const UNCHECKED = "export default function Page() {\n  return null;\n}\n";

beforeEach(() => {
  appDir = mkdtempSync(join(tmpdir(), "unchecked-pages-"));
});

afterEach(() => {
  rmSync(appDir, { recursive: true, force: true });
});

describe("findUncheckedPages", () => {
  it("returns an empty list for an app without pages", () => {
    expect(findUncheckedPages({ appDir })).toEqual([]);
  });

  it("lists a page that does not call the check, with its route", () => {
    writePage("account/page.tsx", UNCHECKED);
    expect(findUncheckedPages({ appDir })).toEqual([{ file: "account/page.tsx", route: "/account" }]);
  });

  it("passes a page that calls requireUser or requireRole", () => {
    writePage("account/page.tsx", CHECKED);
    writePage("admin/page.tsx", 'export default async function Page() {\n  await requireRole("admin");\n}\n');
    expect(findUncheckedPages({ appDir })).toEqual([]);
  });

  it("lists a page whose only call is in a comment", () => {
    writePage("account/page.tsx", "// requireUser() lives in the layout\n/* requireRole(\"admin\") */\nexport default function Page() {}\n");
    expect(findUncheckedPages({ appDir })).toEqual([{ file: "account/page.tsx", route: "/account" }]);
  });

  it("does not count a layout's check for the pages under it", () => {
    writePage("(private)/layout.tsx", CHECKED);
    writePage("(private)/settings/page.tsx", UNCHECKED);
    expect(findUncheckedPages({ appDir })).toEqual([{ file: "(private)/settings/page.tsx", route: "/settings" }]);
  });

  it("drops route groups and parallel slots from the route and skips private folders", () => {
    writePage("(shop)/orders/@panel/page.tsx", UNCHECKED);
    writePage("page.ts", UNCHECKED);
    writePage("_parts/page.tsx", UNCHECKED);
    writePage("orders/[id]/page.jsx", UNCHECKED);
    expect(findUncheckedPages({ appDir })).toEqual([
      { file: "(shop)/orders/@panel/page.tsx", route: "/orders" },
      { file: "orders/[id]/page.jsx", route: "/orders/[id]" },
      { file: "page.ts", route: "/" },
    ]);
  });

  it("checks only the pages under protect, by whole segments and case-insensitively", () => {
    writePage("Account/page.tsx", UNCHECKED);
    writePage("accounting/page.tsx", UNCHECKED);
    writePage("account/team/page.tsx", UNCHECKED);
    writePage("page.tsx", UNCHECKED);
    expect(findUncheckedPages({ appDir, protect: ["/account/"] })).toEqual([
      { file: "Account/page.tsx", route: "/Account" },
      { file: "account/team/page.tsx", route: "/account/team" },
    ]);
  });

  it("accepts the app's own check names and components that check inside", () => {
    writePage("account/page.tsx", "export default async function Page() {\n  await requireMember();\n}\n");
    writePage("account/privacy/page.tsx", 'export { PrivacyPage as default } from "@softure-ai/privacy/next";\n');
    writePage("account/other/page.tsx", "export default async function Page() {\n  await requireUser();\n}\n");
    expect(findUncheckedPages({ appDir, checks: ["requireMember"], checkedComponents: ["PrivacyPage"] })).toEqual([
      { file: "account/other/page.tsx", route: "/account/other" },
    ]);
  });

  it("does not take a longer name for a check", () => {
    writePage("account/page.tsx", "export default async function Page() {\n  await requireUserLater();\n  PrivacyPageLike();\n}\n");
    expect(findUncheckedPages({ appDir, checkedComponents: ["PrivacyPage"] })).toEqual([
      { file: "account/page.tsx", route: "/account" },
    ]);
  });

  it("throws for a missing app directory and for a prefix without a leading slash", () => {
    expect(() => findUncheckedPages({ appDir: join(appDir, "missing") })).toThrow(/app directory .*missing/);
    expect(() => findUncheckedPages({ appDir, protect: ["account"] })).toThrow('findUncheckedPages: protected path "account" must start with /');
  });
});
