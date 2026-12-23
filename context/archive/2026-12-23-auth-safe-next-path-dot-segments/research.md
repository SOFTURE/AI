# Research: auth-safe-next-path-dot-segments

- `toSafeNextPath` checks the raw candidate, then returns `url.pathname + search + hash` of `new URL(candidate, BASE)`.
  The WHATWG parser drops `.` / `..` segments (also `%2e`), so a raw path that passes can normalise to `//host`.
- Backslashes are refused in the raw input already, so the normalised path cannot hold one; the `/\` check on the
  result is kept as a cheap second line.
- Every caller gets the fix through this one function; no caller re-normalises the path.
