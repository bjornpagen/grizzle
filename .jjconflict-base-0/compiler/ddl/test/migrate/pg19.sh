#!/bin/bash
# Migrate.Draft on PostgreSQL 19: the QTI modulePathsOf slice's drafted folders applied to scratch databases, each
# catalog compared with the reference install of the same schema (every object's own CREATE, in install order, no
# migration), by pg_dump --schema-only:
# - fresh: the slice's first folder installs the catalog the reference does;
# - grown: the bare layer, then the folder drafted against its snapshot creating both relations, equals the whole slice's;
# - dropped: the whole slice holding rows, then the folder drafted with --drop TimebackStored.MediaFile, equals the
#   slice without it, and ModulePath's rows stand;
# - unchanged: a redraft against a folder's own snapshot writes nothing.
# A folder runs as one transaction (psql --single-transaction), its files in name order.
# Usage (from compiler/ddl/test, after the Idris gate built grizzle-ddl-migrate): migrate/pg19.sh, with PGHOST/PGPORT
# naming a PostgreSQL 19 server.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
exe="$here/../build/exec/grizzle-ddl-migrate"
desc="$here/qti-modulepaths.desc"
work=$(mktemp -d)
dbs=()
cleanup() {
	for d in "${dbs[@]}"; do psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $d" > /dev/null; done
	rm -rf "$work"
}
trap cleanup EXIT
fail=0
newdb() { local d="gz_migrate_${1}_$$"; psql -X -q -d postgres -c "CREATE DATABASE $d"; dbs+=("$d"); echo "$d"; }
sql() { psql -X -q -d "$1" -v ON_ERROR_STOP=1 "${@:2}"; }
# apply <db> <folder>: the folder is one transaction, its files in name order.
apply() { cat "$2"/*.sql | sql "$1" --single-transaction; }
catalog() { pg_dump --schema-only --no-owner --no-privileges -d "$1" | grep -v '^--' | grep -v '^SET \|^SELECT pg_catalog.set_config\|^\\restrict\|^\\unrestrict' | sed '/^$/d'; }
same() {
	if ! catalog "$3" | grep -q '^CREATE TABLE '; then echo "FAILED: $1: $3 holds no table"; fail=1; return; fi
	if diff <(catalog "$2") <(catalog "$3") > "$work/$1.diff"; then echo "ok: $1"; else
		echo "FAILED: $1"; head -20 "$work/$1.diff"; fail=1
	fi
}
"$exe" slice "$desc" > "$work/full.desc"
"$exe" slice "$desc" MediaFile > "$work/small.desc"
draft() { local out="$work/$1"; mkdir -p "$out"; "$exe" draft "$2" "$out" "${@:3}" > "$work/$1.out"; }

# fresh
draft fresh "$work/full.desc"
ref_full=$(newdb ref_full)
"$exe" install "$work/full.desc" | sql "$ref_full"
fresh=$(newdb fresh)
apply "$fresh" "$work/fresh"
same "a fresh installation's folder installs the reference catalog" "$ref_full" "$fresh"

# grown: the bare layer, then both relations (an inclusion over live rows is refused, typed: the grizzle-ddl-migrate checks)
"$exe" slice "$desc" ModulePath MediaFile > "$work/bare.desc"
draft bare "$work/bare.desc"
draft grow "$work/full.desc" "$work/bare/snapshot.json"
grown=$(newdb grown)
apply "$grown" "$work/bare"
apply "$grown" "$work/grow"
same "the bare layer grown by both relations equals the whole slice" "$ref_full" "$grown"
draft small "$work/small.desc"

# dropped, over rows
dropped=$(newdb dropped)
apply "$dropped" "$work/fresh"
sql "$dropped" -c "INSERT INTO \"TimebackStored\".\"MediaFile\" VALUES ('png', '\\x01')" \
	-c "INSERT INTO \"TimebackStored\".\"ModulePath\" VALUES ('\\x01', 'm', 'p')"
if "$exe" draft "$work/small.desc" "$work/x" "$work/fresh/snapshot.json" > "$work/refused.out" 2>&1; then
	echo "FAILED: losing MediaFile with no --drop drafted"; fail=1
elif grep -q '^GZ1001 ' "$work/refused.out"; then echo "ok: losing MediaFile with no --drop is refused (GZ1001)"
else echo "FAILED: losing MediaFile: $(cat "$work/refused.out")"; fail=1; fi
draft drop "$work/small.desc" "$work/fresh/snapshot.json" --drop TimebackStored.MediaFile
apply "$dropped" "$work/drop"
ref_small=$(newdb ref_small)
"$exe" install "$work/small.desc" | sql "$ref_small"
same "the slice with MediaFile dropped equals the slice without it" "$ref_small" "$dropped"
rows=$(sql "$dropped" -Atc 'SELECT count(*) FROM "TimebackStored"."ModulePath"')
if [ "$rows" = 1 ]; then echo "ok: ModulePath's rows stand"; else echo "FAILED: ModulePath holds $rows rows"; fail=1; fi

# index dropped: a folder installing the slice with an extra index of ModulePath (on path), then the folder drafted
# against its snapshot dropping it while ModulePath stays, a plain DROP INDEX in the folder's one transaction (never
# CONCURRENTLY, which PostgreSQL refuses there: 25001). The dropping folder failing after the drop rolls back whole, the
# index still standing; applied, the catalog is the slice's.
mkdir -p "$work/ixa" "$work/ixb"
"$exe" index-drop "$work/full.desc" "$work/ixa" "$work/ixb" > /dev/null
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
has_index() { sql "$1" -Atc "SELECT count(*) FROM pg_indexes WHERE schemaname = 'TimebackStored' AND indexname = 'ch__TimebackStored__ModulePath__xid'"; }
=======
has_index() { sql "$1" -Atc "SELECT count(*) FROM pg_indexes WHERE schemaname = 'TimebackStored' AND indexname = 'ch__TimebackStored__ModulePath__pkey'"; }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
has_index() { sql "$1" -Atc "SELECT count(*) FROM pg_indexes WHERE schemaname = 'TimebackStored' AND indexname = 'ch__TimebackStored__ModulePath__pkey'"; }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
has_index() { sql "$1" -Atc "SELECT count(*) FROM pg_indexes WHERE schemaname = 'TimebackStored' AND indexname = 'ch__TimebackStored__ModulePath__pkey'"; }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
if grep -q '^DROP INDEX "TimebackStored"' "$work"/ixb/*.sql; then echo "ok: the dropping folder states a plain DROP INDEX"; else echo "FAILED: no plain DROP INDEX in $(cat "$work"/ixb/*.sql)"; fail=1; fi
indexed=$(newdb indexed)
apply "$indexed" "$work/ixa"
sql "$indexed" -c "INSERT INTO \"TimebackStored\".\"MediaFile\" VALUES ('png', '\\x01')" \
	-c "INSERT INTO \"TimebackStored\".\"ModulePath\" VALUES ('\\x01', 'm', 'p')"
if [ "$(has_index "$indexed")" = 1 ]; then echo "ok: the first folder installs the index"; else echo "FAILED: the index is not installed"; fail=1; fi
if { cat "$work"/ixb/*.sql; echo "SELECT 1 / 0;"; } | sql "$indexed" --single-transaction > "$work/ixfail.out" 2>&1; then
	echo "FAILED: the dropping folder followed by a failing statement committed"; fail=1
elif [ "$(has_index "$indexed")" = 1 ]; then echo "ok: the dropping folder failing after its drop rolls back, the index standing"
else echo "FAILED: a failed dropping folder left the index dropped"; fail=1; fi
apply "$indexed" "$work/ixb"
if [ "$(has_index "$indexed")" = 0 ]; then echo "ok: the dropping folder applies in one transaction"; else echo "FAILED: the index stands after its drop"; fail=1; fi
same "the slice with its extra index dropped equals the slice" "$ref_full" "$indexed"
rows=$(sql "$indexed" -Atc 'SELECT count(*) FROM "TimebackStored"."ModulePath"')
if [ "$rows" = 1 ]; then echo "ok: ModulePath's rows stand the index drop"; else echo "FAILED: ModulePath holds $rows rows after the index drop"; fail=1; fi

# unchanged
for s in fresh grow drop; do
	src=$work/full.desc
	[ "$s" = drop ] && src=$work/small.desc
	mkdir -p "$work/again-$s"
	out=$("$exe" draft "$src" "$work/again-$s" "$work/$s/snapshot.json" 2>&1 || true)
	if [ "$out" = unchanged ]; then echo "ok: a redraft against $s's snapshot is unchanged"; else echo "FAILED: redraft against $s: $out"; fail=1; fi
done
for s in fresh bare grow drop; do echo "folder $s: $(cd "$work/$s" && ls | tr '\n' ' ')"; done
exit $fail
