#!/usr/bin/env bash
# Stored derived relations maintained on PostgreSQL 19 (lane C-DELTA): writes MaintainTest's scripts and runs each on a
# fresh database. Every case must pass (the delta equation and untouched rows hold in each write's transaction), and
# every control (its delta's first term alone) must fail on the delta equation.
# Usage: compiler/analysis/test/maintain.sh <transactions per case>   (PGHOST/PGPORT name the server; build first
# with compiler/test/build.sh)
set -euo pipefail
count=${1:?usage: maintain.sh <transactions per case>}
test=$(cd "$(dirname "$0")" && pwd)
out=$(mktemp -d)
trap 'rm -rf "$out"; dropdb --if-exists grizzle_maintain_$$ >/dev/null 2>&1 || true' EXIT
"$test/build/exec/grizzle-maintain-test" "$out" "$count"
createdb grizzle_maintain_$$
status=0
for script in "$out"/case-*[0-9].sql "$out"/case-*-control.sql; do
	name=$(basename "$script" .sql)
	if psql -X -q -d grizzle_maintain_$$ -f "$script" > "$out/$name.log" 2>&1; then verdict=pass; else verdict=fail; fi
	case "$name:$verdict" in
	*-control:fail)
		grep -q "delta equation fails" "$out/$name.log" || { echo "$name: failed, but not on the delta equation"; status=1; }
		echo "$name: caught" ;;
	*-control:pass) echo "$name: NOT caught"; status=1 ;;
	*:pass) echo "$name: pass" ;;
	*) echo "$name: FAIL"; cat "$out/$name.log"; status=1 ;;
	esac
done
exit $status
