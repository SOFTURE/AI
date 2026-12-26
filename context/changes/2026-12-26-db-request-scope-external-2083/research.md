# Research: db-request-scope-external-2083

- `foundation/db/src/request-scope.ts`: `cache(() => new Map())` at module level; a render is detected by two calls
  giving the same map.
- `foundation/db/src/next-config/index.ts`: `NODE_EXTERNAL_PACKAGES = ["@softure-ai/db", "pg"]` for `host: "vps"`;
  `serverExternalPackages` works per package, so one entry of the package cannot be bundled while the rest stays
  external (the issue's first option would need a new package).
- React's client build exports `cache` as a pass-through and carries
  `__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE`; the server build (`react-server` condition) carries
  `__SERVER_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE`. The issue measured exactly this in a built app.
- App code is always bundled in the server layer, so a `cache` imported there is the real one: handing it to the
  package (the issue's second option) works on every host.
- `examples/next-app` builds with `host: "vps"` from packed packages and runs its Playwright e2e on `next start`: a
  real production build where the package is external (the issue's ask 2).
- `@softure-ai/auth` (`modules/auth/src/next/current-user.ts`) also uses React's `cache`. It is not in
  `NODE_EXTERNAL_PACKAGES`, so it is bundled by default; an app that lists it in `serverExternalPackages` loses the
  per-render user the same way (ask 4).
