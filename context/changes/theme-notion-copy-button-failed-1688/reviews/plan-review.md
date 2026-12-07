# Plan review: theme-notion-copy-button-failed-1688

Verdict: approve. The outcome model and names (`onCopy`, `"copied" | "failed"`, `isIconOnly`, `data-copy-state`)
match `@softure-ai/ui`, so an app can move between the two without relearning them; `onCopied` stays, so 0.56.0
callers keep working. Keeping the label as `sr-only` content gives the icon-only button a name that equals its
announcement without `aria-label`. Re-exporting `toast` from the plain root module respects the client-module export
rule and ties the app's toasts to the theme's sonner store. The phase starts red and names its evidence. The release
plan avoids the 0.57.0 collision with the open PR from another project.
