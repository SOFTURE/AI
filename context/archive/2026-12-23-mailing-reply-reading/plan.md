# Plan: mailing-reply-reading

## Approach
Two phases, a failing test first in each.

## Phases
### Phase 1: the sender's own text wherever it stands
- Tests (red first): an answer below a quote and between quoted lines is kept (and read as `opt-out`); a wrapped
  attribution over two lines is cut; an Outlook-style original after `From:` still goes; the existing cases and the
  linear-time case still pass.
- `stripQuotedText` walks the lines once: quoted lines go; a marker (alone or wrapped over up to three lines) is an
  attribution when the next non-empty line is quoted, else the rest goes; a signature is skipped up to the next quote.
- Done when: `npx vitest run modules/mailing/tests/replies.test.ts` passes.

### Phase 2: a delay notice is not a bounce
- Tests (red first): a mailer-daemon report with subject "Delivery Status Notification (Delay)", one with
  `Action: delayed` in the text, and the other common delay subjects read as `auto-reply`, `isBounce` false; a failure
  report stays `bounce`; the job path does not suppress on a delay.
- `isDelayNotice` (subject pattern, `Action: delayed` line scan), `isBounce` excludes it, `classifyReply` puts a
  delay with automatic replies; export; README, CHANGELOG `## Unreleased`.
- Done when: `npx vitest run modules/mailing` passes; typecheck, lint green.

## Progress
- [x] Phase 1: the sender's own text wherever it stands (f1dbee4; red first: 4 new tests failed, the bottom-posted opt-out read as `""`; after: `npx vitest run modules/mailing` 1023 passed)
- [x] Phase 2: a delay notice is not a bounce (e64eaae; red first: `isDelayNotice` missing, and the job-path test failed without the source change; after: `npx vitest run modules/mailing` 1026 passed, typecheck, ESLint and language gate green)
