# Plan review: mailing-reply-reading

Verdict: approve.
- Deciding a marker by the line that follows it keeps both reply styles right: a Gmail attribution followed by a
  quote drops only itself, an Outlook header followed by the unquoted original still ends the own text, so our own
  mail never becomes the sender's words.
- The wrapped-attribution window is bounded (three lines) and refuses to swallow a line when a later line is a marker
  by itself, so a sender's sentence starting with "On" stays.
- A delay as `auto-reply` needs no schema or type change and keeps the suppression only for failures.
- Each phase starts red with the issue's own examples; the linear-time test guards the hostile-input rule.
