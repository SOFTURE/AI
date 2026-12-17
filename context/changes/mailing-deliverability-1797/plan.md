---
change_id: mailing-deliverability-1797
status: in_progress
---

# Plan: mailing deliverability (issue #1797)

Input: change.md, research.md. Complexity: large (one package: a parser, two DNS checks, an SMTP probe, a migration,
metrics, a jobs handler and a UI section).

## Phase 1: schema (migration 0007)

Files: `migrations/0007_create_deliverability.sql`, `src/schema.ts`, `module.json` (tables), `src/server/health.ts`.

1. `dmarc_reports` (PK `org_name`, `report_id`), `dmarc_records` (PK `org_name`, `report_id`, `row_index`),
   `deliverability_events` (PK `kind`, `scope`, `recipient_key`; kind `bounce | reply | complaint`),
   `deliverability_checks` (PK `check_id`; status, finding, value, checked_at, changed_at).
2. `deliveries.recipient_group` (nullable, a short slug) and an index on sent rows by `finished_at`.

## Phase 2: recipient groups in the ledger (TDD)

Files: `src/recipient-groups.ts` (new), `src/options.ts` (`recipientGroups`), `src/server/deliveries.ts`.

1. Tests first: `getRecipientGroup` maps gmail.com / googlemail.com to `gmail`, hotmail / outlook / live to `outlook`,
   icloud / me / mac to `icloud`, yahoo to `yahoo`, regional free mail (wp.pl, onet.pl, gmx.de, ...) to `free-mail`,
   the app's own sender domains to `own`, the rest to `other`; `mailing({ recipientGroups })` replaces the map.
2. `claimDelivery` writes the group on insert; `deliverOnce` tests read it back.

## Phase 3: DMARC reports (TDD)

Files: `src/deliverability/xml.ts`, `unpack.ts`, `dmarc-report.ts`, `dmarc-store.ts`; fixtures in
`tests/fixtures/dmarc/` (Google-, Microsoft- and Yahoo-shaped reports on documentation domains and IPs).

1. Tests first: each fixture parses (plain XML, `.gz`, `.zip` stored and deflated with a data descriptor); a DOCTYPE,
   a non-report, a missing `report_id`, a bomb over the size cap are refused with a code; entities decode.
2. `ingestDmarcReport(ctx, bytes)` stores the report and its rows once (`stored` / `duplicate`);
   `getDmarcSummary(ctx, { from, to })` gives per-day messages, pass rate and failing sources.

## Phase 4: blocklists (TDD)

Files: `src/deliverability/blocklists.ts`.

1. Tests first with an injected `resolve4`: listed, clean (NXDOMAIN), a refused list (`127.255.255.254`, SURBL's
   `127.0.0.1`, a test entry that answers nothing) makes every target `unknown`; IPv4 and IPv6 query names; the cache
   answers within its TTL and asks again after it.

## Phase 5: address verification (TDD)

Files: `src/deliverability/verify-address.ts`, `smtp-probe.ts`; the probe tests use a local SMTP server.

1. Tests first: bad syntax undeliverable; disposable risky; no MX with an A record deliverable through the A host; no
   MX and no A undeliverable; null MX undeliverable; a resolver error unknown; probe accepted deliverable, `550`
   undeliverable, catch-all risky, `450` unknown, a silent server unknown after the timeout.

## Phase 6: metrics, grading, refresh and alerts (TDD)

Files: `src/deliverability/events.ts`, `metrics.ts`, `grading.ts`, `refresh.ts`, `checks.ts`.

1. Tests first: `recordBounce` / `recordReply` / `recordComplaint` are idempotent per scope and recipient; the daily
   rates per group from the ledger and the events; grades at the thresholds and `n/a` below the sample floor;
   `refreshDeliverability` stores DNS, blocklist, metric and DMARC checks and calls `onDeliverabilityAlert` once when
   a check turns `bad` (not again while it stays bad).

## Phase 7: jobs and the admin section

Files: `src/jobs/deliverability-job.ts`, `src/jobs/index.ts`, `src/next/deliverability-health.tsx`,
`src/next/index.ts`, `src/messages/en.ts`.

1. `deliverabilityJobSchedules` (`mailing.deliverability`, every 6 hours) and
   `defineDeliverabilityJobHandler(options)`.
2. `getDeliverabilityHealth(ctx)` and the `DeliverabilityHealth` section: one row per check, status, finding and time;
   copy in the dictionary; guarded by the architecture test.

## Phase 8: docs

`README.md` (a Deliverability section), `CHANGELOG.md` `## Unreleased`, `package.json` (`./deliverability` export,
description), `module.json` tables.

## Decisions (auto)

- Own XML and ZIP readers: DMARC XML is small and regular; a reader without DTD support cannot be tricked into
  entity expansion, and the ZIP reader needs only the central directory and `zlib`. No new dependency.
- Decompressed reports are capped (default 10 MB); a bigger one is refused as `too-large`.
- The ledger stores a provider group, not the domain: a business domain would identify the recipient's company.
- Events are idempotent per kind, scope and recipient, so a second bounce report for the same mail counts once.
- A check's status is `ok | warn | bad | n/a | unknown`; the alert fires on the change into `bad` only.
- The probe never sends `DATA`; it is off unless the app passes `smtpProbe`.

## Progress

- [x] Phase 1: schema (feat commit on claude/project-thread-htmfkg; `npx vitest run modules/mailing`: 31 files, 830 tests green)
- [x] Phase 2: recipient groups in the ledger (feat commit on claude/project-thread-htmfkg; `npx vitest run modules/mailing`: 31 files, 830 tests green)
- [x] Phase 3: DMARC reports (feat commit on claude/project-thread-htmfkg; `npx vitest run modules/mailing`: 31 files, 830 tests green)
- [x] Phase 4: blocklists (feat commit on claude/project-thread-htmfkg; `npx vitest run modules/mailing`: 31 files, 830 tests green)
- [x] Phase 5: address verification (feat commit on claude/project-thread-htmfkg; `npx vitest run modules/mailing`: 31 files, 830 tests green)
- [x] Phase 6: metrics, grading, refresh and alerts (feat commit on claude/project-thread-htmfkg; `npx vitest run modules/mailing`: 31 files, 830 tests green)
- [x] Phase 7: jobs and the admin section (feat commit on claude/project-thread-htmfkg; `npx vitest run modules/mailing`: 31 files, 830 tests green)
- [x] Phase 8: docs (feat commit on claude/project-thread-htmfkg; `npx vitest run modules/mailing`: 31 files, 830 tests green)
