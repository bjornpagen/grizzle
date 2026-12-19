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
# Usage (from compiler/test/ddl, after the Idris gate built grizzle-ddl-migrate): migrate/pg19.sh, with PGHOST/PGPORT
# naming a PostgreSQL 19 server.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
exe="$here/../../build/tools/grizzle-ddl-migrate"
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
# apply <db> <folder>: transactional files run in --single-transaction; files marked `-- grizzle: no-transaction`
# run standalone outside any transaction block, in name order.
apply() {
	local tx=() f
	flush_tx() {
		if [ "${#tx[@]}" -gt 0 ]; then
			cat "${tx[@]}" | sql "$1" --single-transaction
			tx=()
		fi
	}
	for f in "$2"/*.sql; do
		if head -n 1 "$f" | grep -qx -- '-- grizzle: no-transaction'; then
			flush_tx "$1"
			sql "$1" -f "$f"
		elif head -n 1 "$f" | grep -qx -- '-- grizzle: new-transaction'; then
			flush_tx "$1"
			tx+=("$f")
		else
			tx+=("$f")
		fi
	done
	flush_tx "$1"
}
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
# against its snapshot dropping it while ModulePath stays, via `-- grizzle: no-transaction` and
# `DROP INDEX CONCURRENTLY IF EXISTS` (non-blocking SHARE UPDATE EXCLUSIVE on live tables, idempotent on retry).
mkdir -p "$work/ixa" "$work/ixb"
"$exe" index-drop "$work/full.desc" "$work/ixa" "$work/ixb" > /dev/null
has_index() { sql "$1" -Atc "SELECT count(*) FROM pg_indexes WHERE schemaname = 'TimebackStored' AND indexname = 'ch__TimebackStored__ModulePath__pkey'"; }
if grep -q '^-- grizzle: no-transaction$' "$work"/ixb/*.sql && grep -q '^DROP INDEX CONCURRENTLY IF EXISTS "TimebackStored"' "$work"/ixb/*.sql; then
	echo "ok: the dropping folder states -- grizzle: no-transaction + DROP INDEX CONCURRENTLY IF EXISTS"
else
	echo "FAILED: expected -- grizzle: no-transaction + DROP INDEX CONCURRENTLY IF EXISTS in $(cat "$work"/ixb/*.sql)"
	fail=1
fi
indexed=$(newdb indexed)
apply "$indexed" "$work/ixa"
sql "$indexed" -c "INSERT INTO \"TimebackStored\".\"MediaFile\" VALUES ('png', '\\x01')" \
	-c "INSERT INTO \"TimebackStored\".\"ModulePath\" VALUES ('\\x01', 'm', 'p')"
if [ "$(has_index "$indexed")" = 1 ]; then echo "ok: the first folder installs the index"; else echo "FAILED: the index is not installed"; fail=1; fi
apply "$indexed" "$work/ixb"
if [ "$(has_index "$indexed")" = 0 ]; then echo "ok: the online dropping folder drops the index"; else echo "FAILED: the index stands after its drop"; fail=1; fi
apply "$indexed" "$work/ixb"
if [ "$(has_index "$indexed")" = 0 ]; then echo "ok: re-applying the online dropping folder is idempotent (IF EXISTS)"; else echo "FAILED: re-apply failed"; fail=1; fi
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
