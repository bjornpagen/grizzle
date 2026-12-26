#!/bin/sh
# The hub's door, held from outside (scripts/hub-door.sh + scripts/land-policy.sh): in a temp bare hub and origin
# with a scratch HOME and isolated receipts/research folders, the door must:
#   - refuse a fast-forward of main whose tree has no receipt (both direct hub-door.sh call and end-to-end git push /
#     jj git push through a pre-receive hook, leaving refs/heads/main unmoved);
#   - refuse a spoofed GRIZZLE_GATE_RECEIPTS env var when pre-receive unsets it;
#   - pass a fast-forward of main whose tree holds a receipt and touches only compiler/test/ with no Neon-review:
#     trailer, via both git push and jj git push;
#   - refuse a gated commit touching compiler/src/, compiler/grizzle.ipkg or packages/*/src/ without a valid
#     Neon-review: trailer, and pass a multi-commit cohesive slice sharing one answered review.md;
#   - refuse a gated commit reworded to an empty message, holding .jjconflict* / JJ-CONFLICT-README, naming a
#     non-ancestor Undoes: trailer, or dropping a receipt-pinned Undoes: trailer;
#   - refuse a rewind, sideways move, creation or deletion of main (receipt or not);
#   - allow a non-main branch (wip/*) through the hub without a receipt and without publishing it to origin.
# No git or grizzle variable or configuration of the caller's reaches it; the temp folder is removed however it ends.
set -eu
for name in $(env | sed -En 's/^((GIT|GATE|PROBE|GRIZZLE)_[^=]*)=.*/\1/p'); do
	unset "$name"
done
unset BASH_ENV
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
here=$(cd "$(dirname "$0")" && pwd -P)
probe=$(mktemp -d "${TMPDIR:-/tmp}/grizzle-hub-door.probe.XXXXXX")
trap 'rm -rf "$probe"' EXIT
trap 'exit 1' HUP INT TERM
export HOME="$probe/home"
export JJ_CONFIG="$probe/jj.toml"
mkdir -p "$HOME/.cache/grizzle/gate-receipts" "$HOME/.cache/grizzle/research" "$probe/door" "$probe/hooks"
printf '[user]\nname = "probe"\nemail = "probe@example.invalid"\n' > "$JJ_CONFIG"
cp "$here/hub-door.sh" "$here/land-policy.sh" "$probe/door/"
chmod +x "$probe/door/hub-door.sh"

# Mirror of metis-box's pre-receive hook: extracts scripts/ from $old, unsets GRIZZLE_GATE_RECEIPTS,
# runs hub-door.sh <old> <new>, and forwards main to origin on pass.
cat > "$probe/hooks/pre-receive" <<'HOOK'
#!/bin/sh
set -eu
main=refs/heads/main
zero=0000000000000000000000000000000000000000
refused=0
while read -r old new ref; do
	[ "$ref" = "$main" ] || continue
	if [ "$old" = "$zero" ] || [ "$new" = "$zero" ]; then
		echo "hub: refused $main: create or delete" >&2
		refused=1
		continue
	fi
	door=$(mktemp -d "${TMPDIR:-/tmp}/probe-door.XXXXXX")
	if ! git archive "$old" scripts 2>/dev/null | tar -x -C "$door" 2>/dev/null || [ ! -f "$door/scripts/hub-door.sh" ]; then
		echo "hub: refused $main: main holds no scripts/hub-door.sh" >&2
		refused=1
	elif ! env -u METIS_GATE_RECEIPTS -u GRIZZLE_GATE_RECEIPTS sh "$door/scripts/hub-door.sh" "$old" "$new"; then
		refused=1
	else
		url=$(git remote get-url --push origin)
		if ! env -u GIT_QUARANTINE_PATH git push --quiet "$url" "$new:$main" 2>&1; then
			echo "hub: refused $main: origin did not take it" >&2
			refused=1
		fi
	fi
	rm -rf "$door"
done
exit "$refused"
HOOK
chmod +x "$probe/hooks/pre-receive"

fail() {
	echo "hub-door probe: $1" >&2
	exit 1
}

git init --quiet --bare --initial-branch=main "$probe/origin.git"
git init --quiet --bare --initial-branch=main "$probe/hub.git"
git --git-dir="$probe/hub.git" remote add origin "$probe/origin.git"
git init --quiet --initial-branch=main "$probe/repo"
cd "$probe/repo"
git config user.name probe
git config user.email probe@example.invalid
git remote add hub "$probe/hub.git"
git remote add origin "$probe/origin.git"

