# Research: ui-component-classes

## Where the classes come from
- `foundation/ui/src/ui/button.tsx`: `Button`/`ButtonLink`/`ButtonAnchor` join `BASE + SIZE + VARIANT + WIDTH + WRAP`
  (`getButtonClass`, also exported for apps and used by `DisclosureMenu`'s trigger); `IconButton` joins
  `ICON_BASE + ICON_SIZE + ICON_TONE + ICON_PRESSED + ICON_BORDER`. `ConfirmActionButton` renders these two.
- `scripts/build-css.mjs` compiles `styles.css` with the Tailwind 4 CLI from the `sft:` classes found in `src/ui`, all
  inside `@layer softure`; tests in `tests/styles.test.ts` check layer order, that every scanned class has a rule, that
  only prefixed selectors are generated, and the 20 kB gzip budget.

## Can the package generate component classes?
- Prototype (Tailwind 4.3.5 CLI, same `@theme inline reference prefix(sft)` setup): `:where(.sft-icon-button) { @apply
  sft:m-0 sft:[&>svg]:size-4 sft:aria-pressed:not-disabled:hover:bg-accent-fill … }` compiles to nested rules with the
  same declarations and selectors as the utilities. So the utilities stay the single source.

## Cascade
- App classes sit in later layers (`components`, `utilities`) and win whatever the specificity: unchanged.
- Inside `@layer softure` other ui components pass `sft:` utilities as slot classes to these buttons: `Modal`'s close
  (`sft:-mr-1.5`, against the base `sft:m-0`) and the install prompt's close (`sft:absolute …`). A component rule of
  plain class specificity emitted after the utilities would beat `-mr-1.5`. Wrapping each rule's class in `:where()`
  removes exactly one class from every rule's specificity: the rules keep their order among themselves (every rule
  loses the same amount) and any utility passed alongside always wins, as it did before.
- Within the component rules the same property is set twice only by base vs modifier (`border-transparent` vs the
  bordered colour) and base vs pressed hover; modifiers are emitted after the base, and pressed hover keeps its higher
  specificity (attribute + pseudo-classes).

## Consumers
- `theme-flat-paint` passes unprefixed app classes (later layer): unaffected. `theme-notion`/`theme-flat-atlas` have
  their own buttons. `modules/waitlist` tests read `sft:w-full` on a full-width button: kept as a utility.
- Tests that read button utilities: `tests/adoption-components.test.tsx` (ink variants), `tests/button.test.tsx`.
