# Changelog

Newest first. Each version lists what changed for an app that uses `@softure-ai/privacy`. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done"). Versions before the first one below are described in their GitHub Releases (`privacy@x.y.z`).

## Unreleased

- **The GDPR export and erasure reach the consents of the account's address only once the account has proven it owns
  the address** (issue #1973): a provider identity that verified the same email, or the invitation mailed to it
  (`findVerifiedAccountEmail` of `@softure-ai/auth` 0.2.26). An account that only registered with a password gets, and
  erases, only the consents recorded under its own id. Requires `@softure-ai/auth` `^0.2.26`.
  - Migrate: upgrade `@softure-ai/auth` to 0.2.26 with this version.
- A rejected delete action (the network drops mid-submit, a stale action after a deploy) no longer crashes
  `DeleteAccountForm` to the error boundary: it shows the generic `core.unexpected` error (the password is never
  kept) and reports the cause with `console.error`. The form still posts without JavaScript. Needs `@softure-ai/ui`
  0.3.14 (`useGuardedActionState`). Migrate: update `@softure-ai/ui` to `^0.3.14`.

## 0.3.0

- **Breaking.** The key of an email subject (`{ email }`, stored in `consents.email_key`) is no longer a plain
  SHA-256 of the address: `getEmailKey(email, env?)` is base64url PBKDF2-HMAC-SHA256 of the trimmed, lowercased
  address (10 000 rounds, 32 bytes) keyed by the new `SOFTURE_EMAIL_KEY_SECRET` (at least 32 characters), the same
  derivation and secret as `@softure-ai/mailing`'s recipient key (issue #1418). Recording, reading, exporting or
  copying the consents of an email subject without the secret throws a `SoftureConfigError` naming the variable.
  - New exports in `/server`: `EMAIL_KEY_SECRET_ENV`, `MIN_EMAIL_KEY_SECRET_LENGTH`, `EMAIL_KEY_ITERATIONS`,
    `readEmailKeySecret`.
  - Migrate: set `SOFTURE_EMAIL_KEY_SECRET` (the same value as for `@softure-ai/mailing`) and never change it
    afterwards. Consents of email subjects recorded before keep their SHA-256 keys and match no address; consents of
    accounts (`{ userId }`) are unaffected.

## 0.2.5

- **Fix: the browser no longer blocks a deletion without a password when a provider is offered.** The password field of
  `DeleteAccountForm` was always required, so an account a provider created could not send the form to be told to
  sign in again. With a provider offered it is optional now; without one it stays required. Needs
  `@softure-ai/ui` 0.3.10.
  - Migrate: nothing.


## 0.2.4

- **An account a provider created can delete itself.** `deleteOwnAccount` takes an optional `sessionToken`: with an
  empty password, a provider sign-in (OpenID Connect or GitHub, `@softure-ai/auth`) that opened that session within
  the new option `deletion.recentSignInMinutes` (default 10) confirms the deletion; without one the result is the new
  code `privacy.reauthentication_required`. A typed password is checked as before. `deleteAccountAction` passes the
  request's session token. `DeleteAccountForm` takes a `reauthentication` prop, built by
  `getDeleteAccountReauthentication(<page path>)` from `/next`: one "Confirm with <provider>" button per linked
  provider (posting to auth's `oidcSignInAction`, back to the page), no password field right after that sign-in or
  when the app has no passwords. `PrivacyPage` passes it. `getDeletionReauthentication` (`/server`) gives the same
  facts outside Next. New copy: `delete.confirmWith`, `delete.confirmWithLead`, `delete.confirmedWith`,
  `errors.privacy.reauthentication_required`, optional in `PrivacyMessages` (a missing key reads English).
  - Needs `@softure-ai/auth` ^0.2.18.
  - Migrate: an app that composes `DeleteAccountForm` itself passes
    `reauthentication={await getDeleteAccountReauthentication("<its path>")}`; one that told provider accounts to set a
    password first can drop that note.

## 0.2.3

- Runs on Cloudflare Workers (runtime-providers RP-7): the manifest lists `runtimes: ["node", "workers"]` and the
  entries `.`, `./server`, `./next`, `./ui` are declared Workers-safe (`softure.workers`). Request-path code reaches the database through
  `@softure-ai/db/request` (db `^0.1.15`); the CLI keeps the root entry.
  - Migrate: nothing.

## 0.2.2

- **Dependencies:** `zod` ^4.6.7 (was ^4.6.5), so a fresh install takes the fixed zod release.

## 0.2.1

- `copyAccount` and `createCopyAccountScript` also compare the app's drizzle journals before copying (#572): every
  ledger table in the `drizzle` schema (`drizzle.__drizzle_migrations` and any second `migrationsTable` of
  `drizzleAppMigrations`). A drizzle migration on one side only, or with another hash, refuses with
  `privacy.copy_ledger_mismatch`, writes nothing, and the detail names it as
  `drizzle.<table>#<created_at> only in the target` (or `has another checksum`). A database without the `drizzle`
  schema behaves as before; `ledger: "ignore"` skips both checks. Migrate: an app that wraps the copy script's `run`
  to compare `drizzle.__drizzle_migrations` itself can drop that wrapper and call the script directly. A journal kept
  in a custom `migrationsSchema` is not compared; keep that wrapper only for such a journal.

## 0.2.0

- **Breaking (#446):** the built-in `pl` dictionary is gone; English is the only built-in copy and the fallback for
  every other locale, which is now any BCP 47 tag. Migrate: an app that shows Polish keeps its own translation and
  passes it as the overrides for its locale, `privacy({ messages: { pl: myTranslation } })`; a key it leaves out reads
  English.
- README: `DeleteAccountForm` follows `UiLocaleProvider` when given no `locale`; server components keep the prop
  (#435).

## 0.1.13

- The `@softure-ai/ui` peer range also accepts 0.2.0.

## 0.1.12

- `copyAccount` refuses with `privacy.copy_ledger_mismatch` when the source's and the target's migration ledgers
  (`softure.migrations`) differ, naming the differences; a column only the target had took NULL silently before.
  `ledger: "ignore"` opts out (#376).
- `copyAccount({ newEmail })` gives the account another address in the target, in the same transaction: its
  `auth.users` row and its email-keyed consents are written with it. The existence check uses the new address (#376).
- `createCopyAccountScript`: `--to=<URL>` (or `--to-file`) copies into another database instead of the app's, with
  the same dry run (needs the `@softure-ai/ops` release that passes `{ commit }` to scripts); `--new-email=<address>`;
  options `ledger` and `openTarget` (#376).

## 0.1.11

- A legal document can be declared with its change history: `documents: [{ id, history: [{ date, summary,
  version? }] }]`. Its version is the newest entry's (`version`, else the date); a `version` declared next to the
  history must equal it, and duplicate or impossible dates, empty summaries and empty histories fail at startup.
  `getLegalDocument(config, id).history` lists the entries newest first (empty for `{ id, version }`, which parses
  as before) (#325).
- `getDocumentVersionAt(config, id, at)` in `/server`: the version in force on a calendar day or at an instant (the
  day in the config's time zone); `undefined` before the first entry. `importConsent` without `documentVersion`
  records that version for a document with a history (#325).
- `LegalDocument` takes `document={getLegalDocument(config, id)}` in place of `version`, `effectiveFrom` and
  `changes`: the version line and the change history come from the declaration (#325).
- `createCopyAccountScript({ exclude?, include?, onMissingReference? })` in the new `/scripts` entry: `copyAccount`
  as a safe ops script, `--from` (or `--from-file`) the source database, `--user` or `--email` the account, dry run
  unless `--commit`, into the app's database. `@softure-ai/ops` is an optional peer dependency for it (#325).
- Reads driver errors with `findDriverError` from `@softure-ai/db` instead of a private copy. Same behaviour;
  requires `@softure-ai/db` `^0.1.7` (#313).
- `formatLegalDate` (`/ui`) uses core's `isCalendarDay` and `formatCalendarDay`; same output, other text still
  shown as given. Requires `@softure-ai/core` `^0.1.9` (#312).
- `PRIVACY_RATE_LIMIT_BUCKETS` declares `key: "account"` on `privacy-export` and `privacy-delete` (security 0.1.8
  bucket kinds).
- Requires `@softure-ai/security` `^0.1.8`: earlier versions refuse the `key` field.

## 0.1.10

- The export file name's day (`account-data-YYYY-MM-DD.json`) comes from `toCalendarDay` in `@softure-ai/core`
  instead of a local `en-CA` formatter. Same names; requires `@softure-ai/core` `^0.1.7` (#270).

## 0.1.9

- `copyAccount({ from, to, userId, commit?, exclude?, include?, onMissingReference? })` in `/server` copies one account
  with every row it owns from one database to another. The rows are found through foreign keys (CASCADE, RESTRICT or
  NO ACTION, transitively, from `auth.users`), plus the account's email-keyed consents, so module and app tables need
  no list. Values travel as text with their types (a `timestamptz` keeps its microseconds, NULL stays NULL); the copy
  is verified against the target and is a dry run unless `commit: true`. Refusals return `{ error, detail }` and write
  nothing (README section 11).
- `LegalFooter` takes `as="p"` or `as="span"`: an inline form for a line of text inside the app's own footer or form,
  with the links and separators as inline content (no `nav`, `ul` or `li`), the separator read as text (default
  `" · "`) and the `note` as a `span` after the links. The list form stays the default.
- `LegalDocument` names its contents navigation by an id from `useId()`, so two documents on one page no longer share
  `legal-contents-title`. `changesId` sets the change history anchor (default `legal-changes`), and `as` sets the root
  element (`article` default, `div`, `section`).

## 0.1.8

- `importConsent(ctx, { ...RecordConsentInput, recordedAt, documentVersion? })` records a consent or withdrawal given
  before the app adopted the ledger: at a past time (not after now) and, optionally, to an older document version,
  which `hasConsent` reads as not current.

## 0.1.7

- `LegalDocument` fits a page frame that owns the title: `title` is optional (no `<h1>` without it), and the meta line
  is either `version` + `effectiveFrom` as before or the app's own `meta` node (`meta={null}` for none). The `<header>`
  renders only when it has content.
- Change history entries may leave out `version` and `date`; the entry is then its summary alone.
- `LegalDocument` takes `contentsTitleAs` (`h2`, `h3`, `p`) and `listChangesInContents`, and wraps the sections and
  the history in a new `body` slot (one more `div`; the default classes keep the spacing), so the contents can sit in
  a side column.
- `LegalFooter` takes `as` (`footer`, `div`, `nav`) to fit inside the app's own footer, and an optional `separator`
  between links (new `separator` slot).

## 0.1.6

- Adapters use the configured database handle; `@softure-ai/ui` is a peer dependency.
