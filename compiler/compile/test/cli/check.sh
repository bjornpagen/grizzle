#!/bin/bash
# The engine's diagnostic contracts on protocol version 2, run by compiler/test/build.sh against the engine it built:
#   compiler/compile/test/cli/check.sh <grizzle-compile>
# requests.jsonl holds 21 requests (indexed.jsonl the same, each with its kind and label: seven cases each for generate,
# plan and migrateNew), answered on one run, one line each, nothing on standard error; verify.jq holds each answer to its
# case's outcome, stated by node independently of the engine. The QTI module-paths project's request
# (test/fixtures/consumers/qti) is answered exactly qti-answer.jsonl, the engine's explicit limit on it: an answer that
# changes is a change to review, never a success to assume.
set -euo pipefail
engine=$1
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../../../.." && pwd)
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
"$engine" < "$here/requests.jsonl" > "$scratch/answers.jsonl" 2> "$scratch/stderr"
if [ -s "$scratch/stderr" ]; then
	echo "compile/test/cli: the engine wrote to standard error:" >&2
	cat "$scratch/stderr" >&2
	exit 1
fi
if [ "$(wc -l < "$scratch/answers.jsonl")" -ne "$(wc -l < "$here/indexed.jsonl")" ]; then
	echo "compile/test/cli: $(wc -l < "$scratch/answers.jsonl") answers to $(wc -l < "$here/indexed.jsonl") requests" >&2
	exit 1
fi
jq -cs --slurpfile cases "$here/indexed.jsonl" -f "$here/verify.jq" "$scratch/answers.jsonl" > "$scratch/mismatches.json"
if [ "$(jq 'length' "$scratch/mismatches.json")" -ne 0 ]; then
	echo "compile/test/cli: answers differ from their cases (line, kind, case, got):" >&2
	jq -c '.[] | [.line, .kind, .case, .got]' "$scratch/mismatches.json" >&2
	exit 1
fi
"$engine" < "$repo/test/fixtures/consumers/qti/module-paths.request.jsonl" > "$scratch/qti.jsonl"
if ! cmp -s "$scratch/qti.jsonl" "$here/qti-answer.jsonl"; then
	echo "compile/test/cli: the QTI module-paths answer differs from qti-answer.jsonl:" >&2
	diff "$here/qti-answer.jsonl" "$scratch/qti.jsonl" >&2 || true
	exit 1
fi
echo "compile/test/cli: $(wc -l < "$here/indexed.jsonl") answers hold their cases; the QTI answer holds"
