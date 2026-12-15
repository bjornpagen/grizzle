#!/bin/bash
# A positioned page on PostgreSQL 19 (QtiLower's owner-positioned goldens, lane R4-POS): the generated DDL installs
# whole on a fresh database; 300,000 of one owner's keys and 100,000 of another's are loaded and the owner's rank index
# filled by the DDL's own fill; then the generated page statement, prepared exactly as the generated module states it,
# run as the login's principal's read role under a generic plan, answers at positions 0, 1,000, 150,000 and 299,990
# the rows OFFSET reads there, and its plan is the rank index's Select as an InitPlan and one seek of LiveOwner's
# (kind, owner, ownerDigest, identifier) index, reading at most the page's rows whatever the position.
# Usage (after grizzle-lower-qti built and its goldens hold), with PGHOST/PGPORT naming a PostgreSQL 19 server.
set -euo pipefail
unset PGHOSTADDR PGOPTIONS PGSERVICE PGSERVICEFILE PGSSLMODE PGTARGETSESSIONATTRS PGCLIENTENCODING PGDATESTYLE PGTZ PSQLRC CDPATH
export LC_ALL=C.UTF-8
here=$(cd "$(dirname "$0")" && pwd)
g="$here/golden/owner-positioned"
ddl="$g/owned.ddl.sql"
[ -f "$ddl" ] || { echo "pg19-positioned: $ddl is missing" >&2; exit 1; }
d="grizzle_positioned_$$"
roles=$(sed -n 's/^CREATE ROLE "\([^"]*\)".*/\1/p' "$ddl")
for r in $roles; do
	if [ -n "$(psql -X -q -A -t -d postgres -c "SELECT 1 FROM pg_roles WHERE rolname = '$r'")" ]; then
		echo "pg19-positioned: the role $r already exists on this cluster; another run holds it" >&2
		exit 1
	fi
done
cleanup() {
	psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $d WITH (FORCE)"
	for r in $roles; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\""; done
}
trap cleanup EXIT
run() { psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 "$@"; }
psql -X -q -d postgres -c "CREATE DATABASE $d"
run -f "$ddl" >/dev/null
nodes=$(sed -n 's/^CREATE TABLE \("__grizzle__Owned"\.rk__[a-z0-9]*\) .*/\1/p' "$ddl")
fill=$(grep "^INSERT INTO $nodes " "$ddl")
[ -n "$nodes" ] && [ -n "$fill" ] || { echo "pg19-positioned: no rank index in $ddl" >&2; exit 1; }
# the owner's keys, then the node table filled as the migration that creates it fills it
run -c "INSERT INTO \"Owned\".\"LiveOwner\" SELECT 'item-' || lpad(j::text, 7, '0'), 1, 'owner-a', sha256('owner-a'::bytea), j FROM generate_series(1, 300000) j" \
	-c "INSERT INTO \"Owned\".\"LiveOwner\" SELECT 'other-' || lpad(j::text, 7, '0'), 1, 'owner-b', sha256('owner-b'::bytea), j FROM generate_series(1, 100000) j" \
	-c "TRUNCATE $nodes" -c "$fill" -c "VACUUM ANALYZE \"Owned\".\"LiveOwner\"" -c "VACUUM ANALYZE $nodes"
text=$(grep -o 'text: "SELECT g__0\.\\"identifier\\"[^"]*\(\\"[^"]*\)*LIMIT \$5::int8"' "$g/owned.schema.g.ts" | head -1 | sed 's/^text: "//; s/"$//; s/\\"/"/g')
[ -n "$text" ] || { echo "pg19-positioned: no positioned statement in $g/owned.schema.g.ts" >&2; exit 1; }
echo "pg19-positioned: $text"
read_role=$(sed -n 's/^CREATE ROLE "\(r__[^"]*\)".*/\1/p' "$ddl" | head -1)
login=$(sed -n 's/^CREATE ROLE "\(l__[^"]*\)".*/\1/p' "$ddl" | head -1)
as=(-c "SET ROLE \"$login\"" -c "SET ROLE \"$read_role\"" -c "SET plan_cache_mode = force_generic_plan" -c "SET grizzle_r.claims = '{}'"
	-c "PREPARE page(int8, text, bytea, int8, int8) AS $text")
