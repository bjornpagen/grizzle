#!/bin/sh
# Shared landing-policy and receipt checks sourced by scripts/land-push.sh and scripts/hub-door.sh.
# Pure POSIX sh so pre-receive can run scripts/hub-door.sh under /bin/sh in the bare hub with the
# exact same commit-message, conflict-path, Undoes:, Neon-review: and receipt rules that
# scripts/land-push.sh enforces before writing a receipt.

# grizzle_receipts_dir: folder holding tree-keyed landing receipts. pre-receive unsets
# GRIZZLE_GATE_RECEIPTS so a door hub reads only $HOME/.cache/grizzle/gate-receipts.
grizzle_receipts_dir() {
	printf '%s\n' "${GRIZZLE_GATE_RECEIPTS:-$HOME/.cache/grizzle/gate-receipts}"
}

# grizzle_research_dir: folder holding Neon review outputs.
grizzle_research_dir() {
	printf '%s\n' "$HOME/.cache/grizzle/research"
}

# grizzle_write_receipt <commit> [undoes_csv]: records a passing landing gate receipt keyed by
# <commit>'s tree hash, along with any post-author undone commit SHAs verified under Undoes:.
grizzle_write_receipt() {
	_commit=$1
	_undoes=${2:-none}
	[ -n "$_undoes" ] || _undoes=none
	_tree=$(git rev-parse --verify "$_commit^{tree}") || return 1
	_receipts=$(grizzle_receipts_dir)
	mkdir -p "$_receipts" || return 1
	_ts=$(date -u +%Y-%m-%dT%H:%M:%SZ) || return 1
	printf 'rc=0 %s %s undoes=%s\n' "$_ts" "$_commit" "$_undoes" >> "$_receipts/$_tree"
}

# grizzle_receipt_line <commit>: sets GRIZZLE_RECEIPT_LINE to the latest passing receipt line for
# <commit>'s tree and returns 0, or returns 1 when no passing receipt exists.
grizzle_receipt_line() {
	_commit=$1
	GRIZZLE_RECEIPT_LINE=""
	_tree=$(git rev-parse --verify -q "$_commit^{tree}" 2> /dev/null) || return 1
	_receipts=$(grizzle_receipts_dir)
	[ -f "$_receipts/$_tree" ] || return 1
	GRIZZLE_RECEIPT_LINE=$(grep '^rc=0 ' "$_receipts/$_tree" | tail -n 1 || true)
	[ -n "$GRIZZLE_RECEIPT_LINE" ]
}

# grizzle_receipt_undoes <receipt_line>: prints the comma-separated undoes= list, or `none`.
grizzle_receipt_undoes() {
	for _tok in $1; do
		case "$_tok" in
		undoes=*)
			printf '%s\n' "${_tok#undoes=}"
			return 0
			;;
		esac
	done
	printf 'none\n'
}

# grizzle_check_receipt_undoes <old> <new> <receipt_line>: verifies that every undone commit SHA
# recorded by <receipt_line> (when not `none`) is still named by a resolved Undoes: trailer on
# some commit in <old>..<new>, so stripping Undoes: while keeping the same tree is refused.
grizzle_check_receipt_undoes() {
	_old=$1
	_new=$2
	_req=$(grizzle_receipt_undoes "$3")
	case "$_req" in
	'' | none) return 0 ;;
	esac
	_present=""
	_commits=$(git rev-list "$_old..$_new") || return 1
	for _c in $_commits; do
		_trailers=$(git log -1 --format='%(trailers:key=Undoes,valueonly)' "$_c") || return 1
		[ -n "$_trailers" ] || continue
		_resolved_list=$(printf '%s\n' "$_trailers" | while IFS= read -r _u; do
			_u=$(printf '%s' "$_u" | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')
			[ -n "$_u" ] || continue
			git rev-parse --verify -q "$_u^{commit}" 2> /dev/null || true
		done)
		if [ -n "$_resolved_list" ]; then
			_present="${_present}${_resolved_list}
"
		fi
	done
	_old_ifs=$IFS
	IFS=,
	for _need in $_req; do
		IFS=$_old_ifs
		[ -n "$_need" ] || continue
		printf '%s' "$_present" | grep -qx "$_need" || return 1
	done
	IFS=$_old_ifs
	return 0
}

