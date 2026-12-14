#!/bin/bash
# Real QTI reads on PostgreSQL 19 (QtiLower's goldens, lane N-EMIT): for each case whose goldens exist, the generated
# DDL installs whole on a fresh database, rows are loaded as the owner, and each read's statement, prepared exactly as
# the generated module states it (golden/<case>/<m>.statements.sql), answers the expected rows in the canonical order
# under a generic plan that reads its table by the planned index (no sequential scan). Usage (after grizzle-lower-qti
# built and its goldens hold), with PGHOST/PGPORT naming a PostgreSQL 19 server: `pg19-qti.sh`.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
hex() { printf '\\x'; printf "$1%.0s" $(seq 64); }

# fresh <name>: a fresh database for one case, dropped at exit.
dbs=()
cleanup() { for d in "${dbs[@]}"; do psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $d"; done; }
trap cleanup EXIT
fresh() {
	local d="grizzle_nemit_$1_$$"
	psql -X -q -d postgres -c "CREATE DATABASE $d"
	dbs+=("$d")
	echo "$d"
}
run() { local d=$1; shift; psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 "$@"; }

# expect <case> <db> <statement line> <execute args> <expected rows> <index>: the rows, then the generic plan's scan.
expect() {
	local c=$1 d=$2 prepare=$3 args=$4 want=$5 index=$6 name got plan
	name=$(sed -n 's/^PREPARE \([^(]*\)(.*/\1/p' <<<"$prepare")
	got=$(run "$d" -c "SET plan_cache_mode = force_generic_plan" -c "$prepare" -c "EXECUTE $name($args)")
	if [ "$got" != "$want" ]; then
		printf 'pg19-qti: %s answered:\n%s\nexpected:\n%s\n' "$c" "$got" "$want" >&2
		exit 1
	fi
	plan=$(run "$d" -c "SET plan_cache_mode = force_generic_plan" -c "$prepare" -c "EXPLAIN (COSTS OFF) EXECUTE $name($args)")
	if grep -q "Seq Scan" <<<"$plan" || ! grep -q "Index.*Scan using \"\{0,1\}$index\"\{0,1\} " <<<"$plan"; then
		printf 'pg19-qti: %s does not seek %s:\n%s\n' "$c" "$index" "$plan" >&2
		exit 1
	fi
	echo "pg19-qti: $c answers its rows; its generic plan:"
	echo "$plan"
}

# pantry's author_app_author_packageOf: a seek by the whole key, so at most one row and no ORDER BY.
g="$here/golden/pantry-packageof"
if [ -f "$g/pantry.ddl.sql" ]; then
	d=$(fresh pantry)
	run "$d" -f "$g/pantry.ddl.sql"
	run "$d" -c "INSERT INTO \"Qti\".\"Package\" VALUES ('$(hex a)'::bytea, '$(hex 1)'::bytea), ('$(hex b)'::bytea, '$(hex 2)'::bytea)"
	prepare=$(sed -n 1p "$g/pantry.statements.sql")
	expect "author_app_author_packageOf" "$d" "$prepare" "'$(hex 2)'::bytea" "$(hex b)|$(hex 2)" "Package_pkey"
	expect "author_app_author_packageOf (no such package)" "$d" "$prepare" "'$(hex 3)'::bytea" "" "Package_pkey"
fi

# timeback's modulePathsOf: a key set, unnested, each key sought in ModulePath's key; the rows by the whole heading.
g="$here/golden/qti-modulepaths"
if [ -f "$g/timeback.ddl.sql" ]; then
	d=$(fresh timeback)
	run "$d" -f "$g/timeback.ddl.sql"
	run "$d" -c "INSERT INTO \"TimebackStored\".\"MediaFile\" VALUES ('json', '$(hex 1)'::bytea), ('json', '$(hex 2)'::bytea), ('json', '$(hex 3)'::bytea)" \
		-c "INSERT INTO \"TimebackStored\".\"ModulePath\" VALUES ('$(hex 1)'::bytea, 'b', '/b'), ('$(hex 1)'::bytea, 'a', '/a'), ('$(hex 2)'::bytea, 'c', '/c'), ('$(hex 3)'::bytea, 'z', '/z')"
	prepare=$(sed -n 1p "$g/timeback.statements.sql")
	type=$(sed -n 's/^PREPARE [^(]*(\([^)]*\)).*/\1/p' <<<"$prepare")
	expect "timeback_reader_app_reader_modulePathsOf" "$d" "$prepare" "ARRAY[ROW('$(hex 2)'::bytea), ROW('$(hex 1)'::bytea)]::$type" \
		"$(printf '%s\n' "$(hex 1)|a|/a" "$(hex 1)|b|/b" "$(hex 2)|c|/c")" "ModulePath_pkey"
fi
