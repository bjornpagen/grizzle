#!/usr/bin/env bash
# The customer's path end to end (test/e2e/run.ts) on the checkout it runs from, as one transient systemd service in
# grizzle.slice:
#   scripts/e2e.sh
# Its run directory is ~/.cache/grizzle/e2e-runs/<key> (emptied first), <key> the first 8 hex digits of the SHA-256 of
# the checkout's real path, so runs in two checkouts stay apart and a second run in one checkout is refused by its
# service's name. Its databases are grizzle_e2e_<key> and grizzle_e2e_blueprint_<key> on the shared PostgreSQL 19
# (`systemctl --user start postgres`), each dropped and made again each run. Each check's verdict goes to ~/.cache/grizzle/research/E2E/status.txt and
# status-<commit>.txt beside it. Exits 0 only when the run's own verdict file, written last, says every check passed:
# never by systemd-run's status, which a loaded user manager has answered 0 for a service that failed.
set -u
root=$(pwd -P)
key=$(printf %s "$root" | sha256sum | cut -c1-8)
runs="${XDG_CACHE_HOME:-$HOME/.cache}/grizzle/e2e-runs"
status="${XDG_CACHE_HOME:-$HOME/.cache}/grizzle/research/E2E"
verdict="$runs/$key/verdict"
mkdir -p "$runs"
rm -f "$verdict"
systemctl --user start postgres
systemd-run --user --quiet --wait --collect --pipe --slice=grizzle.slice -u "grizzle-e2e-$key" \
	--working-directory="$root" -- node "$root/test/e2e/run.ts" "$runs/$key" "$status"
if [ ! -f "$verdict" ]; then
	echo "scripts/e2e.sh: the run wrote no verdict ($verdict): it ended before its last line" >&2
	exit 1
fi
cat "$verdict"
read -r word _ < "$verdict"
[ "$word" = pass ]
