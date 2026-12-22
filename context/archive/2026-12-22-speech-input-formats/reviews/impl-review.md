# Implementation review: speech-input-formats

Verdict: approve. The diff matches the plan: the decode call carries both whitelists before `-i`, for file and bytes
inputs alike; the chunk encoding call is unchanged. The refused input exits non-zero and maps to the existing
`speech.unsupported_format`, and the temporary folder is removed on that path. Common upload formats were decoded
through the whitelist by hand. CHANGELOG 0.2.1 and the README error table say what an app sees.
