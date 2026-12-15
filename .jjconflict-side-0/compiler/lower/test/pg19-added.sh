#!/bin/bash
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
# `added R` on PostgreSQL 19 (lane N-ADDED, QtiLower's golden/added and golden/added-strata): each case's generated DDL
# installs whole on a fresh database, Product holds a row before the call, and addProducts is called with that very row
# and a new one.
=======
# `added R` on PostgreSQL 19 (lane N-ADDED, QtiLower's golden/added, golden/added-strata and golden/added-param): each
# case's generated DDL installs whole on a fresh database, Product holds a row before the call, and the call is given
# that very row and a new one.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
# `added R` on PostgreSQL 19 (lane N-ADDED, QtiLower's golden/added, golden/added-strata and golden/added-param): each
# case's generated DDL installs whole on a fresh database, Product holds a row before the call, and the call is given
# that very row and a new one.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
# `added R` on PostgreSQL 19 (lane N-ADDED, QtiLower's golden/added, golden/added-strata and golden/added-param): each
# case's generated DDL installs whole on a fresh database, Product holds a row before the call, and the call is given
# that very row and a new one.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
#
# - added: its read-back `added` (the tuples the call added to Product, which its insert returns into the function's
#   arrays) answers the new row alone: the stored row the insert skips (ON CONFLICT DO NOTHING, an identical replay) is
#   no tuple the call added, so a read-back reading Product itself, which answers both, fails here.
# - added-strata: its second stratum inserts into Listed the skus of the tuples its first stratum added to Product, and
#   its read-back `listed` reads the tuples that stratum added to Listed: the new sku alone.
#
# A second call of the same rows adds nothing, and each read-back answers no row. Usage (after grizzle-lower-qti's
# goldens hold), with PGHOST/PGPORT naming a PostgreSQL 19 server: `pg19-added.sh`.
set -euo pipefail
unset PGHOSTADDR PGOPTIONS PGSERVICE PGSERVICEFILE PGSSLMODE PGTARGETSESSIONATTRS PGCLIENTENCODING PGDATESTYLE PGTZ PSQLRC CDPATH
export LC_ALL=C.UTF-8
here=$(cd "$(dirname "$0")" && pwd)

d=
roles=()
cleanup() {
	[ -z "$d" ] || psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $d"
	for r in "${roles[@]}"; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\""; done
	d=
	roles=()
}
trap cleanup EXIT
run() { psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 "$@"; }
expect() {
	if [ "$2" != "$3" ]; then
		printf 'pg19-added: %s answered %s, expected %s\n' "$1" "$2" "$3" >&2
		exit 1
	fi
	echo "pg19-added: $1 answers $2"
}

# check <case> <OUT columns read back> <first call's answer> <a table and its expected skus after it>
check() {
	local g="$here/golden/$1" fn r
	[ -f "$g/shop.ddl.sql" ] || { echo "pg19-added: $g/shop.ddl.sql is missing" >&2; exit 1; }
	for r in $(sed -n 's/^CREATE ROLE "\([^"]*\)".*/\1/p' "$g/shop.ddl.sql"); do
		if [ -n "$(psql -X -q -A -t -d postgres -c "SELECT 1 FROM pg_roles WHERE rolname = '$r'")" ]; then
			echo "pg19-added: the role $r already exists on this cluster; another run holds it" >&2
			exit 1
		fi
		roles+=("$r")
	done
	d="grizzle_nadded_$$"
	psql -X -q -d postgres -c "CREATE DATABASE $d"
	run -f "$g/shop.ddl.sql" >/dev/null
	# The write function: the one the module's call statement names, its parameters Product's two arrays (name, sku).
	fn=$(sed -n 's/.*FROM \("[^"]*"\.w__[a-z0-9_]*\)(.*/\1/p' "$g/shop.statements.sql" | head -1)
	[ -n "$fn" ] || { echo "pg19-added: no write call in $g/shop.statements.sql" >&2; exit 1; }
	call() {
		run -c "BEGIN" -c "SELECT set_config('grizzle_r.claims', '{}', true) IS NOT NULL" \
			-c "SELECT $2 FROM $fn(ARRAY['Widget', 'Gadget'], ARRAY['SKU-1', 'SKU-2']) AS c" -c "COMMIT" | sed -n 2p
	}
	run -c "INSERT INTO \"Shop\".\"Product\" VALUES ('Widget', 'SKU-1')"
	expect "$1: the first call's read-back (SKU-1 stored before it)" "$(call "$@")" "$3"
	expect "$1: $4 after it" "$(run -c "SELECT string_agg(sku, ',' ORDER BY sku) FROM \"Shop\".\"$4\"")" "$5"
	expect "$1: a second call of the same rows" "$(call "$@")" "$(sed 's/{[^}]*}/{}/g' <<<"$3")"
	cleanup
}

