# Plan review: crawler-robots-unreachable-not-cached

Verdict: approve. Without a cache entry each transient retry makes a real read, so a task's retries match real
attempts again; the shared in-flight read still stops a burst. The crawl test drives the whole retry path with the
test clock. Disallow-all over the cap never fetches a page the site's rules might forbid.
