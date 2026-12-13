#!/bin/bash
# The compiler's structural rule, checked before anything builds: no package cycle. Each package depends only on
# packages before it in the one order (compiler/README.md), so no lower package can reach a higher one (analysis never
# depends on plan).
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

exit $failed