args="1, 'owner-a', sha256('owner-a'::bytea)"
for p in 0 1000 150000 299990; do
	got=$(run "${as[@]}" -c "EXECUTE page($args, $p, 51)")
	want=$(run -c "SELECT identifier, \"updatedAt\" FROM \"Owned\".\"LiveOwner\" WHERE kind = 1 AND owner = 'owner-a' ORDER BY identifier OFFSET $p LIMIT 51" | tr '\t' '|')
	if [ "$got" != "$want" ]; then
		printf 'pg19-positioned: the page at %s answered:\n%s\nexpected:\n%s\n' "$p" "$(head -3 <<<"$got")" "$(head -3 <<<"$want")" >&2
		exit 1
	fi
	plan=$(run "${as[@]}" -c "EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF) EXECUTE page($args, $p, 51)")
	if grep -q "Seq Scan\|Sort" <<<"$plan" || ! grep -q "InitPlan" <<<"$plan" || ! grep -q 'Index \(Only \)\{0,1\}Scan using "\{0,1\}LiveOwner__kind__owner__ownerDigest__identifier__idx' <<<"$plan"; then
		printf 'pg19-positioned: the page at %s is not its rank index'"'"'s Select and one seek:\n%s\n' "$p" "$plan" >&2
		exit 1
	fi
	rows=$(sed -n 's/.*Index \(Only \)\{0,1\}Scan.*(actual rows=\([0-9.]*\) .*/\2/p' <<<"$plan" | head -1)
	echo "pg19-positioned: position $p answers OFFSET's 51 rows; LiveOwner rows read: $rows; its plan:"
	echo "$plan"
done
# (a) a position at or past the scope's count: an empty page (the rank index's Select finds no row, so the anchor holds
# for none), never a NULL comparison nor an error
for p in 300000 300001 9000000; do
	got=$(run "${as[@]}" -c "EXECUTE page($args, $p, 51)")
	[ -z "$got" ] || { printf 'pg19-positioned: the page at %s past the end answered:\n%s\n' "$p" "$(head -3 <<<"$got")" >&2; exit 1; }
done
echo "pg19-positioned: (a) a position past the end is an empty page"
# (b) a row before the cursor deleted between two pages: the next page is the rows at its position as the order stands
# when it is read (OFFSET p then), so it starts one row later in the old numbering; nothing is skipped or empty. The
# rank index is kept here as a write keeps it, by its Apply over the removed row.
apply=$(sed -n 's/^CREATE FUNCTION \("__grizzle__Owned"\.rf__[a-z0-9]*\)(p__0 int8\[\], .*/\1/p' "$ddl" | head -1)
[ -n "$apply" ] || { echo "pg19-positioned: no rank Apply in $ddl" >&2; exit 1; }
before=$(run "${as[@]}" -c "EXECUTE page($args, 1000, 51)")
run -c "DELETE FROM \"Owned\".\"LiveOwner\" WHERE kind = 1 AND owner = 'owner-a' AND identifier = 'item-0000500'" \
	-c "SELECT $apply(ARRAY[1]::int8[], ARRAY['owner-a']::text[], ARRAY[sha256('owner-a'::bytea)], ARRAY['item-0000500']::text[], '{}'::int8[], '{}'::text[], '{}'::bytea[], '{}'::text[])" >/dev/null
after=$(run "${as[@]}" -c "EXECUTE page($args, 1000, 51)")
want=$(run -c "SELECT identifier, \"updatedAt\" FROM \"Owned\".\"LiveOwner\" WHERE kind = 1 AND owner = 'owner-a' ORDER BY identifier OFFSET 1000 LIMIT 51" | tr '\t' '|')
[ "$after" = "$want" ] || { printf 'pg19-positioned: after a delete the page at 1000 answered:\n%s\nexpected:\n%s\n' "$(head -3 <<<"$after")" "$(head -3 <<<"$want")" >&2; exit 1; }
[ "$(sed -n 1p <<<"$after")" = "$(sed -n 2p <<<"$before")" ] || { echo "pg19-positioned: after a delete before it the page at 1000 does not start one row later" >&2; exit 1; }
echo "pg19-positioned: (b) a row deleted before the position: the next page is OFFSET's at read time, one row later"
echo "pg19-positioned: ok"
