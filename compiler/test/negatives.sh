#!/usr/bin/env bash
# The workspace gate checks compile-fail directives across Idris and TypeScript:
#   1. Every Idris `failing` block names the error it must raise (`failing "<error>"`), never bare `failing`,
#      which would pass on any error at all (a typo or renamed import).
#   2. Every Idris test source holding a `failing` block belongs to a target in compiler/test/tests.list or
#      the edsl phase (compiler/test/lib.sh edsl_targets).
#   3. Every TypeScript `// @ts-expect-error` states what it refuses (never bare `// @ts-expect-error`).
set -euo pipefail
compiler=$(cd "$(dirname "$0")/.." && pwd)
root=$(cd "$compiler/.." && pwd)
failed=0
fail() {
	echo "negatives: $*" >&2
	failed=1
}

declare -A built
while read -r phase _ _ modules; do
	for module in $modules; do
		built["test/$phase/src/${module//./\/}.idr"]=1
	done
done < <(
	sed 's/#.*//' "$compiler/test/tests.list"
	sed -n '/^edsl_targets()/,/^EOF$/p' "$compiler/test/lib.sh" | awk '$1 == "edsl"'
)

while IFS= read -r -d '' file; do
	grep -qE '^[[:space:]]*failing([[:space:]]|$)' "$file" || continue
	rel=${file#"$compiler"/}
	[[ ${built[$rel]:-} ]] || fail "$rel holds compile-fail tests outside the gate's targets"
	while IFS= read -r line; do
		fail "$rel:$line: \`failing\` names no error, so any error passes it; name the one this program must raise"
	done < <(awk '
		/^[[:space:]]*failing([[:space:]]|$)/ && $0 !~ /^[[:space:]]*failing[[:space:]]+"[^"]+/ { print NR }
	' "$file")
done < <(find "$compiler" -path '*/build' -prune -o -name '*.idr' -path '*/test/*' -type f -print0)

while IFS= read -r -d '' file; do
	rel=${file#"$root"/}
	while IFS=: read -r line text; do
		if [[ ! "$text" =~ //[[:space:]]*@ts-expect-error[[:space:]]+[^[:space:]] ]]; then
			fail "$rel:$line: a @ts-expect-error states nothing it refuses, so any error passes it"
		fi
	done < <(grep -nE '//[[:space:]]*@ts-expect-error' "$file")
done < <(grep -rl --null --include='*.ts' --include='*.tsx' --exclude-dir=node_modules --exclude-dir=vendor --exclude-dir=.git \
	--exclude-dir=.jj --exclude-dir=.turbo --exclude-dir=.fallow --exclude-dir=build --exclude-dir=dist --exclude-dir=types \
	'@ts-expect-error' "$root" || true)

exit $failed
