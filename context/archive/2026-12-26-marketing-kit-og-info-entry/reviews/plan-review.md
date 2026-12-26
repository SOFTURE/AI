# Plan review: marketing-kit-og-info-entry

Verdict: approve.

- Every proposal of the issue has a step: light entry (D1, D3), `/og` unchanged (D2), README (D5), run-time guard (D4).
- The guard checks what is loaded, not only the source text, and checks itself against `/og`, so a broken probe
  cannot pass silently.
- Moving the constants keeps one source of truth; the equality test pins that `/og` and `/og/info` agree.
- The built entry is checked too, since the bundler sees `dist/`, not `src/`.