check added "o__1, o__2" "{Gadget}|{SKU-2}" Product "SKU-1,SKU-2"
check added-strata "o__1" "{SKU-2}" Listed "SKU-2"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

# added-param: a later stratum's insert joins `added Product` with a relation parameter no predicate joins it to,
# projecting the parameter's columns (QTI-service's inl-single and inl-on): every tuple Product gained, crossed with
# every row the parameter holds. tagAdded's Tagged is keyed by both atoms' columns; noteAdded's Noted by Product's sku
# alone, so two notes for one gained sku are two values of one key, refused 23505.
g="$here/golden/added-param"
for r in $(sed -n 's/^CREATE ROLE "\([^"]*\)".*/\1/p' "$g/shop.ddl.sql"); do
	if [ -n "$(psql -X -q -A -t -d postgres -c "SELECT 1 FROM pg_roles WHERE rolname = '$r'")" ]; then
		echo "pg19-added: the role $r already exists on this cluster; another run holds it" >&2
		exit 1
	fi
	roles+=("$r")
done
d="grizzle_nadded_$$"
psql -X -q -d postgres -c "CREATE DATABASE $d"
run -f "$g/shop.ddl.sql" >/dev/null
writer() { run -c "SELECT format('%I.%I', n.nspname, p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE p.prosrc LIKE '%INSERT INTO \"Shop\".\"$1\"%'"; }
tag=$(writer Tagged)
note=$(writer Noted)
[ -n "$tag" ] && [ -n "$note" ] || { echo "pg19-added: added-param's write functions are missing" >&2; exit 1; }
call() { run -c "BEGIN" -c "SELECT set_config('grizzle_r.claims', '{}', true) IS NOT NULL" -c "SELECT $1 IS NOT NULL" -c "COMMIT" 2>&1 | sed -n 2p; }
run -c "INSERT INTO \"Shop\".\"Product\" VALUES ('Widget', 'SKU-1')"
expect "added-param: tagAdded" "$(call "$tag(ARRAY['Widget', 'Gadget'], ARRAY['SKU-1', 'SKU-2']::\"Shop\".\"Sku\"[], ARRAY['red', 'blue'])")" "t"
expect "added-param: Tagged after it" "$(run -c "SELECT string_agg(sku || ':' || tag, ',' ORDER BY sku, tag) FROM \"Shop\".\"Tagged\"")" "SKU-2:blue,SKU-2:red"
expect "added-param: noteAdded" "$(call "$note(ARRAY['fragile'], ARRAY['Gizmo'], ARRAY['SKU-3']::\"Shop\".\"Sku\"[])")" "t"
expect "added-param: Noted after it" "$(run -c "SELECT string_agg(sku || ':' || note, ',' ORDER BY sku) FROM \"Shop\".\"Noted\"")" "SKU-3:fragile"
refused=$(run -c "BEGIN" -c "SELECT set_config('grizzle_r.claims', '{}', true) IS NOT NULL" -c "SELECT $note(ARRAY['a', 'b'], ARRAY['Doohickey'], ARRAY['SKU-4']::\"Shop\".\"Sku\"[]) IS NOT NULL" 2>&1 | grep -o 'Noted__pkey' | head -1 || true)
expect "added-param: noteAdded of two notes for one gained sku" "$refused" "Noted__pkey"
cleanup
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
