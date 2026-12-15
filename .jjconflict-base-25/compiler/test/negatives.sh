#!/bin/bash
# The compiler's compile-fail tests, held before anything builds. A compile-fail test is an Idris `failing "<error>"`
# block in a test source: the block must fail to elaborate with an error whose text holds <error>, so the package
# builds only while the program it states is refused (Idris checks both). This holds what Idris cannot:
#
#   1. Every `failing` names its error. A bare `failing` passes on any error at all, a typo or a renamed import
#      among them, so it holds nothing.
#   2. Every bug class compiler/test/bugs.list states as `typed` has at least one compile-fail test tagged with it:
#      a comment line `-- bug <class>: <the bug>` directly above its `failing` line (other comment lines between
#      them allowed). Every tag names a class the list holds, and a tag stands only above a `failing` line.
#   3. Every tagged block fails for the bug and only the bug. Its tag names its positive control, `-- bug <class>
#      (control <name>): <the bug>`: an outermost declaration of the same file, the same program with the bug
#      removed, which must elaborate (so a block failing on a stuck reduction, a wrong fixture or an arity slip has a
#      control that fails beside it). And it names the mismatch the bug raises, never the bare "Mismatch between"
#      that any type error holds.
#   4. Every source holding a `failing` block is built by the gate: a module (or the main) a test manifest of its own
#      directory lists (compiler/<package>/test/*.ipkg, each built by build.sh), or one counterparts.sh's `checked`
#      list names (compiler/test/edsl/src). A block in a file nothing builds holds nothing.
#
# bugs.list: one class per line, `<class> <typed|designed|gone> <name>`; # starts a comment. `typed`: the buggy program
# is written out and refused (rule 2 holds it); `designed`: its construction is decided, not yet landed; `gone`: the
# concept it lived in is not in this compiler. The census beside it (the lane's BUG-CENSUS.md) gives each class's
# instances, construction and owner.
set -euo pipefail
compiler=$(cd "$(dirname "$0")/.." && pwd)
list="$compiler/test/bugs.list"
failed=0
fail() {
	echo "negatives: $*" >&2
	failed=1
}

# The modules a manifest lists (build.sh's reader).
modules_of() {
	awk '{sub(/--.*/,"")} /^[ \t]*modules[ \t]*=/{l=1; sub(/^[ \t]*modules[ \t]*=/,"")} l && /^[ \t]*[a-z]+[ \t]*=/ && !/^[ \t]*modules/{l=0} l{gsub(/[ \t,]/," "); for(i=1;i<=NF;i++) print $i}' "$1"
}

declare -A classes
while read -r class status _; do
	case "$status" in
		typed | designed | gone) ;;
		*) fail "bugs.list: $class has status '$status', not typed, designed or gone" ;;
	esac
	[ -n "${classes[$class]:-}" ] && fail "bugs.list: $class is listed twice"
	classes[$class]=$status
done < <(sed -e 's/#.*//' -e '/^[[:space:]]*$/d' "$list")

