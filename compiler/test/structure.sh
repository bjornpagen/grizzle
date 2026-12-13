#!/bin/bash
# The compiler's structural rules, checked before anything builds:
# - no package cycle: each package depends only on packages before it in the one order (compiler/README.md), so no
#   lower package can reach a higher one (analysis never depends on plan);
# - module size: an Idris module is at most 350 lines (Neon reviews a module whole); the modules longer than that when
#   the rule came in are listed with their lengths in module-lines.baseline, and each may only shrink;
# - the freeze (Neon PM r26, until the first end-to-end run): every public declaration of grizzle-core and grizzle-ir
#   in frozen-api.baseline still stands exactly as written; additions are free, renames and removals wait. The
#   baseline is deleted, with this rule, in the commit after the first end-to-end run.
set -euo pipefail
compiler=$(cd "$(dirname "$0")/.." && pwd)
failed=0
order=(core ir edsl analysis plan ddl lower den oracle compile)

# Packages a manifest depends on, by their directory names.
depends_of() {
	awk '/^depends[ \t]*=/{l=1; sub(/^depends[ \t]*=/,"")} l && /^[a-z]+[ \t]*=/ && !/^depends/{l=0} l{gsub(/[ \t,]/," "); for(i=1;i<=NF;i++) print $i}' "$1" \
		| sed 's/^grizzle-//'
}
for i in "${!order[@]}"; do
	p=${order[$i]}
	earlier=" ${order[*]:0:$i} "
	for d in $(depends_of "$compiler/$p/grizzle-$p.ipkg"); do
		if [[ "$earlier" != *" $d "* ]]; then
			echo "structure: grizzle-$p depends on grizzle-$d, which is not before it (${order[*]}): a package cycle" >&2
			failed=1
		fi
	done
done

while IFS= read -r f; do
	n=$(wc -l < "$compiler/$f")
	if [ "$n" -gt 350 ]; then
		allowed=$(awk -v f="$f" '$1 == f { print $2 }' "$compiler/test/module-lines.baseline")
		if [ -z "$allowed" ]; then
			echo "structure: $f has $n lines (at most 350: split it before its Neon review)" >&2
			failed=1
		elif [ "$n" -gt "$allowed" ]; then
			echo "structure: $f has $n lines, past its $allowed (a module over 350 lines may only shrink)" >&2
			failed=1
		fi
	fi
done < <(cd "$compiler" && git ls-files '*.idr')

if [ -f "$compiler/test/frozen-api.baseline" ]; then
	current=$("$compiler/test/api-of.sh" "$compiler/core" "$compiler/ir" | sort)
	missing=$(comm -23 <(sort "$compiler/test/frozen-api.baseline") <(echo "$current"))
	if [ -n "$missing" ]; then
		echo "structure: the freeze (no public signature of grizzle-core or grizzle-ir changes before the first end-to-end run) is broken; these declarations are renamed, changed or removed:" >&2
		echo "$missing" >&2
		failed=1
	fi
fi
exit $failed
