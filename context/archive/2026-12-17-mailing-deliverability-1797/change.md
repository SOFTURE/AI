---
change_id: mailing-deliverability-1797
title: "mailing: deliverability (DMARC reports, blocklists, address verification, rates) (issue #1797)"
status: archived
roadmap_item: null
issue: 1797
branch: claude/project-thread-htmfkg
created: 2026-12-17
updated: 2026-12-17
archived_at: 2026-12-17
---

## Intent

Close [issue #1797](https://github.com/SOFTURE/AI/issues/1797): `@softure-ai/mailing` checks the sender's DNS
(`checkSenderDns`) but sees nothing after a send. An adopting app that does cold outreach needs to see early whether
its domain is in trouble. Add a deliverability extension in `@softure-ai/mailing/deliverability`:

- DMARC aggregate reports (rua): XML, `.zip` and `.gz` bytes parsed into records and stored idempotently (unique per
  report and row); pass rate and failing sources per day.
- Blocklists: DNSBL / RHSBL checks of the sending domains and IPs (Spamhaus ZEN and DBL, SURBL by default,
  configurable), the list's test entry checked first so a refused or public-resolver answer reads as `unknown`, never
  `clean`; cached with a TTL.
- Address verification: syntax, MX (or A fallback), disposable domains, an optional SMTP `RCPT TO` probe with a
  timeout and catch-all detection; `deliverable | undeliverable | risky | unknown`, never a hard fail on a DNS hiccup.
- Metrics: send, bounce, reply and complaint rates per day and per recipient mailbox provider group (configurable),
  graded `ok | warn | bad | n/a` by thresholds with a minimum sample. Sends come from the delivery ledger; bounces,
  replies and complaints from events the app reports (`recordBounce`, `recordReply`, `recordComplaint`).
- A jobs schedule that refreshes DNS, blocklists and grades; an admin page section with the health list; an
  `onDeliverabilityAlert` hook when a check turns bad.

## Context

Labels: `pkg: mailing`. Shared groundwork for an adopting app (a lead generator sending cold outreach from Google
Workspace). Based on the branch of PR #1807 (#1796, providers); one-to-one sending (#1795) runs in parallel and will
report bounces and replies through `recordBounce` / `recordReply`. The admin page itself is #1804; this change ships
the section it mounts. No version bump here: the coordinator releases mailing in the next combined release.

## Constraints

- No external calls in tests: injected resolvers and a local SMTP server.
- No new runtime dependency: the XML and ZIP readers are small, linear and bounded (no DTD, a decompressed-size cap).
- Recipients stay keys in the database: the ledger and the event table store the recipient key and a coarse provider
  group (`gmail`, `outlook`, ...), never an address or a business domain.
- Nothing of a mail or an address reaches a log.

## Notes

- Framing: skipped. The issue names the problem, every part and the done criteria.

## Decisions (auto)

- The deliverability settings (blocklists, thresholds, the alert hook) are options of `refreshDeliverability` and its
  jobs handler, not of `mailing({ ... })`; only the recipient groups go to `mailing({ recipientGroups })`, because the
  ledger writes the group when it claims a delivery.
- The admin section is a component and a read (`DeliverabilityHealth`, `getDeliverabilityHealth`) that the admin page
  of #1804 mounts; this change ships no page of its own.

## Done

- `@softure-ai/mailing/deliverability`: `parseDmarcReport` / `ingestDmarcReport` / `getDmarcSummary` (XML, gzip, ZIP;
  stored once), `checkBlocklists` with the test-entry guard and `createBlocklistCache`, `verifyAddress` with
  `probeMailbox`, `recordBounce` / `recordReply` / `recordComplaint`, `getDeliverabilityCounts` and the grades,
  `refreshDeliverability` with `onDeliverabilityAlert` and stored checks.
- `mailing({ recipientGroups })`; the ledger stores the recipient's provider group (migration 0007).
- `deliverabilityJobSchedules` and `defineDeliverabilityJobHandler` in `./jobs`; `DeliverabilityHealth` in `./next`.
- README section, migration table, options row and limitations; CHANGELOG `## Unreleased`.
