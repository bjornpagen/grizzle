#!/usr/bin/env bash
# scripts/gate.sh [paths]: every property of the repository of the current directory (or those of the test modules
# named) judged on its working tree by `toolchain-test run`, the run a lane gates its change with before
# scripts/land-push.sh lands it from that tree. The runner answers a property from its verdict cache exactly while its key (its module's closure, the toolchain, its workers' environment)
# and its pass's trace (every file, link and PostgreSQL its workers read at run time) stand, and runs every other. So
# the properties a change reaches are derived from what each loads and reads, never from a list a lane writes: a change
# to a module re-judges every property whose closure holds it, and a change to a file a property reads as data (a
# script, a fixture, a document) every property whose trace read it. It runs as a unit of grizzle.slice in the account
# manager's environment and one TMPDIR, whatever the caller's, so every run of it gives its workers one environment and
# answers from every earlier run's verdicts, in any workspace, for each property whose key and trace stand. It judges a
# lane's workspace, never the store checkout its workspaces are linked to (scripts/tree.sh laneTree).
set -euo pipefail
# shellcheck source=scripts/tree.sh
. "$(dirname -- "$0")/tree.sh"
laneTree gate.sh
tmp="$HOME/.cache/grizzle/gate-tmp"
mkdir -p "$tmp"
# The unit is named by this process and stopped when it ends, however it ends: an interrupted gate leaves no run behind.
# The client runs in the background and is waited for, so a signal to this process alone ends the wait at once.
unit="grizzle-gate-$$"
trap 'systemctl --user stop "$unit" 2> /dev/null || true' EXIT
trap 'exit 143' HUP INT TERM
systemd-run --user --collect --wait --pipe --quiet --slice=grizzle.slice -u "$unit" -E TMPDIR="$tmp" \
	--working-directory="$top" "$top/node_modules/.bin/toolchain-test" run "$@" < /dev/null &
wait "$!"
