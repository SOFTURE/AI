import { describe, expect, it } from "vitest";
import { findUnpinnedActions } from "./pinned-actions.js";

const SHA = "3d3c42e5aac5ba805825da76410c181273ba90b1";

describe("findUnpinnedActions", () => {
  it("flags a remote action at a tag, a branch or a short SHA, with its line", () => {
    const text = [
      "jobs:",
      "  build:",
      "    steps:",
      "      - uses: actions/checkout@v7",
      "      - uses: docker/login-action@master",
      "      - uses: actions/cache@3d3c42e",
    ].join("\n");

    expect(findUnpinnedActions(text)).toEqual([
      { line: 4, uses: "actions/checkout@v7", ref: "v7" },
      { line: 5, uses: "docker/login-action@master", ref: "master" },
      { line: 6, uses: "actions/cache@3d3c42e", ref: "3d3c42e" },
    ]);
  });

  it("accepts a full commit SHA with or without a version comment", () => {
    const text = [`      - uses: actions/checkout@${SHA} # v7.0.1`, `    uses: org/repo/.github/workflows/x.yml@${SHA}`].join("\n");

    expect(findUnpinnedActions(text)).toEqual([]);
  });

  it("reads quoted values and reusable workflows at the job level", () => {
    const text = [
      "jobs:",
      "  deploy:",
      "    uses: 'org/repo/.github/workflows/deploy.yml@v1'",
      '      - uses: "actions/setup-node@v6" # node',
    ].join("\n");

    expect(findUnpinnedActions(text).map((finding) => finding.uses)).toEqual([
      "org/repo/.github/workflows/deploy.yml@v1",
      "actions/setup-node@v6",
    ]);
  });

  it("skips local actions, docker images, comments and template placeholders", () => {
    const text = [
      "      - uses: ./.github/actions/deploy",
      "      - uses: docker://alpine:3",
      "#     uses: actions/checkout@v7",
      "      # - uses: actions/checkout@v7",
      "      run: echo 'uses: actions/checkout@v7'",
      "    uses: org/repo/.github/workflows/deploy.yml@{{workflowsRef}}",
    ].join("\n");

    expect(findUnpinnedActions(text)).toEqual([]);
  });

  it("exempts the allowed owners, case-insensitively", () => {
    const text = ["    uses: SOFTURE/AI/.github/workflows/deploy-app.yml@master", "      - uses: actions/checkout@v7"].join("\n");

    expect(findUnpinnedActions(text, { allowOwners: ["softure"] })).toEqual([
      { line: 2, uses: "actions/checkout@v7", ref: "v7" },
    ]);
  });

  it("answers nothing for an empty file", () => {
    expect(findUnpinnedActions("")).toEqual([]);
  });
});
