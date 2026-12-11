---
change_id: deploy-container-hardening
---

# Research

## Facts

- Template `docker-compose.yml.tmpl`: only `cloudflared` has `read_only`, `cap_drop: [ALL]` and
  `security_opt: [no-new-privileges:true]` (generate.test.ts pins it).
- The image runs as `nextjs` (uid 1001): its process has no effective capabilities, so `cap_drop: [ALL]` and
  `no-new-privileges` change nothing for the app, the worker and migrate except that a setuid binary in the image can
  no longer raise privileges.
- Checked here with Docker 29.9 (compose v2), each with `cap_drop: [ALL]`, `no-new-privileges:true` and a fresh volume
  plus an `initdb/` script:
  - `postgres:16` (Debian) and `postgres:17-alpine` with `cap_add: [CHOWN, DAC_OVERRIDE, FOWNER, SETGID, SETUID]`
    initialise, run the init script, pass `pg_isready` over TCP and answer `psql`; the entrypoint's switch to the
    `postgres` user (gosu / su-exec) uses setuid syscalls, not a setuid binary, so `no-new-privileges` does not stop it.
  - `traefik:v3.5` with `read_only: true` and `cap_add: [NET_BIND_SERVICE]` binds :80 and :443 and writes its ACME
    store to the `letsencrypt` volume.
  - `node:22-alpine` as a non-root user with `read_only: true` writes only to its tmpfs mounts.
- Next's standalone server writes its incremental cache (revalidated pages under `.next/server`, fetch cache under
  `.next/cache`); the worker may run its own image with ffmpeg or a browser (init `--worker-dockerfile`), which write
  to home and cache folders. A read-only root would break those at runtime, not at deploy time.

## Options

1. Capabilities and privilege gain on every service, read-only roots where nothing writes (Traefik, migrate).
2. Also read-only roots with tmpfs mounts for the app and the worker.

Recommended: 1. Option 2 breaks ISR and worker tools in ways the deploy's checks do not catch.
