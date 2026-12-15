#!/bin/bash
# A sequence and its folds on PostgreSQL 19 (lane N-FOLDS): bags.desc's generated DDL installs whole on a fresh
# database; openBags writes each bag's count and folds at their monoids' identities; appendLines appends lines, and
# every appended line advances its bag's count, its sum and its max in one keyed update of the bag, so bagOf (one
# keyed read, an index scan under a generic plan) answers them with no scan of the lines; a replayed append advances
# nothing; lines of no bag, or whose positions do not continue their bag's count, are refused whole under the sequence (23514). Usage (after
# grizzle-lower-qti built and its goldens hold), with PGHOST/PGPORT naming a PostgreSQL 19 server: `pg19-folds.sh`.
set -euo pipefail
unset PGHOSTADDR PGOPTIONS PGSERVICE PGSERVICEFILE PGSSLMODE PGTARGETSESSIONATTRS PGCLIENTENCODING PGDATESTYLE PGTZ PSQLRC CDPATH
export LC_ALL=C.UTF-8
here=$(cd "$(dirname "$0")" && pwd)
g="$here/golden/bags"
d="grizzle_nfolds_$$"
roles=()
cleanup() {
	psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $d"
	for r in "${roles[@]}"; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\""; done
}
trap cleanup EXIT
run() { psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 "$@"; }
for f in "$g/bags.ddl.sql" "$g/bags.statements.sql"; do [ -f "$f" ] || { echo "pg19-folds: $f is missing" >&2; exit 1; }; done
for r in $(sed -n 's/^CREATE ROLE "\([^"]*\)".*/\1/p' "$g/bags.ddl.sql"); do
	if [ -n "$(psql -X -q -A -t -d postgres -c "SELECT 1 FROM pg_roles WHERE rolname = '$r'")" ]; then
		echo "pg19-folds: the role $r already exists on this cluster; another run holds it" >&2
		exit 1
	fi
	roles+=("$r")
done
psql -X -q -d postgres -c "CREATE DATABASE $d"
run -f "$g/bags.ddl.sql" >/dev/null

# The statements: the read bagOf, then the writes' calls (openBags, then appendLines: its arrays at, bag, w), one a line.
name() { sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$1"; }
read=$(sed -n 1p "$g/bags.statements.sql")
openCall=$(sed -n 2p "$g/bags.statements.sql")
appendCall=$(sed -n 3p "$g/bags.statements.sql")
rn=$(name "$read"); an=$(name "$appendCall"); on=$(name "$openCall")
as=(-c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Bags__packing"' -c 'SET ROLE "r__Bags__packer"' -c "SET grizzle_r.claims = '{}'"
	-c "SET plan_cache_mode = force_generic_plan" -c "$read" -c "$appendCall" -c "$openCall")
call() { psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose "${as[@]}" -c "$1" 2>&1; }
bag() { run "${as[@]}" -c "EXECUTE $rn($1)"; }
expect() {
	if [ "$2" != "$3" ]; then printf 'pg19-folds: %s answered:\n%s\nexpected:\n%s\n' "$1" "$2" "$3" >&2; exit 1; fi
	echo "pg19-folds: $1"
}

call "EXECUTE $on('{1,2}')" >/dev/null
expect "an opened bag holds its count and folds at their identities" "$(bag 1)" "-2147483648|0|0"

call "EXECUTE $an('{0,1,2}', '{1,1,1}', '{5,7,3}')" >/dev/null
expect "three appended lines advance the bag's count, sum and max" "$(bag 1)" "7|3|15"

call "EXECUTE $an('{3,0}', '{1,2}', '{11,4}')" >/dev/null
expect "an append across two bags advances each by its own lines" "$(bag 1),$(bag 2)" "11|4|26,4|1|4"

call "EXECUTE $an('{3}', '{1}', '{11}')" >/dev/null
expect "a replayed line advances nothing" "$(bag 1)" "11|4|26"

gap=$(call "EXECUTE $an('{6}', '{1}', '{1}')" || true)
if ! grep -q "CONSTRAINT NAME:  lines" <<<"$gap"; then
	printf 'pg19-folds: a line past its bag'"'"'s count was not refused under the sequence:\n%s\n' "$gap" >&2; exit 1
fi
expect "a line past its bag's count is refused whole under the sequence, nothing advanced" "$(bag 1)" "11|4|26"

orphan=$(call "EXECUTE $an('{0}', '{9}', '{1}')" || true)
if ! grep -q "23514" <<<"$orphan" || ! grep -q "CONSTRAINT NAME:  lines" <<<"$orphan"; then
	printf 'pg19-folds: a line of no bag was not refused under the sequence:\n%s\n' "$orphan" >&2; exit 1
fi
echo "pg19-folds: a line of no bag is refused under the sequence by its append check"

lines=$(run -c 'SELECT count(*) FROM "Bags"."Line"')
expect "the lines stored are the five appended" "$lines" "5"

plan=$(run "${as[@]}" -c "EXPLAIN (COSTS OFF) EXECUTE $rn(1)")
if grep -q "Seq Scan" <<<"$plan" || grep -q '"Line"' <<<"$plan" || ! grep -q 'Index.*Scan using' <<<"$plan"; then
	printf 'pg19-folds: bagOf is not one keyed read of the bag:\n%s\n' "$plan" >&2; exit 1
fi
echo "pg19-folds: bagOf reads the bag by its key, no line scanned; its generic plan:"
echo "$plan"

# The budgets: a bag of 20,000 lines reads its folds in the buffers of one key probe (at most 3: the index's root, its
# leaf and the row's page), and a line appended to it costs what a line appended to an empty bag costs, within the
# index's added depth (8 buffers): no work grows with the family.
n=20000
csv() { local v=$1 k=$2; printf "%s" "$v"; for _ in $(seq 2 "$k"); do printf ",%s" "$v"; done; }
call "EXECUTE $on('{3}')" >/dev/null
big=$(mktemp)
printf "EXECUTE %s('{%s}', '{%s}', '{%s}');\n" "$an" "$(seq -s, 1 $n)" "$(csv 2 $n)" "$(csv 1 $n)" > "$big"
out=$(psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 "${as[@]}" -f "$big" 2>&1) || { echo "pg19-folds: appending 20,000 lines failed: $out" >&2; rm -f "$big"; exit 1; }
rm -f "$big"
expect "20,000 lines appended in one call advance their bag by their count, sum and max" "$(bag 2)" "4|20001|20004"
buffers() { run "${as[@]}" -c "EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF) $1" | sed -n 's/.*Buffers: shared hit=\([0-9]*\).*/\1/p' | head -1; }
read=$(buffers "EXECUTE $rn(2)")
if [ -z "$read" ] || [ "$read" -gt 3 ]; then echo "pg19-folds: bagOf over 20,000 lines read $read buffers, past its budget of 3" >&2; exit 1; fi
echo "pg19-folds: bagOf over 20,000 lines reads $read buffers (budget 3)"
small=$(buffers "EXECUTE $an('{0}', '{3}', '{9}')")
big=$(buffers "EXECUTE $an('{20001}', '{2}', '{9}')")
if [ -z "$small" ] || [ -z "$big" ] || [ "$big" -gt $((small + 8)) ]; then
	echo "pg19-folds: a line appended to a bag of 20,001 lines took $big buffers, an empty bag's $small: past its budget of $((small + 8))" >&2; exit 1
fi
echo "pg19-folds: a line appended to a bag of 20,001 lines takes $big buffers, to an empty bag $small (budget $((small + 8)))"
expect "the two lines advance their bags" "$(bag 2),$(bag 3)" "9|20002|20013,9|1|9"