# grizzle_neon_answered <call.log>: true iff the Neon call ended `stop` with chars > 0.
grizzle_neon_answered() {
	[ -f "$1" ] || return 1
	_finish=""
	_chars=""
	read -r _ _finish _chars _ < "$1" || true
	[ "$_finish" = stop ] || return 1
	case "$_chars" in
	'' | *[!0-9]*) return 1 ;;
	esac
	[ "$_chars" -gt 0 ]
}

# grizzle_neon_reviewed <commit> <path>: true iff <path> (relative to $HOME/.cache/grizzle/research,
# without `..`) names an answered review.md, an answered combined.md, or a valid exhausted.md whose
# Covered-by: tests exist in <commit> (and, for Idris tests, are registered run or proved in
# compiler/test/tests.list). Multiple commits of one cohesive slice may point to the same review.md.
grizzle_neon_reviewed() {
	_c=$1
	_path=$2
	case "$_path" in
	/*) return 1 ;;
	esac
	case "/$_path/" in
	*/../*) return 1 ;;
	esac
	_research=$(grizzle_research_dir)
	_file="$_research/$_path"
	_dir=$(dirname -- "$_file")
	case "$(basename -- "$_file")" in
	review.md)
		[ -f "$_file" ] &&
			[ -n "$(tr -d '[:space:]' < "$_file" 2> /dev/null)" ] &&
			grizzle_neon_answered "$_dir/call.log"
		;;
	combined.md)
		[ -f "$_file" ] && [ -n "$(tr -d '[:space:]' < "$_file" 2> /dev/null)" ] || return 1
		_last=$(find "$_dir" -mindepth 1 -maxdepth 1 -type d -name 'cont-*' 2> /dev/null |
			while IFS= read -r _d; do basename -- "$_d"; done | sort -V | tail -n 1)
		[ -n "$_last" ] && grizzle_neon_answered "$_dir/$_last/call.log"
		;;
	exhausted.md)
		[ -f "$_file" ] && [ "$(head -n 1 "$_file")" = "Status: exhausted" ] || return 1
		[ -n "$(sed -n 's/^Question: *//p' "$_file" | tr -d '[:space:]')" ] || return 1
		[ -n "$(sed -n 's/^Calls: *//p' "$_file" | tr -d '[:space:]')" ] || return 1
		_tests=$(sed -n 's/^Covered-by: *//p' "$_file")
		[ -n "$_tests" ] || return 1
		printf '%s\n' "$_tests" | while IFS= read -r _t; do
			[ -n "$_t" ] || continue
			git cat-file -e "$_c:$_t" 2> /dev/null || exit 1
			case "$_t" in
			*.test.ts) ;;
			compiler/test/*/src/*.idr)
				git show "$_c:compiler/test/tests.list" 2> /dev/null | awk -v path="$_t" '
					{ sub(/#.*/, "") }
					$2 == "run" || $2 == "proved" {
						for (i = 4; i <= NF; i++) {
							gsub(/\./, "/", $i)
							if ("compiler/test/" $1 "/src/" $i ".idr" == path) found = 1
						}
					}
					END { exit !found }' || exit 1
				;;
			*) exit 1 ;;
			esac
		done
		;;
	*) return 1 ;;
	esac
}

