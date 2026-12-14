#!/usr/bin/env bash
# GRADE, CUTOVER-3's rehearsal of one PostgreSQL 19 database holding the installations qti, metis and analytics
# (test/grade/run.ts), on the checkout it runs from, as one transient systemd service in grizzle.slice:
#   scripts/grade.sh <sealed migrations/qti> <grizzle main worktree holding crossing/>
# Its run directory is ~/.cache/grizzle/grade-runs/<key> (emptied first), <key> the first 8 hex digits of the SHA-256
# of the checkout's real path. Every database is grizzle_grade_<key>_<case> on the shared PostgreSQL 19 (`systemctl
# --user start postgres`), every role g<key>..., all dropped at the run's start and end. The verdicts go to
# ~/.cache/grizzle/research/GRADE/status.txt and status-<commit>.txt. Exits 0 only when the run's verdict file says every
# case passed. The lock-budget cases run on two clusters of their own, grizzle-grade-l256 and grizzle-grade-l1024
# (max_locks_per_transaction 256 and 1024), held for exactly the run by pg-held.
set -u
if [ $# -ne 2 ]; then
	echo "scripts/grade.sh <sealed migrations/qti> <grizzle main worktree holding crossing/>" >&2
	exit 2
fi
sealed=$(realpath "$1")
crossing=$(realpath "$2")
root=$(pwd -P)
key=$(printf %s "$root" | sha256sum | cut -c1-8)
runs="${XDG_CACHE_HOME:-$HOME/.cache}/grizzle/grade-runs"
status="${XDG_CACHE_HOME:-$HOME/.cache}/grizzle/research/GRADE"
verdict="$runs/$key/verdict"
mkdir -p "$runs"
rm -f "$verdict"
systemctl --user start postgres
systemd-run --user --quiet --wait --collect --pipe --slice=grizzle.slice -u "grizzle-grade-$key" \
	--working-directory="$root" -- "$HOME/.local/libexec/metis-box/pg-held" grizzle-grade-l256 grizzle-grade-l1024 -- \
	node "$root/test/grade/run.ts" "$runs/$key" "$status" "$sealed" "$crossing"
if [ ! -f "$verdict" ]; then
	echo "scripts/grade.sh: the run wrote no verdict ($verdict): it ended before its last line" >&2
	exit 1
fi
cat "$verdict"
read -r word _ < "$verdict"
[ "$word" = pass ]
