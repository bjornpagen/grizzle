#!/bin/sh
# Type-checks repro.ts against an arkregex release from npm, stock or with regex.patch applied to its published
# out/regex.d.ts: `sh repro.sh <arkregex version> <typescript version> [patched]`. Stock 0.0.16 to 0.0.22 report the
# false branch of a widened pattern's test as never (repro.ts's `rejected` and `kept`); patched, nothing. skipLibCheck is
# off, so the patched declarations check too.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
dir="$(mktemp -d)"
cat > "$dir/repro.ts" <<'TS'
import { regex } from "arkregex"

// true when t is exactly u, else t itself, so a mismatch names the inferred type
type Exact<t, u> = [t] extends [u] ? ([u] extends [t] ? true : t) : t

// [0-9]+ infers string, so test's guard is `s is string`
const widened = regex("^[+-]?[0-9]+$", "u")
// a finite language: the guard narrows a match to its members
const literal = regex("^(a|b)$", "u")
declare const s: string

export const branches = (): void => {
	if (!widened.test(s)) {
		// a string the pattern does not match is still a string: stock arkregex narrows it to never
		const rejected: Exact<typeof s, string> = true
		void rejected
	}
	if (literal.test(s)) {
		const matched: Exact<typeof s, "a" | "b"> = true
		void matched
	}
}

// regex.as widens to string unless told otherwise, and tests as a boolean too
export const dynamic = (other: string): void => {
	const r = regex.as("^x$")
	if (!r.test(other)) {
		const kept: Exact<typeof other, string> = true
		void kept
	}
}
TS
cat > "$dir/package.json" <<'JSON'
{ "name": "repro", "private": true, "type": "module" }
JSON
cat > "$dir/tsconfig.json" <<'JSON'
{
	"compilerOptions": {
		"target": "esnext",
		"module": "nodenext",
		"strict": true,
		"noEmit": true,
		"skipLibCheck": false
	},
	"files": ["repro.ts"]
}
JSON
cd "$dir"
npm install --silent "arkregex@$1" "typescript@$2"
if [ "${3:-}" = patched ]; then
	patch -p1 -d node_modules/arkregex < "$here/regex.patch"
fi
npx tsc -p tsconfig.json
