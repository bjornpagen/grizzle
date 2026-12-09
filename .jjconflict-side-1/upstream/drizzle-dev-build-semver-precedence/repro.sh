#!/bin/sh
# Resolves drizzle-orm in a fresh temporary project with pnpm (`pnpm install --lockfile-only`) at each range given, or
# at three ranges whose least version is 1.0.0-rc.6 or an earlier rc, and prints the version the lockfile resolves for
# each: `sh repro.sh [range ...]`. Each prints 1.0.0-rc.5-ab785fc, a dev build published on 2026-08-11, where
# 1.0.0-rc.6 (2026-11-20) is the release the range asks for.
set -eu
if [ "$#" -eq 0 ]; then
	set -- ">=1.0.0-rc.6" "^1.0.0-rc.6" "^1.0.0-rc.5"
fi
for range in "$@"; do
	dir="$(mktemp -d)"
	printf '{ "name": "repro", "private": true, "dependencies": { "drizzle-orm": "%s" } }\n' "$range" > "$dir/package.json"
	(cd "$dir" && pnpm install --lockfile-only --ignore-scripts --reporter=silent)
	resolved="$(sed -n 's/^  drizzle-orm@\([^:(]*\).*/\1/p' "$dir/pnpm-lock.yaml" | head -n 1)"
	printf '%s\t%s\n' "$range" "$resolved"
done
