# Implementation review: theme-notion-row-actions-touch-trigger

Verdict: approve. Two one-line changes: the trigger takes the existing `icon-touch-compact` size and the handle adds
`max-md:size-touch-target` next to `icon-sm`. Tests assert exact classes and `data-size`, written red first. The slot
fixture and the phone baselines changed only where the trigger and the handle render (gallery, `TableViewSettings`,
whose rows now give the handle 44 px on a phone). Desktop baselines are unchanged, which shows the `md` side kept its
sizes; Chromium measured 44/28 and 44/24. An app's own `className` still merges last. README and CHANGELOG
`Unreleased` describe the change. No new API, so a minor release fits.
