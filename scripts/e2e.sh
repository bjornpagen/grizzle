#!/usr/bin/env bash
# The customer's path end to end (test/e2e/run.ts) on the checkout it runs from, as one transient systemd service in
# grizzle.slice:
#   scripts/e2e.sh
# Its run directory is ~/.cache/grizzle/e2e-runs/<key> (emptied first), <key> the first 8 hex digits of the SHA-256 of
# the checkout's real path, so runs in two checkouts stay apart and a second run in one checkout is refused by its
# service's name. Its database is grizzle_e2e_<key> on the shared PostgreSQL 19 (`systemctl --user start postgres`),
# dropped and made again each run. Each check's verdict goes to ~/.cache/grizzle/research/E2E/status.txt and
# status-<commit>.txt beside it. Exits 0 when every check passed, 1 when any did not.
set -u
root=$(pwd -P)
key=$(printf %s "$root" | sha256sum | cut -c1-8)
runs="${XDG_CACHE_HOME:-$HOME/.cache}/grizzle/e2e-runs"
status="${XDG_CACHE_HOME:-$HOME/.cache}/grizzle/research/E2E"
mkdir -p "$runs"
systemctl --user start postgres
exec systemd-run --user --quiet --wait --collect --pipe --slice=grizzle.slice -u "grizzle-e2e-$key" \
	--working-directory="$root" -- node "$root/test/e2e/run.ts" "$runs/$key" "$status"
