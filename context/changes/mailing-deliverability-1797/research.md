---
change_id: mailing-deliverability-1797
---

# Research: mailing deliverability

## The package today (PR #1807 branch, 47bb258)

- `checkSenderDns(domain, options)` reads SPF, DKIM and DMARC with injectable resolvers and never throws; findings
  `pass | warn | fail`. `getSenderDomain` gives a sender's domain. `GOOGLE_WORKSPACE_DNS` holds the Workspace options.
- The ledger (`mailing.deliveries`) stores the recipient key (`getRecipientKey`, PBKDF2 keyed by
  `SOFTURE_EMAIL_KEY_SECRET`), never the address; a `sent` row has `finished_at`. Nothing tells the recipient's
  mailbox provider, so per-provider rates need a group column written at claim time (`claimDelivery`).
- Migrations are numbered SQL files under `migrations/` (last: 0006); `schema.ts` types them for drizzle. Tests run on
  PGlite (`createTestDatabase`), so SQL must work there (no extensions).
- `./jobs` holds the jobs adapter (optional peer `@softure-ai/jobs`); other packages export ready-made schedules
  (`alertsJobSchedules`) that an app spreads into `jobs({ schedules })`.
- Admin pages elsewhere (jobs, alerts) are server components with a panel guard; mailing has none yet (#1804). Copy
  lives in `src/messages/en.ts`, and `tests/architecture.test.ts` guards `src/next` markup (no inline copy, only ui
  classes).
- `tests/repo/workers-entries.ts` allows `node:dns`, `node:net` and `node:zlib` in Workers entries.

## DMARC aggregate reports (RFC 7489 appendix C)

- `<feedback>` with `report_metadata` (`org_name`, `email`, `report_id`, `date_range/begin|end` in Unix seconds),
  `policy_published` (`domain`, `p`, `sp`, `pct`, `adkim`, `aspf`) and `record`s: `row` (`source_ip`, `count`,
  `policy_evaluated` with `disposition`, `dkim`, `spf`), `identifiers` (`header_from`, optional `envelope_from`) and
  `auth_results` (`dkim`* and `spf`* with `domain` and `result`).
- Google sends `.zip` (one XML file), Microsoft (Outlook.com, "Enterprise Outlook") `.gz` with a namespaced
  `<feedback xmlns=...>`, Yahoo `.gz` or `.zip`. Some reporters add `<version>` and `extra_contact_info`.
- A message passes DMARC when the evaluated DKIM or SPF result is `pass` (aligned).
- ZIP: an end-of-central-directory record locates the central directory, whose entries give the method (0 stored,
  8 deflate), sizes and the local header offset; local headers may defer sizes to a data descriptor (bit 3), so the
  central directory is the source of sizes. Node's `zlib.inflateRawSync` / `gunzipSync` take `maxOutputLength`.

## Blocklists

- DNSBL: reversed IPv4 octets (IPv6 nibbles) under the zone; RHSBL: the domain under the zone. An `A` answer in
  `127.0.0.0/8` means listed; NXDOMAIN means not listed.
- Spamhaus answers `127.255.255.252` (typo), `.254` (query through a public / open resolver), `.255` (excessive
  queries) instead of data; test entries: `127.0.0.2` for ZEN, `dbltest.com` for DBL. SURBL answers `127.0.0.1` when
  it blocks the resolver; test entry `test.surbl.org`.
- So a list is trusted only after its test entry answers as listed through the same resolver; anything else makes
  every target of that list `unknown`.

## Address verification

- Syntax: the package's `isSingleAddress`. MX (RFC 5321 §5.1): no MX means the A/AAAA host; a null MX (RFC 7505)
  means no mail. A resolver error (SERVFAIL, timeout) is `unknown`, never `undeliverable`.
- SMTP probe: banner 220, `EHLO`, `MAIL FROM`, `RCPT TO` (250/251 accepted, 550/551/553 rejected, 4xx temporary),
  then a random local part on the same domain: accepted means catch-all (`risky`). `QUIT` without `DATA`. Port 25 is
  blocked on many hosts, so the probe is optional and a timeout reads as `unknown`.

## Rates and thresholds

- Google's sender guidelines: spam complaint rate under 0.1%, never 0.3% or more. Bounce rates above 2% hurt, above
  5% are a red flag for most providers. DMARC pass rate should stay near 100% for own sources.
