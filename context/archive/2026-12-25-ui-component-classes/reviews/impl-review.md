# Implementation review: ui-component-classes

Verdict: approve.

- Acceptance of #2044: the default `Button` renders `sft-button sft-button-md sft-button-primary` (43 characters),
  `IconButton` 57 (82 bordered), the `ConfirmActionButton` triggers 57 and 42; `tests/component-classes.test.tsx`.
- Look unchanged: master build (0.3.14) and this build rendered side by side in Chromium (every variant x size,
  disabled, pending, link, full width + wrap, icon tone x size x bordered x pressed x disabled, a slot `sft:-mr-1.5`,
  both ConfirmActionButton triggers), rest, hover and focus-visible, light and dark: 474 case-states with identical
  computed styles (39 properties on the root and its icon), byte-identical screenshots.
- Found while comparing: a package utility passed as a slot class that sets the same property as the default (a
  test case with `sft:rounded-card`) used to lose to the default by Tailwind's sort order and now wins. No package
  source passes such a conflicting slot class (Modal `sft:-mr-1.5`, install prompt `sft:absolute …`, invitation
  `sft:min-h-11` compared or set other properties); recorded in the CHANGELOG.
- `buildCss`/`buildStylesInput` take the rules from the root module, so the theme packages' test builds
  (`theme-flat-paint` chat-browser, `theme-notion` bridge page) keep working without a change; a missing rule set
  throws instead of rendering unstyled buttons.
- Gates: `npm run typecheck` clean, ESLint on the touched trees clean, `npm run lint:language` clean, ui suite 714
  tests green, dependents (billing, auth, waitlist, alerts, blog, privacy, feature-switches, mcp-access, drafts,
  charts, testing, theme-flat-paint) 3877 green, `npm run build -w @softure-ai/ui`: 8.2 kB gzip (was 7.4).