mkdir -p scripts compiler/src compiler/test/plan/fixtures packages/text/src
cp "$here/hub-door.sh" "$here/land-policy.sh" scripts/
chmod +x scripts/hub-door.sh
echo "package grizzle" > compiler/grizzle.ipkg
echo "module Main" > compiler/src/Main.idr
echo "fixture-0" > compiler/test/plan/fixtures/sample.desc
echo "export const x = 1" > packages/text/src/text.ts
git add -A
git commit --quiet -m "root"
root=$(git rev-parse HEAD)
git push --quiet "$probe/origin.git" "$root:refs/heads/main"
git push --quiet "$probe/hub.git" "$root:refs/heads/main"

receipts="$HOME/.cache/grizzle/gate-receipts"
research="$HOME/.cache/grizzle/research"

mkdir -p "$research/slice-ok" "$research/slice-bad"
echo "Reviewed slice: no defects." > "$research/slice-ok/review.md"
echo "$research/slice-ok stop 42 0.01" > "$research/slice-ok/call.log"
echo "Truncated review." > "$research/slice-bad/review.md"
echo "$research/slice-bad length 10 0.01" > "$research/slice-bad/call.log"

commit_file() {
	mkdir -p "$(dirname "$1")"
	printf '%s\n' "$2" > "$1"
	git add -A
	git commit --quiet -m "$3"
	git rev-parse HEAD
}

gated() {
	_t=$(git rev-parse "$1^{tree}")
	_u=${2:-none}
	echo "rc=0 2026-12-25T00:00:00Z $1 undoes=$_u" > "$receipts/$_t"
}

door() {
	(cd "$probe/hub.git" && GIT_DIR=. sh "$probe/door/hub-door.sh" "$1" "$2" 2> /dev/null)
}

zero=0000000000000000000000000000000000000000

# 1. Direct hub-door.sh checks over pushed refs (before enabling pre-receive on hub.git).
test_only=$(commit_file compiler/test/plan/fixtures/sample.desc "fixture-1" "test: fixture only")
git push --quiet "$probe/hub.git" "$test_only:refs/heads/t-test-only"
door "$root" "$test_only" && fail "passed a push whose tree has no receipt"
gated "$test_only"
door "$root" "$test_only" || fail "refused a gated compiler/test/-only commit with no Neon-review trailer"

# Rewording to an empty message keeps the same tree receipt, and must still be refused.
empty_msg=$(git commit-tree "$(git rev-parse "$test_only^{tree}")" -p "$root" -m "")
git push --quiet "$probe/hub.git" "$empty_msg:refs/heads/t-empty-msg"
door "$root" "$empty_msg" && fail "passed a gated commit with an empty message"

# Compiler source, ipkg, and packages/*/src without Neon-review must be refused even with a receipt.
git checkout --quiet -b b-csrc "$root"
csrc_no_rev=$(commit_file compiler/src/Main.idr "module Main -- v2" "fix(compiler): no trailer")
gated "$csrc_no_rev"
git push --quiet "$probe/hub.git" "$csrc_no_rev:refs/heads/t-csrc-no-rev"
door "$root" "$csrc_no_rev" && fail "passed compiler/src/ commit without Neon-review trailer"

git checkout --quiet -b b-ipkg "$root"
ipkg_no_rev=$(commit_file compiler/grizzle.ipkg "package grizzle -- v2" "chore(compiler): ipkg no trailer")
gated "$ipkg_no_rev"
git push --quiet "$probe/hub.git" "$ipkg_no_rev:refs/heads/t-ipkg-no-rev"
door "$root" "$ipkg_no_rev" && fail "passed compiler/grizzle.ipkg commit without Neon-review trailer"

git checkout --quiet -b b-psrc "$root"
psrc_no_rev=$(commit_file packages/text/src/text.ts "export const x = 2" "fix(text): no trailer")
gated "$psrc_no_rev"
git push --quiet "$probe/hub.git" "$psrc_no_rev:refs/heads/t-psrc-no-rev"
door "$root" "$psrc_no_rev" && fail "passed packages/*/src/ commit without Neon-review trailer"

# Unanswered Neon review (call.log finish_reason != stop) must be refused.
git checkout --quiet -b b-badrev "$root"
bad_rev=$(commit_file compiler/src/Main.idr "module Main -- badrev" "$(printf 'fix(compiler): bad review\n\nNeon-review: slice-bad/review.md')")
gated "$bad_rev"
git push --quiet "$probe/hub.git" "$bad_rev:refs/heads/t-bad-rev"
door "$root" "$bad_rev" && fail "passed a commit naming an unanswered Neon review"

