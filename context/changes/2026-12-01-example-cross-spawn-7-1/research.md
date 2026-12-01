# Research: example-cross-spawn-7-1

## Findings
- `examples/next-app/package-lock.json` holds one `node_modules/cross-spawn` entry, 7.0.6, required by
  `node_modules/@ai-sdk/mcp` as `^7.0.6`. 7.1.2 satisfies that range, so no override and no manifest change is needed.
- The root lockfile has `cross-spawn` 7.1.2 since PR #1583, with the same dependencies (`path-key` ^3.1.0,
  `shebang-command` ^2.0.0, `which` ^2.0.1) as 7.0.6, so the move adds or removes no other package.
- `npm update cross-spawn --package-lock-only` in `examples/next-app/` changes exactly the version, `resolved` and
  `integrity` lines of that entry.
- The example app is not a published package (no release); CI's example-app job installs from this lockfile and is
  the evidence that the app still builds and passes its tests.
