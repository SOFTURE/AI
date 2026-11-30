# Plan review: testing-login-body-wait

Verdict: approve. Waiting for `Response.finished()` moves the server render out of the 5 s expect budget into the
test timeout, which is the cause the issue measures, with one line and no API change. Ignoring its return value keeps
the helper's contract (it asserts nothing about the outcome). The red test reproduces the failure without an app: a
body sent 5.5 s after the headers fails the current helper at the busy check and passes once the body is awaited.
A patch fits.
