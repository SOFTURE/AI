# Plan review: connections-mailing-user-agent

Verdict: approve. The fakes enforcing GitHub's rule make every existing GitHub App and token test a regression test,
so the red state is the current suite. The default never overrides a caller's header, so apps that already wrap
`fetch` keep their own value. Leaving core alone avoids a conflict with #1965 and keeps both releases patch-or-minor
of their own packages: a new optional option is a minor for connections (0.x) and mailing.
