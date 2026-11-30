// The example app's private pages run the session check themselves (issue #1535): the proxy guard sees only a cookie,
// and a check in a layout does not cover its pages. The ready module pages it mounts check inside.
import { join } from "node:path";

import { findUncheckedPages } from "@softure-ai/auth/testing";
import { describe, expect, it } from "vitest";

import { REPO_ROOT } from "./repo-files.js";

describe("the example app's private pages", () => {
  it("each check the session themselves", () => {
    const unchecked = findUncheckedPages({
      appDir: join(REPO_ROOT, "examples/next-app/app"),
      protect: ["/account"],
      checkedComponents: ["ChangePasswordPage", "PrivacyPage", "McpAccessPage"],
    });
    expect(unchecked).toEqual([]);
  });
});