# grizzle_check_commit <prefix> <commit> <work_dir>: checks every commit-level landing invariant on
# <commit>: non-empty message, zero .jjconflict* or JJ-CONFLICT-README paths, valid ancestor Undoes:
# trailers, and valid Neon-review: trailers whenever the commit touches packages/*/src/,
# compiler/src/ or compiler/grizzle.ipkg (test/fixture/golden-only commits under compiler/test/ need
# none).
grizzle_check_commit() {
	_prefix=$1
	_c=$2
	_work=$3
	_short=$(git rev-parse --short "$_c") || return 1
	_message=$(git log -1 --format=%B "$_c") || return 1
	if [ -z "$(printf '%s' "$_message" | tr -d '[:space:]')" ]; then
		printf '%s: %s has an empty message: describe it (jj describe), then retry\n' "$_prefix" "$_short" >&2
		return 1
	fi
	git ls-tree --full-tree -r -t -z --name-only "$_c" > "$_work/ls" || return 1
	_n=$(tr '\0' '\n' < "$_work/ls" | grep -c -E '(^|/)(\.jjconflict|JJ-CONFLICT-README$)' || true)
	if [ "$_n" != 0 ]; then
		printf '%s: %s holds jj conflict-side paths (.jjconflict* or JJ-CONFLICT-README): resolve it in jj, then retry\n' "$_prefix" "$_short" >&2
		return 1
	fi
	_undoes=$(git log -1 --format='%(trailers:key=Undoes,valueonly)' "$_c") || return 1
	if [ -n "$(printf '%s' "$_undoes" | tr -d '[:space:]')" ]; then
		printf '%s\n' "$_undoes" | while IFS= read -r _u; do
			_u=$(printf '%s' "$_u" | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')
			[ -n "$_u" ] || continue
			_resolved=$(git rev-parse --verify -q "$_u^{commit}" 2> /dev/null) || {
				printf '%s: %s names Undoes: %s, which is no commit\n' "$_prefix" "$_short" "$_u" >&2
				exit 1
			}
			git merge-base --is-ancestor "$_resolved" "$_c^" 2> /dev/null || {
				printf '%s: %s names Undoes: %s, which is not an ancestor of its parent\n' "$_prefix" "$_short" "$_u" >&2
				exit 1
			}
		done || return 1
	fi
	_changed=$(git diff-tree -m --root --no-commit-id --name-only -r "$_c") || return 1
	_touched=$(printf '%s\n' "$_changed" | grep -c -E '^(packages/[^/]+/src/|compiler/src/|compiler/grizzle\.ipkg$)' || true)
	case "$_touched" in
	0) ;;
	*[!0-9]* | '')
		printf '%s: failed to inspect paths changed by %s\n' "$_prefix" "$_short" >&2
		return 1
		;;
	*)
		_research=$(grizzle_research_dir)
		_reviews=$(git log -1 --format='%(trailers:key=Neon-review,valueonly)' "$_c") || return 1
		if [ -z "$(printf '%s' "$_reviews" | tr -d '[:space:]')" ]; then
			# shellcheck disable=SC2016 # backticks are literal trailer syntax in the error message
			printf '%s: %s touches packages/*/src, compiler/src or compiler/grizzle.ipkg and carries no Neon-review trailer: review the diff or cohesive slice with Neon (the neon-review skill), add `Neon-review: <path>` (relative to %s) to its message, then retry\n' "$_prefix" "$_short" "$_research" >&2
			return 1
		fi
		printf '%s\n' "$_reviews" | while IFS= read -r _r; do
			_r=$(printf '%s' "$_r" | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')
			[ -n "$_r" ] || continue
			if ! grizzle_neon_reviewed "$_c" "$_r"; then
				printf '%s: %s names Neon-review: %s, which is neither an answered review (a non-empty review.md or combined.md whose call ended stop) nor an exhausted record (exhausted.md: first line Status: exhausted, then Question: <the question its calls asked>, Calls: <the calls and how each ended>, and Covered-by: <test> lines naming tests in the commit): recover the slice per the neon-review skill, fix the trailer, then retry\n' "$_prefix" "$_short" "$_r" >&2
				exit 1
			fi
		done || return 1
		;;
	esac
	return 0
}

# grizzle_check_range <prefix> <old> <new> <work_dir>: checks every commit in <old>..<new>.
grizzle_check_range() {
	_r_prefix=$1
	_r_old=$2
	_r_new=$3
	_r_work=$4
	_r_commits=$(git rev-list "$_r_old..$_r_new") || return 1
	for _r_c in $_r_commits; do
		grizzle_check_commit "$_r_prefix" "$_r_c" "$_r_work" || return 1
	done
	return 0
}
