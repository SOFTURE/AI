# Plan review: security-csp-hash-policy

Verdict: approve. Nonce path keeps its output (existing tests pin it); the new builder shares defaults and checks, so
both shapes differ only in `script-src`. Hashing follows the browser rule (raw text, newline normalisation) and stays
on Web Crypto, so `/csp` remains edge-safe; `htmlparser2` is already a dependency. Leaving the cache-handler helper out
is within the issue ("optionally"). No findings.
