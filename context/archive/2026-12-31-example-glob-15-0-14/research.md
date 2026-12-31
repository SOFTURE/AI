# Research: example-glob-15-0-14

## Findings
- `examples/next-app/package-lock.json` holds one `node_modules/glob` entry, 14.0.6 (dev), required only by
  `@opennextjs/cloudflare` 1.21.1 (`^14.0.6`; its latest 1.21.2 asks the same). The app's `package.json` sets
  `overrides.glob: "^14.0.2"` (change example-minimatch-1319).
- Open alerts on that glob: #77 (`>= 9.2.0, < 15.0.14`), #74 (`>= 10.4.0, <= 15.0.4`), #71 (`>= 14.0.0, < 14.0.9`),
  #70 (`>= 14.0.6, < 14.0.8`). Only glob 15.0.14 or newer is outside all four; the newest is 15.0.20 (asks
  `minimatch ^11.0.31`, `path-scurry ^4.1.8`, node `20 || >=22`).
- glob 15's breaking changes (changelog): path-scurry 4 without `minipass`/`lru-cache`, node 20+, the stream APIs
  removed, iterators instead of generators. `@opennextjs/cloudflare` 1.21.1 calls only `glob()` and `globSync()`
  with `cwd`, `absolute`, `ignore`, `nodir`, `windowsPathsNoEscape` and `withFileTypes` (then `isFile()` and
  `fullpath()` on the `Path`), all kept in 15.
- Precedent: change example-minimatch-11-0-25 (PR #2156) raised an override floor in the same lockfile, said `Refs`
  rather than `Closes`, and released nothing.

## Options
1. Override `glob` to `^15.0.14`, a major above the consumer's `^14.0.6`: closes all four alerts; the consumer's calls
   are compatible.
2. Stay on 14.x: closes #70 and #71 only; #77 and #74 have no 14.x fix.

Recommended: option 1.
