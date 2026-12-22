# Implementation review: marketing-kit-estimate-local-clips

Verdict: approve. `estimateFootageFilm` maps every clip to a local file before probing and refuses a URL clip with no
checked copy, so neither estimate reads a URL; the test counts requests on a local server and sees none, both
without a copy (refused) and with one (priced from the copy). TSDoc, README and CHANGELOG say an app runs
`prepareFootage` before estimating a film with URL clips.
