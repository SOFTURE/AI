# Plan review: pwa-share-target-cross-site

Verdict: approve. The check sits before `getUser`, the body and the sign-in redirect, so neither a signed-in nor a
signed-out share from another site reaches `handle`, also later through the sign-in resume. The share sheet (`none`),
the sign-in resume (`same-origin`) and clients without the header keep working, and the test helper's two paths fall in
those cases. Every case has an exact test; no type or option changes, so a patch release fits.
