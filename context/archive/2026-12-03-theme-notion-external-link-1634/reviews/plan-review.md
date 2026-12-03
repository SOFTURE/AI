# Plan review: theme-notion-external-link-1634

Verdict: approve. The plan answers all three asks with optional additions, so every existing row renders exactly as
before (the slot fixture of the current cases must stay unchanged). One hint helper shared by the row and the text
link keeps the two looks and names in step. Putting the hint inside the link joins it to the accessible name, which is
what the acceptance test checks. Watch: the widened `ListEntryLinkComponent` type stays assignable from an app's
component that declares only `href`, `className` and `children`; the four `gallery.png` baselines regenerated with the
pinned Chromium; the new classes in the artifact's css.