declare -A tagged
while IFS= read -r -d '' file; do
	grep -qE '^[[:space:]]*failing([[:space:]]|$)' "$file" || grep -qE '^[[:space:]]*--[[:space:]]*bug[[:space:]]' "$file" || continue
	rel=${file#"$compiler"/}
	# Rule 4: built by the gate.
	case "$rel" in
		test/edsl/src/*)
			module=${rel#test/edsl/src/}
			module=${module%.idr}
			module=${module//\//.}
			checked=" $(sed -n 's/^checked=(\(.*\))$/\1/p' "$compiler/test/edsl/counterparts.sh") "
			[[ "$checked" == *" $module "* ]] || fail "$rel holds compile-fail tests, and counterparts.sh's checked list does not name $module"
			;;
		*/test/src/*)
			dir=${file%%/src/*}
			module=${file#"$dir"/src/}
			module=${module%.idr}
			module=${module//\//.}
			built=""
			for ipkg in "$dir"/*.ipkg; do
				built+=" $(modules_of "$ipkg" | tr '\n' ' ') $(sed -n 's/^[[:space:]]*main[[:space:]]*=[[:space:]]*//p' "$ipkg") "
			done
			[[ "$built" == *" $module "* ]] || fail "$rel holds compile-fail tests, and no manifest of ${dir#"$compiler"/} lists $module"
			;;
		*) fail "$rel holds compile-fail tests outside a test source directory" ;;
	esac
	# Rules 1 to 3, line by line.
	while IFS=$'\t' read -r kind line text control; do
		case "$kind" in
			bare) fail "$rel:$line: \`failing\` names no error, so any error passes it; name the one this program must raise" ;;
			orphan) fail "$rel:$line: the tag of $text stands above no \`failing\` line" ;;
			weak) fail "$rel:$line: a tagged \`failing\` names only \"$text\", which any type error holds; name the mismatch the bug raises" ;;
			tag)
				if [ -z "${classes[$text]:-}" ]; then
					fail "$rel:$line: the tag names $text, which bugs.list does not hold"
				else
					tagged[$text]=1
				fi
				if [ -z "$control" ]; then
					fail "$rel:$line: the tag of $text names no positive control: \`-- bug $text (control <name>): <the bug>\`"
				elif ! grep -qE "^([01][[:space:]]+)?$control[[:space:]]+:" "$file"; then
					fail "$rel:$line: the control $control of $text is no outermost declaration of this file"
				fi
				;;
		esac
	done < <(awk '
		function flush() { for (t in pending) { printf "orphan\t%d\t%s\t\n", pending[t], t; delete pending[t]; delete ctl[t] } }
		/^[[:space:]]*--[[:space:]]*bug[[:space:]]+[^[:space:]:(]+/ {
			s = $0; sub(/^[[:space:]]*--[[:space:]]*bug[[:space:]]+/, "", s)
			c = s; sub(/[[:space:]:(].*/, "", c)
			k = ""
			if (match(s, /^[^[:space:]:(]+[[:space:]]*\(control[[:space:]]+[^[:space:])]+\)/)) {
				k = substr(s, 1, RLENGTH); sub(/.*\(control[[:space:]]+/, "", k); sub(/\)$/, "", k)
			}
			pending[c] = NR; ctl[c] = k; next
		}
		/^[[:space:]]*(--|\|\|\|)/ { next }
		/^[[:space:]]*failing([[:space:]]|$)/ {
			if ($0 !~ /^[[:space:]]*failing[[:space:]]+"[^"]+/) printf "bare\t%d\t\t\n", NR
			n = 0; for (t in pending) n++
			if (n > 0 && $0 ~ /^[[:space:]]*failing[[:space:]]+"Mismatch( between:?)?[[:space:]]*"/) printf "weak\t%d\t%s\t\n", NR, "Mismatch between"
			for (t in pending) { printf "tag\t%d\t%s\t%s\n", pending[t], t, ctl[t]; delete pending[t]; delete ctl[t] }
			next
		}
		{ flush() }
		END { flush() }
	' "$file")
done < <(find "$compiler" -path '*/build' -prune -o -name '*.idr' -path '*/test/*' -type f -print0)

# TypeScript's compile-fail tests: a `// @ts-expect-error <what it refuses>` directive, which the typecheck (every .ts
# of the checkout is in the root project) fails when the line below it type-checks (TS2578). The same rules as an
# Idris block's: each states what it refuses (a bare directive passes on any error, as a bare `failing` does), and a
# bug's negative reads `// @ts-expect-error bug <class> (control <name>): <the bug>`, its class one bugs.list holds,
# its control an outermost declaration of the same file (the same program without the bug, which type-checks); a tag
# counts toward its class being typed.
root=$(cd "$compiler/.." && pwd)
while IFS= read -r -d '' file; do
	rel=${file#"$root"/}
	while IFS=: read -r line text; do
		if [[ ! "$text" =~ //[[:space:]]*@ts-expect-error[[:space:]]+[^[:space:]] ]]; then
			fail "$rel:$line: a @ts-expect-error states nothing it refuses, so any error passes it"
			continue
		fi
		[[ "$text" =~ //[[:space:]]*@ts-expect-error[[:space:]]+bug[[:space:]] ]] || continue
		if [[ ! "$text" =~ //[[:space:]]*@ts-expect-error[[:space:]]+bug[[:space:]]+([A-Z][0-9]+)[[:space:]]+\(control[[:space:]]+([A-Za-z_\$][A-Za-z0-9_\$]*)\):[[:space:]]*[^[:space:]] ]]; then
			fail "$rel:$line: a bug's @ts-expect-error reads \`// @ts-expect-error bug <class> (control <name>): <the bug>\`"
			continue
		fi
		class=${BASH_REMATCH[1]}
		control=${BASH_REMATCH[2]}
		if [ -z "${classes[$class]:-}" ]; then
			fail "$rel:$line: the tag names $class, which bugs.list does not hold"
		else
			tagged[$class]=1
		fi
		grep -qE "^(export[[:space:]]+)?(const|let|function|class|type|interface)[[:space:]]+$control\b" "$file" \
			|| fail "$rel:$line: the control $control of $class is no outermost declaration of this file"
	done < <(grep -nE '//[[:space:]]*@ts-expect-error' "$file")
done < <(grep -rlZ --include='*.ts' --include='*.tsx' --exclude-dir=node_modules --exclude-dir=vendor --exclude-dir=.git \
	--exclude-dir=.jj --exclude-dir=build --exclude-dir=dist '@ts-expect-error' "$root" || true)

for class in "${!classes[@]}"; do
	if [ "${classes[$class]}" = typed ] && [ -z "${tagged[$class]:-}" ]; then
		fail "bugs.list states $class typed, and no compile-fail test is tagged \`-- bug $class\`"
	fi
done

exit $failed
