---
change_id: deploy-tools-image-postgres-base-1673
---

# Research

## Facts

- `deploy.sh.tmpl` `ensure_tools_image`: `FROM node:22-alpine` + `RUN apk add --no-cache postgresql<major>-client && npm
  install --global … @softure-ai/deploy@<cli> @softure-ai/backup@<ver>`, piped to `docker build --quiet --tag
  "$TOOLS_IMAGE" - > /dev/null`. It is called lazily from `run_in_tools` (CLI, backup CLI, `node -e`), often inside
  `$(…)`, so a variable set there does not reach `fail`.
- The first caller in a deploy is `load_settings` (`server-settings`), whose failure is reported as `result|failed|
  settings|cannot read the release's deploy.json…`; `tests/server-files.test.ts` pins that line today.
- Reproduced in this container (Docker 29): `node:22-alpine` is Alpine 3.25.0 and `apk add postgresql16-client`
  answers "no such package".
- `docker build --quiet` on a failed `RUN` prints only the Dockerfile excerpt and `exit code: 1`; without `--quiet`
  (no TTY, plain progress) the output carries the `RUN` step's own stderr (checked here).
- The official `postgres:<major>-alpine` images exist for 13 to 18 (Alpine 3.22.2 for 13, 3.24.4 for 14 to 18 today)
  and carry `pg_dump`, `pg_restore` and `psql` of that major in `/usr/local/bin`, plus `libstdc++`/`libgcc` (LLVM JIT).
- `node:22-alpine`'s `/usr/local/bin/node` needs only musl, `libstdc++` and `libgcc`. Built here for majors 13, 14,
  15, 16, 17 and 18: `FROM postgres:<major>-alpine` + `COPY --from=node:22-alpine` of `node` and `npm` gives
  `node v22.23.5`, `npm 10.9.9` and the major's `pg_dump`; `npm install --global @softure-ai/deploy@0.7.12
  @softure-ai/backup@0.1.0` then runs both CLIs as a non-root user with `HOME=/tmp`.
- The `postgres` image's entrypoint execs any command that is not `postgres`; `ENTRYPOINT []` drops it anyway. Its
  `VOLUME` only creates an anonymous volume, which `docker run --rm` removes.
- `engines.node` of deploy and backup is `>=22`.

## Options

1. Pin `node:22-alpine3.22` (packages 15, 16, 17). Needs a table of majors per Alpine release (18 needs 3.23+, 13
   and 14 older ones) and goes stale the same way at the next drop.
2. `FROM node:22-alpine` + `COPY --from=postgres:<major>-alpine` of the client binaries and `libpq`. The binaries also
   need the base's openssl, lz4, zstd, ldap and krb5 libraries at matching versions: breaks when the two Alpine
   releases differ.
3. `FROM postgres:<major>-alpine` + `COPY --from=node:22-alpine` of `node` and `npm`. Every major Docker publishes has
   its client; Node is one binary with two libraries the Postgres image already has. No apk, no package mirror.

Recommendation: option 3, checked for 13 to 18 above. If a future Postgres image lost `libstdc++`, the build's
`node --version` check fails the build, which now prints its output and names the step.
