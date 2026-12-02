import { describe, expect, it } from "vitest";

import { applyGrafanaResources, DASHBOARD_MESSAGE } from "../src/node/grafana/apply.js";
import { buildServiceSilentRule } from "../src/node/grafana/rule-builders.js";
import type { GrafanaRulesFile } from "../src/node/grafana/rules-file.js";
import { createFakeGrafana } from "./fake-grafana.js";

const URL_BASE = "https://grafana.test/";
const TOKEN = "glsa_secret-token";
const WEB = buildServiceSilentRule({
  service: { namespace: "shop", name: "web", environment: "production" },
  datasourceUid: "prom",
  uid: "web-silent",
});
const WORKER = buildServiceSilentRule({
  service: { namespace: "shop", name: "worker", environment: "production" },
  datasourceUid: "prom",
  uid: "worker-silent",
});
const RULES: GrafanaRulesFile = {
  folder: { uid: "shop-alerts", title: "Shop alerts" },
  receiver: "owner-mail",
  group: "shop",
  intervalSeconds: 60,
  rules: [WEB, WORKER],
};
const DASHBOARD = { uid: "shop-overview", title: "Shop overview", id: 7, panels: [] };

describe("applyGrafanaResources", () => {
  it("only reads Grafana in a dry run and says what a commit would do", async () => {
    const grafana = createFakeGrafana({ contactPoints: ["owner-mail"] });

    const result = await applyGrafanaResources({ url: URL_BASE, token: TOKEN, rules: RULES, dashboard: DASHBOARD, fetch: grafana.fetch });

    expect(result).toEqual({
      kind: "planned",
      steps: [
        'folder "Shop alerts" (shop-alerts): will be created',
        'rule group "shop": will be replaced (add web-silent, worker-silent), 2 rules active, notifying "owner-mail"',
        'dashboard "Shop overview" (shop-overview): will be created',
      ],
    });
    expect(grafana.calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "GET /api/folders/shop-alerts",
      "GET /api/v1/provisioning/contact-points?name=owner-mail",
      "GET /api/dashboards/uid/shop-overview",
    ]);
  });

  it("creates the folder, replaces the group and upserts the dashboard on commit", async () => {
    const grafana = createFakeGrafana({ contactPoints: ["owner-mail"] });

    const result = await applyGrafanaResources({
      url: URL_BASE,
      token: TOKEN,
      rules: RULES,
      dashboard: DASHBOARD,
      commit: true,
      fetch: grafana.fetch,
    });

    expect(result).toEqual({
      kind: "applied",
      steps: [
        'folder "Shop alerts" (shop-alerts): created',
        'rule group "shop": replaced (add web-silent, worker-silent), 2 rules active, notifying "owner-mail"',
        'dashboard "Shop overview" (shop-overview): created',
      ],
    });
    const writes = grafana.calls.filter((call) => call.method !== "GET");
    expect(writes.map((call) => `${call.method} ${call.path}`)).toEqual([
      "POST /api/folders",
      "PUT /api/v1/provisioning/folder/shop-alerts/rule-groups/shop",
      "POST /api/dashboards/db",
    ]);
    expect(writes[0]?.body).toEqual({ uid: "shop-alerts", title: "Shop alerts" });
    expect(writes[1]?.headers["x-disable-provenance"]).toBe("true");
    expect(writes[1]?.body).toEqual({
      title: "shop",
      folderUid: "shop-alerts",
      interval: 60,
      rules: [WEB, WORKER].map((rule) => ({
        ...rule,
        folderUID: "shop-alerts",
        ruleGroup: "shop",
        isPaused: false,
        notification_settings: { receiver: "owner-mail" },
      })),
    });
    expect(writes[2]?.body).toEqual({
      dashboard: { ...DASHBOARD, id: null },
      folderUid: "shop-alerts",
      overwrite: true,
      message: DASHBOARD_MESSAGE,
    });
    expect(grafana.calls.every((call) => call.headers["authorization"] === `Bearer ${TOKEN}`)).toBe(true);
  });

  it("merges a rule's notification grouping under the file's receiver and names it in the steps", async () => {
    const burst = { ...WORKER, uid: "errors-burst", title: "Error burst", notification_settings: { group_by: ["alertname", "service_name"], repeat_interval: "4h" } };
    const rules: GrafanaRulesFile = { ...RULES, rules: [WEB, burst] };
    const dryRun = createFakeGrafana({ contactPoints: ["owner-mail"] });
    const commit = createFakeGrafana({ contactPoints: ["owner-mail"] });

    const planned = await applyGrafanaResources({ url: URL_BASE, token: TOKEN, rules, fetch: dryRun.fetch });
    const applied = await applyGrafanaResources({ url: URL_BASE, token: TOKEN, rules, commit: true, fetch: commit.fetch });

    const groupingStep = 'rule "Error burst" (errors-burst): notifications grouped by alertname, service_name; repeat every 4h';
    expect(planned.steps.slice(1)).toEqual([
      'rule group "shop": will be replaced (add web-silent, errors-burst), 2 rules active, notifying "owner-mail"',
      groupingStep,
    ]);
    expect(applied.steps.slice(1)).toEqual([
      'rule group "shop": replaced (add web-silent, errors-burst), 2 rules active, notifying "owner-mail"',
      groupingStep,
    ]);
    const put = commit.calls.find((call) => call.method === "PUT");
    const sentRules = (put?.body as { rules: { uid: string; notification_settings: unknown }[] }).rules;
    expect(sentRules.map((rule) => [rule.uid, rule.notification_settings])).toEqual([
      ["web-silent", { receiver: "owner-mail" }],
      ["errors-burst", { group_by: ["alertname", "service_name"], repeat_interval: "4h", receiver: "owner-mail" }],
    ]);
  });

  it("keeps a rule's own contact point, checks every contact point and names the rule in the steps", async () => {
    const noResolved = { ...WORKER, notification_settings: { receiver: "owner-mail-no-resolved", repeat_interval: "4h" } };
    const quiet = { ...WEB, uid: "web-warn", title: "Web warnings", notification_settings: { receiver: "grafana-only" } };
    const same = { ...WEB, notification_settings: { receiver: "owner-mail" } };
    const rules: GrafanaRulesFile = { ...RULES, rules: [same, noResolved, quiet] };
    const grafana = createFakeGrafana({ contactPoints: ["owner-mail", "owner-mail-no-resolved", "grafana-only"] });

    const result = await applyGrafanaResources({ url: URL_BASE, token: TOKEN, rules, commit: true, fetch: grafana.fetch });

    expect(result).toEqual({
      kind: "applied",
      steps: [
        'folder "Shop alerts" (shop-alerts): created',
        'rule group "shop": replaced (add web-silent, worker-silent, web-warn), 3 rules active, notifying "owner-mail"',
        `rule "${WORKER.title}" (worker-silent): notifications to "owner-mail-no-resolved"; repeat every 4h`,
        'rule "Web warnings" (web-warn): notifications to "grafana-only"',
      ],
    });
    expect(grafana.calls.filter((call) => call.path.startsWith("/api/v1/provisioning/contact-points")).map((call) => call.path)).toEqual([
      "/api/v1/provisioning/contact-points?name=owner-mail",
      "/api/v1/provisioning/contact-points?name=owner-mail-no-resolved",
      "/api/v1/provisioning/contact-points?name=grafana-only",
    ]);
    const put = grafana.calls.find((call) => call.method === "PUT");
    const sentRules = (put?.body as { rules: { uid: string; notification_settings: unknown }[] }).rules;
    expect(sentRules.map((rule) => [rule.uid, rule.notification_settings])).toEqual([
      ["web-silent", { receiver: "owner-mail" }],
      ["worker-silent", { receiver: "owner-mail-no-resolved", repeat_interval: "4h" }],
      ["web-warn", { receiver: "grafana-only" }],
    ]);
  });

  it("refuses without writing and names every missing contact point a rule names", async () => {
    const noResolved = { ...WORKER, notification_settings: { receiver: "owner-mail-no-resolved" } };
    const quiet = { ...WEB, notification_settings: { receiver: "grafana-only" } };
    const grafana = createFakeGrafana({ contactPoints: ["owner-mail"] });

    const result = await applyGrafanaResources({
      url: URL_BASE,
      token: TOKEN,
      rules: { ...RULES, rules: [quiet, noResolved] },
      commit: true,
      fetch: grafana.fetch,
    });

    expect(result).toEqual({
      kind: "refused",
      steps: [],
      problem:
        'contact points "grafana-only", "owner-mail-no-resolved" do not exist in Grafana; create them there first (they are never created here)',
    });
    expect(grafana.calls.every((call) => call.method === "GET")).toBe(true);
  });

  it("names every timing a rule overrides", async () => {
    const tuned = { ...WEB, notification_settings: { group_wait: "10s", group_interval: "1m", repeat_interval: "12h" } };
    const grafana = createFakeGrafana({ contactPoints: ["owner-mail"] });

    const result = await applyGrafanaResources({ url: URL_BASE, token: TOKEN, rules: { ...RULES, rules: [tuned] }, fetch: grafana.fetch });

    expect(result.steps.at(-1)).toBe(
      `rule "${WEB.title}" (web-silent): notifications first after 10s; new alerts every 1m; repeat every 12h`,
    );
  });

  it("refuses without writing when the contact point does not exist", async () => {
    const grafana = createFakeGrafana({ contactPoints: ["someone-else"] });

    const result = await applyGrafanaResources({ url: URL_BASE, token: TOKEN, rules: RULES, commit: true, fetch: grafana.fetch });

    expect(result).toEqual({
      kind: "refused",
      steps: [],
      problem: 'contact point "owner-mail" does not exist in Grafana; create it there first (it is never created here)',
    });
    expect(grafana.calls.every((call) => call.method === "GET")).toBe(true);
  });

  it("names the rules a commit updates and removes, and pauses every rule with paused", async () => {
    const grafana = createFakeGrafana({
      folders: new Set(["shop-alerts"]),
      contactPoints: ["owner-mail"],
      ruleGroups: new Map([["shop-alerts/shop", { rules: [{ uid: "web-silent" }, { uid: "made-in-ui" }] }]]),
      dashboards: new Set(["shop-overview"]),
    });

    const result = await applyGrafanaResources({
      url: URL_BASE,
      token: TOKEN,
      rules: RULES,
      dashboard: DASHBOARD,
      commit: true,
      paused: true,
      fetch: grafana.fetch,
    });

    expect(result).toEqual({
      kind: "applied",
      steps: [
        'rule group "shop": replaced (add worker-silent; update web-silent; remove made-in-ui), 2 rules paused, notifying "owner-mail"',
        'dashboard "Shop overview" (shop-overview): updated',
      ],
    });
    const group = grafana.state.ruleGroups.get("shop-alerts/shop") as unknown as { rules: { isPaused: boolean }[] };
    expect(group.rules.map((rule) => rule.isPaused)).toEqual([true, true]);
  });

  it("names the call and the status when Grafana fails, never the token", async () => {
    const grafana = createFakeGrafana({
      contactPoints: ["owner-mail"],
      failures: new Map([["PUT /api/v1/provisioning/folder/shop-alerts/rule-groups/shop", 400]]),
    });

    const result = await applyGrafanaResources({ url: URL_BASE, token: TOKEN, rules: RULES, commit: true, fetch: grafana.fetch });

    expect(result).toEqual({
      kind: "failed",
      steps: ['folder "Shop alerts" (shop-alerts): created'],
      problem: 'PUT /api/v1/provisioning/folder/shop-alerts/rule-groups/shop failed with HTTP 400: {"message":"forced failure"}',
    });
  });

  it("fails on a folder read it cannot interpret", async () => {
    const grafana = createFakeGrafana({ failures: new Map([["GET /api/folders/shop-alerts", 403]]) });

    const result = await applyGrafanaResources({ url: URL_BASE, token: TOKEN, rules: RULES, fetch: grafana.fetch });

    expect(result).toEqual({
      kind: "failed",
      steps: [],
      problem: 'GET /api/folders/shop-alerts failed with HTTP 403: {"message":"forced failure"}',
    });
  });

  it("reports an unreachable Grafana by its URL", async () => {
    const unreachable = (() => Promise.reject(new TypeError("fetch failed"))) as typeof fetch;

    const result = await applyGrafanaResources({ url: URL_BASE, token: TOKEN, rules: RULES, fetch: unreachable });

    expect(result).toEqual({ kind: "failed", steps: [], problem: `Grafana at ${URL_BASE} is unreachable: fetch failed` });
  });
});

describe("applyGrafanaResources timeout", () => {
  it("fails when Grafana never answers", async () => {
    const hanging = ((_url: string, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason as Error));
      })) as typeof fetch;
    const result = await applyGrafanaResources({ url: URL_BASE, token: TOKEN, rules: RULES, fetch: hanging, timeoutMs: 20 });
    expect(result.kind).toBe("failed");
  });
});
