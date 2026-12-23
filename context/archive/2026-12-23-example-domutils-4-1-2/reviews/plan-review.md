# Plan review: example-domutils-4-1-2

Verdict: approved. Dropping stale lockfile entries of the packed workspace packages and letting npm re-read their
manifests is the smallest change that removes the vulnerable parents; the third-party moves it brings are bounded by
the packages' own ranges and match the root lockfile. The example-app CI jobs, which install from this lockfile and run
the app, are the evidence.
