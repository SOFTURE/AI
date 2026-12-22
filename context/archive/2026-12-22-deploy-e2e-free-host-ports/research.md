# Research: deploy-e2e-free-host-ports

- Failed job: https://github.com/SOFTURE/AI/actions/runs/51067446340/job/157682999247 (ubuntu-26.04 image
  20261214.36.1). deploy.sh brought postgres up, applied the schema, then `compose up` failed on traefik:
  `failed to bind host port 0.0.0.0:443/tcp: address already in use`. `docker ps` right after lists only the
  stack's own containers and the e2e registry (127.0.0.1:5000), so the holder was a host process, not a container.
- Attempt 2 of the same commit passed: the holder is not on every runner.
- The e2e compose file publishes `80:80`, `443:443` (traefik) and `127.0.0.1:5432:5432` (postgres). The app URL
  `https://deploy-e2e.example.com` resolves to 127.0.0.1 and the verify/smoke steps call it on 443.
- `tools/deploy/e2e/` is not in `tools/deploy/package.json` `files`: no release of `@softure-ai/deploy` follows.
- Runner tools: `ss` (iproute2), `systemctl`, `ps -o unit=` are on the Ubuntu image; `ss -Hltnp "sport = :N"` under
  sudo prints the holder as `users:(("name",pid=N,fd=M))`.
