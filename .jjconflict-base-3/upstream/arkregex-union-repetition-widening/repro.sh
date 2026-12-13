#!/bin/sh
# Type-checks repro.ts against an arkregex release from npm, stock or with quantify.patch applied to its published
# out/quantify.d.ts: `sh repro.sh <arkregex version> <typescript version> [patched]`. Stock 0.0.21 and 0.0.22 report four
# errors (the header of repro.ts below); patched, none. skipLibCheck is off, so a patch that drew TS2590 would say so.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
dir="$(mktemp -d)"
cat > "$dir/repro.ts" <<'TS'
// The reproduction: each line states what an exact inference gives. Stock arkregex 0.0.21 and 0.0.22 fail the first
// three (a union atom repeated past twice widens to `${string}`) and the expect-error (the widened type admits a 15-letter
// string); with quantify.patch all pass, [ab]{16} exact (65,536 members) and [abcdefgh]{6} (262,144) widened.
import type { regex } from "arkregex"
type Exact<t, u> = [t] extends [u] ? ([u] extends [t] ? true : t) : t
export const three: Exact<regex.infer<"^[ab]{3}$">, "aaa" | "aab" | "aba" | "abb" | "baa" | "bab" | "bba" | "bbb"> = true
export const upTo: Exact<regex.infer<"^(a|b){1,3}$">, "a" | "b" | "aa" | "ab" | "ba" | "bb" | "aaa" | "aab" | "aba" | "abb" | "baa" | "bab" | "bba" | "bbb"> = true
export const open: Exact<regex.infer<"^[ab]{3,}$">, `aaa${string}` | `aab${string}` | `aba${string}` | `abb${string}` | `baa${string}` | `bab${string}` | `bba${string}` | `bbb${string}`> = true
export const sixteen: regex.infer<"^[ab]{16}$"> = "abababababababab"
// @ts-expect-error a member of 16 that the 65,536 exclude
export const notSixteen: regex.infer<"^[ab]{16}$"> = "abababababababa"
export const wide: regex.infer<"^[abcdefgh]{6}$"> = "abcdef"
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
	patch -p1 -d node_modules/arkregex < "$here/quantify.patch"
fi
npx tsc -p tsconfig.json
