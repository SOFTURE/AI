# Plan review: pwa-share-resume-host-cookie

Verdict: approve. Reading only the `__Host-` name on https closes the planted cookie, since the browser refuses that
name from any other host; http keeps working for local development. Clearing only after a matching key keeps a second
tab's share. Each case has an exact test.
