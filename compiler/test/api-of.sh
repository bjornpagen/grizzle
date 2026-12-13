#!/bin/bash
# The public declarations of a package's modules, one line each, for the freeze (compiler/test/frozen-api.baseline):
# - `<module> <declaration line>` for every declaration that follows `export` or `public export`, as its first line
#   reads, with a one-line `data T = A | B` cut at its `=`;
# - `<module> <type> | <constructor>` for each constructor of an exported data type, one line each, whether written on
#   the declaration's line (`= A x | B`) or as the `where` block's lines,
# so adding a constructor adds a line and changes none, and renaming or removing one removes a line.
# Usage: api-of.sh <package directory>...
set -euo pipefail
for dir in "$@"; do
	(cd "$dir/src" && git ls-files '*.idr' | sort | while read -r f; do
		module=${f%.idr}
		module=${module//\//.}
		awk -v m="$module" '
			function trim(s) { sub(/^[ \t]+/, "", s); sub(/[ \t]+$/, "", s); return s }
			# a constructor line of an exported where-block: indented, not a doc comment, Name : type
			inwhere {
				if ($0 ~ /^[ \t]+[A-Z][A-Za-z0-9_'\'']*[ \t]*:/) { line = trim($0); print m " " type " | " line; next }
				if ($0 ~ /^[ \t]+\|\|\|/ || $0 ~ /^[ \t]*$/) { next }
				inwhere = 0
			}
			pending && NF {
				pending = 0
				line = trim($0)
				if (line ~ /^data / && line ~ /=/ && line !~ / where$/) {
					head = line; sub(/[ \t]*=.*$/, "", head)
					print m " " head
					rest = line; sub(/^[^=]*=[ \t]*/, "", rest)
					n = split(rest, arms, /[ \t]*\|[ \t]*/)
					for (i = 1; i <= n; i++) print m " " head " | " trim(arms[i])
					next
				}
				print m " " line
				if (line ~ /^data / && line ~ / where$/) { type = line; sub(/[ \t]*:.*$/, "", type); inwhere = 1 }
				next
			}
			/^(public )?export[ \t]*$/ { pending = 1 }
		' "$f"
	done)
done