# Multi-commit cohesive slice sharing one answered review.md must pass.
git checkout --quiet -b b-slice "$root"
commit_file compiler/src/Main.idr "module Main -- slice" "$(printf 'feat(slice): compiler part\n\nNeon-review: slice-ok/review.md')" > /dev/null
slice2=$(commit_file packages/text/src/text.ts "export const x = 3" "$(printf 'feat(slice): text part\n\nNeon-review: slice-ok/review.md')")
gated "$slice2"
git push --quiet "$probe/hub.git" "$slice2:refs/heads/t-slice"
door "$root" "$slice2" || fail "refused a gated multi-commit cohesive slice sharing one valid review.md"

# Multi-commit slice where one commit omits Neon-review must still be refused.
git checkout --quiet -b b-slice-gap "$root"
commit_file compiler/src/Main.idr "module Main -- gap" "feat(slice): missing trailer" > /dev/null
slice_gap=$(commit_file packages/text/src/text.ts "export const x = 4" "$(printf 'feat(slice): text part\n\nNeon-review: slice-ok/review.md')")
gated "$slice_gap"
git push --quiet "$probe/hub.git" "$slice_gap:refs/heads/t-slice-gap"
door "$root" "$slice_gap" && fail "passed a multi-commit slice where an earlier commit lacked Neon-review"

# Conflict-side paths (.jjconflict* and JJ-CONFLICT-README) must be refused even with a receipt.
git checkout --quiet -b b-jjc "$root"
jjc=$(commit_file .jjconflict-side-0/a.txt "boom" "accidental conflict side")
gated "$jjc"
git push --quiet "$probe/hub.git" "$jjc:refs/heads/t-jjc"
door "$root" "$jjc" && fail "passed a commit holding .jjconflict* paths"

git checkout --quiet -b b-jjr "$root"
jjr=$(commit_file JJ-CONFLICT-README "boom" "accidental JJ-CONFLICT-README")
gated "$jjr"
git push --quiet "$probe/hub.git" "$jjr:refs/heads/t-jjr"
door "$root" "$jjr" && fail "passed a commit holding JJ-CONFLICT-README"

# Bogus Undoes: trailer must be refused; receipt-pinned undoes=<sha> dropped from message must be refused.
git checkout --quiet -b b-undoes "$root"
bad_undoes=$(commit_file compiler/test/plan/fixtures/sample.desc "fixture-u1" "$(printf 'test: bad undoes\n\nUndoes: deadbeefdeadbeef')")
gated "$bad_undoes"
git push --quiet "$probe/hub.git" "$bad_undoes:refs/heads/t-bad-undoes"
door "$root" "$bad_undoes" && fail "passed a commit with a non-commit Undoes: trailer"

git checkout --quiet -b b-undoes-ok "$root"
good_undoes=$(commit_file compiler/test/plan/fixtures/sample.desc "fixture-u2" "$(printf 'test: good undoes\n\nUndoes: %s' "$root")")
stripped_undoes=$(git commit-tree "$(git rev-parse "$good_undoes^{tree}")" -p "$root" -m "test: stripped undoes")
gated "$good_undoes" "$root"
git push --quiet "$probe/hub.git" "$good_undoes:refs/heads/t-good-undoes" "$stripped_undoes:refs/heads/t-stripped-undoes"
door "$root" "$stripped_undoes" && fail "passed a commit that dropped a receipt-pinned Undoes: trailer"
door "$root" "$good_undoes" || fail "refused a commit carrying its receipt-pinned Undoes: trailer"

# Rewind, sideways move, create and delete must be refused even with receipts.
git checkout --quiet -b b-side "$root"
side=$(commit_file compiler/test/plan/fixtures/sample.desc "fixture-side" "side line")
gated "$side"
gated "$root"
git push --quiet "$probe/hub.git" "$side:refs/heads/t-side"
door "$test_only" "$side" && fail "passed a sideways move of main"
door "$test_only" "$root" && fail "passed a rewind of main"
door "$zero" "$test_only" && fail "passed creation of main"
door "$test_only" "$zero" && fail "passed deletion of main"

