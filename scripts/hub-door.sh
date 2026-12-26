#!/bin/sh
# The hub's door for main: hub-door.sh <old> <new>, run inside the hub (~/.local/var/hub/grizzle.git) by its
# pre-receive hook (metis-box's workbench part `hubs`) for every update of refs/heads/main, from a copy of scripts/
# as main held it before the push, so a push never brings the door that judges it. It exits 0 only when:
#   1. the update moves main forward (never creates, deletes, rewinds or moves it sideways);
#   2. <new>'s tree holds a landing receipt written by scripts/land-push.sh after its full checks passed (keyed by
#      the tree hash, so a reword that changes no file keeps it, and any file edit needs a fresh landing run);
#   3. every commit <new> adds to <old> satisfies the landing policy (scripts/land-policy.sh): non-empty commit
#      message, no .jjconflict* or JJ-CONFLICT-README paths, valid ancestor Undoes: trailers (including any
#      recorded by the receipt), and, for any commit touching packages/*/src/, compiler/src/ or
#      compiler/grizzle.ipkg, valid Neon-review: trailer(s) (an answered review.md / combined.md or a valid
#      exhausted.md; commits of one cohesive slice may share one review.md).
# A refusal names the commit and the step to take, never where receipts are kept or what one holds: the door stops
# mistakes, and a lander who could forge a receipt is no threat it answers. Branches other than main never reach it.
set -eu
here=$(cd "$(dirname "$0")" && pwd -P)
# shellcheck source=scripts/land-policy.sh
. "$here/land-policy.sh"
[ "$#" -eq 2 ] || {
	echo "usage: hub-door.sh <old> <new>" >&2
	exit 2
}
old=$1 new=$2
work=$(mktemp -d "${TMPDIR:-/tmp}/grizzle-hub-door.XXXXXX")
trap 'rm -rf "$work"' EXIT
trap 'exit 1' HUP INT TERM
refuse() {
	echo "hub-door: refused: $1" >&2
	exit 1
}
if ! git rev-parse --verify -q "$old^{commit}" > /dev/null 2>&1 ||
	! git rev-parse --verify -q "$new^{commit}" > /dev/null 2>&1 ||
	! git merge-base --is-ancestor "$old" "$new" 2> /dev/null; then
	refuse "$new is no fast-forward of main ($old; a creation or deletion of main is none either): fetch, rebase onto main@hub, then land through scripts/land-push.sh"
fi
grizzle_receipt_line "$new" ||
	refuse "no landing gate passed on $new's tree: run scripts/land-push.sh on this commit (a rebase that changed any file needs it again), then retry"
grizzle_check_range "hub-door" "$old" "$new" "$work" || exit 1
grizzle_check_receipt_undoes "$old" "$new" "$GRIZZLE_RECEIPT_LINE" ||
	refuse "a commit of $old..$new dropped an Undoes: trailer required by its landing check: restore the Undoes: trailer or re-run scripts/land-push.sh"
echo "hub-door: main $old -> $new: fast-forward, gated tree, clean commits and trailers" >&2
