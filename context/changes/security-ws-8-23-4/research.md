# Research: security-ws-8-23-4

## Findings
- The root `package-lock.json` holds one `node_modules/ws` entry, 8.23.2, inside both advisories' range
  `>= 8.0.0, < 8.23.4`. No other `ws` copy is in the lockfile, and no root override pins it.
- Consumers: `happy-dom` (`^8.21.0`) and `puppeteer-core` (`^8.22.0`), both development tooling of this
  repository. No workspace package declares `ws` in `dependencies` or `peerDependencies`.
- `ws` 8.23.4 is the latest release (npm `latest`); it has no dependencies and the same engines (`node >=10.0.0`),
  and both consumer ranges accept it.
- Only the root lockfile changes, so no published package's ranges move and no release follows.
