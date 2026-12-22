# Plan review: analytics-funnel-rate-limit

Verdict: approve. The limit is keyed by step only, so the module still stores no visitor data, and a
rejected request costs no database write. The answer over the limit matches every other ignored input.
The option defaults on, which is the point of the rule; `false` keeps an escape for an app with its own
limiter in front. Each behaviour has an exact test driven by the test clock. No new dependency.
