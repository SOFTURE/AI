#!/usr/bin/env bash
# Frees the host ports the e2e compose file publishes (issue #1951) before deploy.sh brings the stack up on this runner.
# The stack's Traefik binds host ports 80 and 443; when anything else on the runner already listens on one of them,
# `compose up` fails with "address already in use" for a reason that has nothing to do with the change under test.
# For each published port that is taken, this logs the holder, then removes a container that publishes it, stops the
# systemd unit that owns the holder (a socket unit when systemd itself listens) or, for a process outside any service,
# signals the process; then it waits until the port is free and fails naming the holder when it stays taken. The
# runner is this job's own disposable VM, so stopping what holds the port is safe here, and nowhere else: this script
# is for the e2e server only.
#
# Usage: free-host-ports.sh <compose file>. FREE_PORTS_TIMEOUT: seconds to wait for a port to free (default 30).
set -euo pipefail

compose_file="${1:?usage: free-host-ports.sh <compose file>}"
timeout_seconds="${FREE_PORTS_TIMEOUT:-30}"

fail() {
  echo "::error::e2e server: $1"
  exit 1
}

# The host side of each `ports:` entry: "80:80", "443:443/tcp", "127.0.0.1:5432:5432".
published_ports() {
  sed -n 's/^[[:space:]]*-[[:space:]]*"\{0,1\}\([0-9.]*:\)\{0,1\}\([0-9]\{1,5\}\):[0-9]\{1,5\}\(\/tcp\)\{0,1\}"\{0,1\}[[:space:]]*$/\2/p' \
    "$compose_file" | sort -un
}

listeners() {
  sudo ss -Hltnp "sport = :$1" || true
}

holder_pids() {
  grep -o 'pid=[0-9]*' <<< "$1" | cut -d= -f2 | sort -un || true
}

# The unit of this script's own process: the runner's own service, which must never be stopped.
own_unit="$(ps -o unit= -p "$$" 2> /dev/null | tr -d '[:space:]' || true)"

stop_holder() {
  local port="$1" pid="$2" unit
  if [ "$pid" = 1 ]; then
    # systemd itself listens: a socket unit on the port. Stop it and the service it activates.
    while read -r _listen unit activates _rest; do
      echo "e2e server: stopping $unit ($activates), which listens on port $port."
      sudo systemctl stop "$unit" "$activates" || true
    done < <(systemctl list-sockets --all --no-legend 2> /dev/null | awk -v port=":$port" '$1 ~ port"$"')
    return
  fi
  unit="$(ps -o unit= -p "$pid" 2> /dev/null | tr -d '[:space:]' || true)"
  if [[ "$unit" == *.service ]] && [ "$unit" != "$own_unit" ]; then
    echo "e2e server: stopping $unit (pid $pid), which holds port $port."
    sudo systemctl stop "$unit" || true
  else
    echo "e2e server: stopping pid $pid, which holds port $port."
    sudo kill "$pid" || true
  fi
}

while IFS= read -r port; do
  [ -n "$port" ] || continue
  held="$(listeners "$port")"
  if [ -z "$held" ]; then continue; fi
  echo "::warning::e2e server: host port $port is already taken on this runner: $held"
  while IFS= read -r container; do
    [ -n "$container" ] || continue
    echo "e2e server: removing container $container, which publishes port $port."
    docker rm --force "$container" > /dev/null || true
  done < <(docker ps --all --quiet --filter "publish=$port" 2> /dev/null || true)
  held="$(listeners "$port")"
  while IFS= read -r pid; do
    [ -n "$pid" ] || continue
    stop_holder "$port" "$pid"
  done < <(holder_pids "$held")
  deadline=$((SECONDS + timeout_seconds))
  while held="$(listeners "$port")" && [ -n "$held" ]; do
    if (( SECONDS >= deadline )); then fail "host port $port is still taken after ${timeout_seconds}s: $held"; fi
    sleep 1
  done
  echo "e2e server: host port $port is free."
done < <(published_ports)
