# Plan review: pwa-pull-to-refresh

Verdict: approve with two adjustments, applied to the plan.
- The controller must not call `preventDefault()` before the gesture is decided as a downward pull, or a normal
  scroll that starts at the top would be blocked; the tests cover the slop and the sideways case.
- `isPullBlocked` reads `scrollTop` of every ancestor, not only declared scroll containers: a container that is not
  scrolled has 0, so the check stays cheap and needs no computed style.
Risks: the hook adds three window listeners in the installed app only; a page that scrolls inside an inner container
rather than the window still gets the pull at that container's top, which is the expected behaviour.
