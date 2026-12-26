#!/usr/bin/env bash
# scripts/gate.sh [paths]: every property of the repository of the current directory (or those of the test modules
# named) checked on its working tree by `toolchain-test run`, the run a lane gates its change with before
# scripts/land-push.sh lands it from that tree. The runner answers a property from its verdict cache exactly while its key (its module's closure, the toolchain, its workers' environment)
# and its pass's trace (every file, link and PostgreSQL its workers read at run time) stand, and runs every other. So
# the properties a change reaches are derived from what each loads and reads, never from a list a lane writes: a change
# to a module rechecks every property whose closure holds it, and a change to a file a property reads as data (a
# script, a fixture, a document) every property whose trace read it. It runs as a unit of grizzle.slice in the account
# manager's environment, one TMPDIR and the QTI adoption inputs' two folders, whatever the caller's, so every run of it
# gives its workers one environment and answers from every earlier run's verdicts, in any workspace, for each property
# whose key and trace stand. It checks a lane's workspace, never the store checkout its workspaces are linked to
# (scripts/tree.sh laneTree).
set -euo pipefail
# shellcheck source=scripts/tree.sh
. "$(dirname -- "$0")/tree.sh"
laneTree gate.sh
tmp="$HOME/.cache/grizzle/gate-tmp"
mkdir -p "$tmp"
# The two folders the QTI adoption properties read (test/pg/adopt; test.config.ts gives its workers both variables),
# each made once on a machine and held by the properties against the sums the repository commits:
#   v1-archive  qti-pie's packages/timeback at archive/T1-1212 (1e9f4c6a), as `git archive` writes it:
#               git -C <qti-pie> archive 1e9f4c6a packages/timeback | tar -x -C ~/.cache/grizzle/qti/v1-archive
#               (test/pg/adopt/timeback.sha256)
#   c4-bundle   v1r-c4.tar, extracted: tar -x -C ~/.cache/grizzle/qti/c4-bundle -f v1r-c4.tar (test/pg/adopt/c4.sha256)
# A machine without one fails the properties that read it, each naming the folder it misses. They also build the two
# v1 pins into ~/.cache/grizzle/pins with `pnpm install --offline`, which pnpm refuses for a lockfile it has not yet
# verified on the machine (its release-age rule reads the registry's release times): one `pnpm install
# --frozen-lockfile` in an extract of the pin, online, verifies it under the pin's own rule and records that.
qti="$HOME/.cache/grizzle/qti"
# The service is named by this process and stopped when it ends, however it ends: an interrupted gate leaves no run
# behind. The run is waited for in the background, so a signal to this process alone ends the wait at once. Its status
# is the one its own shell writes (scripts/service.sh runService), never systemd-run's.
# shellcheck source=scripts/service.sh
. "$(dirname -- "$0")/service.sh"
service="grizzle-gate-$$"
trap 'if command -v systemctl >/dev/null 2>&1; then systemctl --user stop "$service" 2> /dev/null || true; fi; [ -n "${gate_pid:-}" ] && kill -TERM "$gate_pid" 2> /dev/null || true' EXIT
trap 'exit 143' HUP INT TERM
RUN_SERVICE_PROPERTIES=(
	-E TMPDIR="$tmp"
	-E GRIZZLE_QTI_V1_ARCHIVE="$qti/v1-archive"
	-E GRIZZLE_QTI_C4_BUNDLE="$qti/c4-bundle"
)
runService "$service" grizzle.slice "$top" "$top/node_modules/.bin/toolchain-test" run "$@" &
gate_pid=$!
wait "$gate_pid"
