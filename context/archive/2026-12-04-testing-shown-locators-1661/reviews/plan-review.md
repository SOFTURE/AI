# Plan review: testing-shown-locators-1661

Verdict: approve. The plan follows the issue's three asks and its exemptions. `shown` is the issue's one-liner, so the
helpers and apps share one definition. The rule needs type information because helpers name their page freely; it
reads typescript-eslint's parser services directly instead of adding `@typescript-eslint/utils` as a new peer, and
stays silent without types (JavaScript files). Turning it on by default in the fixtures block is a lint break for
apps that read page-level locators, which the minor and the migration line cover, with an opt-out. The red test
reproduces the duplicate with a static `<div hidden>` copy, which is what React leaves in the DOM during the swap.
