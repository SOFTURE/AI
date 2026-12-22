# Plan review: metering-budget-lock-test

Verdict: approve. The blocker makes the interleaving deterministic: without the advisory lock all reservations read
before any insert lands, so the test cannot pass by luck, and with it they are serialised. The harness follows the
billing module's, so CI's postgres service and the `CI` guard already cover it. Moving the constants is a refactor
with the existing input tests as its proof. No exported API changes; no release is needed.