# 2. End-to-end pre-receive bare-hub checks (git push + jj git push).
git --git-dir="$probe/hub.git" config core.hooksPath "$probe/hooks"
git checkout --quiet main
ungated=$(commit_file compiler/test/plan/fixtures/sample.desc "fixture-ungated-1b" "test: 1-byte ungated fixture change")

# Direct git push of an ungated commit MUST be refused with zero ref movement.
if git push --quiet hub "$ungated:refs/heads/main" 2> "$probe/err"; then
	fail "direct git push of ungated commit succeeded"
fi
[ "$(git --git-dir="$probe/hub.git" rev-parse refs/heads/main)" = "$root" ] || fail "hub main moved on refused ungated git push"
[ "$(git --git-dir="$probe/origin.git" rev-parse refs/heads/main)" = "$root" ] || fail "origin main moved on refused ungated git push"
grep -q 'no landing gate passed' "$probe/err" || fail "refusal did not explain missing landing gate"

# Spoofed GRIZZLE_GATE_RECEIPTS env var MUST NOT bypass pre-receive.
mkdir -p "$probe/spoof"
echo "rc=0 spoof" > "$probe/spoof/$(git rev-parse "$ungated^{tree}")"
if GRIZZLE_GATE_RECEIPTS="$probe/spoof" git push --quiet hub "$ungated:refs/heads/main" 2> "$probe/err"; then
	fail "spoofed GRIZZLE_GATE_RECEIPTS bypassed pre-receive"
fi
[ "$(git --git-dir="$probe/hub.git" rev-parse refs/heads/main)" = "$root" ] || fail "hub main moved under spoofed GRIZZLE_GATE_RECEIPTS"

# Non-main wip branch passes hub without a receipt and stays off origin.
git push --quiet hub "$ungated:refs/heads/wip/probe" || fail "wip branch push to hub failed"
[ "$(git --git-dir="$probe/hub.git" rev-parse refs/heads/wip/probe)" = "$ungated" ] || fail "hub wip/probe did not advance"
if git --git-dir="$probe/origin.git" rev-parse --verify -q refs/heads/wip/probe > /dev/null 2>&1; then
	fail "wip branch leaked to origin"
fi

# Gated commit via direct git push MUST be accepted and forwarded to origin.
gated "$ungated"
git push --quiet hub "$ungated:refs/heads/main" || fail "gated git push to main was refused"
[ "$(git --git-dir="$probe/hub.git" rev-parse refs/heads/main)" = "$ungated" ] || fail "hub main did not advance on gated git push"
[ "$(git --git-dir="$probe/origin.git" rev-parse refs/heads/main)" = "$ungated" ] || fail "origin main did not advance on gated git push"

# jj git push checks (when jj is available on PATH).
if command -v jj > /dev/null 2>&1; then
	jj git init --colocate > /dev/null 2>&1
	jj --quiet git fetch --remote hub > /dev/null 2>&1
	jj --quiet bookmark track main --remote=hub 2> /dev/null || jj --quiet bookmark track main@hub
	jj --quiet new "$ungated" -m "test: jj ungated fixture change" > /dev/null 2>&1
	printf 'fixture-jj-ungated\n' > compiler/test/plan/fixtures/sample.desc
	jj --quiet bookmark set main -r @ --allow-backwards > /dev/null 2>&1
	jjc_id=$(jj --quiet log -r @ --no-graph -T commit_id)
	if jj git push --remote hub -b main > /dev/null 2> "$probe/err"; then
		fail "direct jj git push of ungated commit succeeded"
	fi
	[ "$(git --git-dir="$probe/hub.git" rev-parse refs/heads/main)" = "$ungated" ] || fail "hub main moved on refused ungated jj git push"
	[ "$(git --git-dir="$probe/origin.git" rev-parse refs/heads/main)" = "$ungated" ] || fail "origin main moved on refused ungated jj git push"
	grep -q 'no landing gate passed' "$probe/err" || fail "jj push refusal did not explain missing landing gate"

	gated "$jjc_id"
	jj --quiet git push --remote hub -b main > /dev/null 2> "$probe/err" || fail "gated jj git push was refused: $(cat "$probe/err")"
	[ "$(git --git-dir="$probe/hub.git" rev-parse refs/heads/main)" = "$jjc_id" ] || fail "hub main did not advance on gated jj git push"
	[ "$(git --git-dir="$probe/origin.git" rev-parse refs/heads/main)" = "$jjc_id" ] || fail "origin main did not advance on gated jj git push"
fi

echo "hub-door probe: ok" >&2
exit 0
