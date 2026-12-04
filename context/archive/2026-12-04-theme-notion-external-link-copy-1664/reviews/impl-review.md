# Implementation review: theme-notion-external-link-copy-1664

Verdict: approve. Only the hidden hint reads the context, through the client `ExternalLinkHint`, so `ExternalTextLink`
and `ListEntry` stay Server Components and `linkComponent` and slots from a Server Component keep working. The
`ExternalLinkMessages` type and `describeExternalLink` moved to a plain `describe-external-link.ts` and are re-exported
from `ExternalLink.tsx`, so the import surface is unchanged and there is no module cycle. The provider merges a partial
over the parent copy (nested providers compose), and a per-link `hint` still wins, as the tests show for both
components. `text-inherit` keeps plain prose unchanged (body colour) and keeps a toned line's colour; the parity
fixture, the refreshed `gallery.png` and axe (contrast of the red link included) pin it. The client module exports
only components, as the repository test requires. README, CHANGELOG `Unreleased` and the artifact describe the same
behaviour. No findings.
