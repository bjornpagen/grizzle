#!/bin/bash
# An update program's let on PostgreSQL 19 (lane N-LET): lets.desc's generated DDL installs whole on a fresh database;
# `stock` writes items and holdings; `release` binds its transition's relation parameter `held` to `heldBy`, a let of
# the program read by both its changes (a release of each held item at its shelf, and a receipt of it). One call reads
# the let's relation `Holding` exactly once (the let's own split read, filling its column's locals), never once per
# change that reads it: within the call's transaction PostgreSQL counts one scan of `Holding`, and of the plans the
# function runs, one reads `Holding` while the receipt's insert reads the let's rows by `unnest`. The rows written are
# each held item's release and receipt, and a holder holding nothing changes nothing. Its read-back `released` reads the
# let's value the call fixed, from the let's own locals. `holdThenReceive`'s let is its
# second stratum's: filled after its first stratum's holdings are written, it reads them. Usage (after grizzle-lower-qti
# built and its goldens hold), with PGHOST/PGPORT naming a PostgreSQL 19 server: `pg19-lets.sh`.
set -euo pipefail
unset PGHOSTADDR PGOPTIONS PGSERVICE PGSERVICEFILE PGSSLMODE PGTARGETSESSIONATTRS PGCLIENTENCODING PGDATESTYLE PGTZ PSQLRC CDPATH
export LC_ALL=C.UTF-8
here=$(cd "$(dirname "$0")" && pwd)
g="$here/golden/lets"
d="grizzle_nlet_$$"
roles=()
cleanup() {
	psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $d"
	for r in "${roles[@]}"; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\""; done
}
trap cleanup EXIT
run() { psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 "$@"; }
for f in "$g/lets.ddl.sql" "$g/lets.statements.sql"; do [ -f "$f" ] || { echo "pg19-lets: $f is missing" >&2; exit 1; }; done
for r in $(sed -n 's/^CREATE ROLE "\([^"]*\)".*/\1/p' "$g/lets.ddl.sql"); do
	if [ -n "$(psql -X -q -A -t -d postgres -c "SELECT 1 FROM pg_roles WHERE rolname = '$r'")" ]; then
		echo "pg19-lets: the role $r already exists on this cluster; another run holds it" >&2
		exit 1
	fi
	roles+=("$r")
done
psql -X -q -d postgres -c "CREATE DATABASE $d"
run -f "$g/lets.ddl.sql" >/dev/null

# The writes' calls, each by its signature (ROW-ABI): release (its holder), stock (holdings and items composite arrays)
# and holdThenReceive (its holder and holdings composite array).
name() { sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$1"; }
releaseCall=$(grep -F '(int8) AS SELECT * FROM "__grizzle__Lets".w__' "$g/lets.statements.sql")
stockCall=$(grep -E 'PREPARE [^(]+\("__grizzle__Lets"\."t__[^"]+"\[\], "__grizzle__Lets"\."t__[^"]+"\[\]\) AS SELECT' "$g/lets.statements.sql")
holdCall=$(grep -E 'PREPARE [^(]+\(int8, "__grizzle__Lets"\."t__[^"]+"\[\]\) AS SELECT' "$g/lets.statements.sql")
rn=$(name "$releaseCall"); sn=$(name "$stockCall"); hn=$(name "$holdCall")
as=(-c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Lets__desk"' -c 'SET ROLE "r__Lets__clerk"' -c "SET grizzle_r.claims = '{}'"
	-c "SET plan_cache_mode = force_generic_plan" -c "$releaseCall" -c "$stockCall" -c "$holdCall")
expect() {
	if [ "$2" != "$3" ]; then printf 'pg19-lets: %s answered:\n%s\nexpected:\n%s\n' "$1" "$2" "$3" >&2; exit 1; fi
	echo "pg19-lets: $1"
}

run "${as[@]}" -c "EXECUTE $sn('{\"(1,10)\",\"(1,11)\",\"(2,10)\"}', '{\"(10,100)\",\"(11,110)\",\"(12,120)\"}')" >/dev/null

# One call, in one transaction: the scans of Holding it made, of its table and its indexes (pg_stat_get_xact_numscans
# counts this transaction's own).
called=$(run "${as[@]}" -c "BEGIN" -c "EXECUTE $rn(1)" -c "RESET ROLE" \
	-c "SELECT sum(pg_stat_get_xact_numscans(c.oid)) FROM pg_class AS c WHERE c.oid = '\"Lets\".\"Holding\"'::regclass OR c.oid IN (SELECT indexrelid FROM pg_index WHERE indrelid = '\"Lets\".\"Holding\"'::regclass)" -c "COMMIT")
scans=$(tail -1 <<<"$called")
released=$(head -1 <<<"$called" | cut -d'|' -f2-)
expect "one call reads the let's relation once, though two changes and a read-back read the let" "$scans" "1"
expect "the read-back reads the let's value the call fixed: each held item released, at its shelf" "$released" "{10,11}|{100,110}"

expect "each held item is released at its shelf" "$(run -c 'SELECT item, shelf, holder FROM "Lets"."Release" ORDER BY item')" \
	"$(printf '10|100|1\n11|110|1')"
expect "each held item is received" "$(run -c 'SELECT holder, item FROM "Lets"."Receipt" ORDER BY item')" "$(printf '1|10\n1|11')"

run "${as[@]}" -c "EXECUTE $rn(3)" >/dev/null
expect "a holder holding nothing changes nothing" "$(run -c 'SELECT count(*) FROM "Lets"."Release"'),$(run -c 'SELECT count(*) FROM "Lets"."Receipt"')" "2,2"

run "${as[@]}" -c "EXECUTE $hn(5, '{\"(5,20)\",\"(5,21)\"}')" >/dev/null
expect "a later stratum's let reads what the strata before it wrote" "$(run -c 'SELECT holder, item FROM "Lets"."Receipt" WHERE holder = 5 ORDER BY item')" \
	"$(printf '5|20\n5|21')"

# The plans the function runs, each statement's, as auto_explain reports them to the client.
plans=$(psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -c "LOAD 'auto_explain'" -c "SET auto_explain.log_min_duration = 0" \
	-c "SET auto_explain.log_nested_statements = on" -c "SET auto_explain.log_level = notice" -c "SET client_min_messages = notice" \
	"${as[@]}" -c "EXECUTE $rn(2)" 2>&1)
holding=$(grep -c 'Scan.* on "Holding"' <<<"$plans" || true)
receipt=$(grep -A6 '^Insert on "Receipt"' <<<"$plans" || true)
if [ "$holding" != "1" ] || ! grep -q 'Function Scan on unnest' <<<"$receipt"; then
	printf 'pg19-lets: the call does not read Holding once, its receipt not from the let'"'"'s rows:\n%s\n' "$plans" >&2; exit 1
fi
echo "pg19-lets: of the call's plans one reads Holding, and the receipt's insert reads the let's rows by unnest:"
grep -B1 -A3 'Holding\|Insert on "Receipt"' <<<"$plans"
