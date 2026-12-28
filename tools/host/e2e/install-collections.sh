#!/usr/bin/env bash
# Installs the collections of a requirements file into a folder for the converge e2e (converge.sh).
# Galaxy is the first source, tried HOST_E2E_GALAXY_TRIES times (default 3) with a wait of HOST_E2E_GALAXY_WAIT
# seconds (default 20) doubled after each failed try. When Galaxy stays down (HTTP 503 for hours, issue #2129), the
# dependencies come from the `ansible` package on PyPI, which bundles the community collections, and an offline install
# adds the git collections and fails unless every dependency range they declare is met by that folder.
#
# Usage: install-collections.sh <requirements.yml> <folder>
set -euo pipefail

requirements="$1"
folder="$2"
tries="${HOST_E2E_GALAXY_TRIES:-3}"
wait="${HOST_E2E_GALAXY_WAIT:-20}"

attempt=1
while true; do
  if ansible-galaxy collection install -r "$requirements" -p "$folder"; then
    exit 0
  fi
  if [ "$attempt" -ge "$tries" ]; then
    break
  fi
  echo "install-collections: the Galaxy install failed (try $attempt of $tries), trying again in ${wait}s" >&2
  sleep "$wait"
  attempt=$((attempt + 1))
  wait=$((wait * 2))
done

echo "install-collections: Galaxy unreachable after $tries tries; taking the dependencies from the ansible package on PyPI" >&2
rm -rf "$folder"
python3 -m pip install --quiet --no-deps --target "$folder" ansible
ansible-galaxy collection install --offline -r "$requirements" -p "$folder"
