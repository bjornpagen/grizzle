#!/bin/bash
# The engines' differential: two builds of grizzle-compile (the pinned Idris 2 on Chez and an independent native build,
# each named by its executable) answer the same request lines with the same bytes, refusal for refusal:
#   compiler/compile/test/differential/run.sh <engine> <other engine>
# Its requests: the 21 diagnostic cases (compiler/compile/test/cli/requests.jsonl), QTI's module-paths project
# (test/fixtures/consumers/qti/module-paths.request.jsonl) and the Shop project (shop.request.jsonl beside this script,
# which the command line's own test holds to the request it writes for test/e2e/consumer/v1). Each engine reads every
# file on one run, writes nothing to standard error and exits 0; the first answer line that differs fails the run,
# printed from both engines.
set -euo pipefail
first=$1
second=$2
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../../../.." && pwd)
requests=(
	"$repo/compiler/compile/test/cli/requests.jsonl"
	"$repo/test/fixtures/consumers/qti/module-paths.request.jsonl"
	"$here/shop.request.jsonl"
)
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
answer() {
	local engine=$1 request=$2 out=$3
	"$engine" < "$request" > "$out" 2> "$out.stderr"
	if [ -s "$out.stderr" ]; then
		echo "differential: $engine wrote to standard error on $request:" >&2
		cat "$out.stderr" >&2
		exit 1
	fi
	if [ "$(wc -l < "$out")" -ne "$(wc -l < "$request")" ]; then
		echo "differential: $engine answered $(wc -l < "$out") lines to $(wc -l < "$request") requests of $request" >&2
		exit 1
	fi
}
total=0
for request in "${requests[@]}"; do
	answer "$first" "$request" "$scratch/a"
	answer "$second" "$request" "$scratch/b"
	if ! cmp -s "$scratch/a" "$scratch/b"; then
		line=$({ cmp "$scratch/a" "$scratch/b" || true; } | sed -n 's/.* line \([0-9]*\).*/\1/p')
		echo "differential: $request line $line answered differently:" >&2
		echo "  $first: $(sed -n "${line}p" "$scratch/a" | cut -c1-400)" >&2
		echo "  $second: $(sed -n "${line}p" "$scratch/b" | cut -c1-400)" >&2
		exit 1
	fi
	total=$((total + $(wc -l < "$request")))
done
echo "differential: $total answers identical from both engines"
