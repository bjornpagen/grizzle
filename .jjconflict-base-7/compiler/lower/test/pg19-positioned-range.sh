#!/bin/bash
# A positioned page within a range of its order on PostgreSQL 19 (QtiLower's owner-positioned-range goldens, lane
# R4-POS): ascending from `from` on (golden/owner-positioned-range) and descending below `before`
# (golden/owner-positioned-range-desc). Each generated DDL installs on a fresh database, 300,000 of one owner's keys are
# loaded and the rank index filled by its own fill; then the generated statement, as the read role under a generic
# plan, answers at each position the rows OFFSET reads within the range there, past the range's end nothing, and its
# plan is the rank index's Count and Select as one InitPlan and one seek, at most the page's rows, never a sort.
# Usage (after grizzle-lower-qti built and its goldens hold), with PGHOST/PGPORT naming a PostgreSQL 19 server.
set -euo pipefail
unset PGHOSTADDR PGOPTIONS PGSERVICE PGSERVICEFILE PGSSLMODE PGTARGETSESSIONATTRS PGCLIENTENCODING PGDATESTYLE PGTZ PSQLRC CDPATH
export LC_ALL=C.UTF-8
here=$(cd "$(dirname "$0")" && pwd)
d="" roles=""
cleanup() {
	[ -z "$d" ] || psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $d WITH (FORCE)"
	for r in $roles; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\""; done
	d="" roles=""
}
trap cleanup EXIT
run() { psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 "$@"; }
# check <case> <range condition over identifier, $B the bound> <order> <bound> <positions…>
check() {
	local name=$1 g="$here/golden/$1" cond=$2 ord=$3 bound=$4 ddl nodes fill text advice read_role login p got want plan as
	shift 4
	ddl="$g/owned.ddl.sql"
	[ -f "$ddl" ] || { echo "pg19-positioned-range: $ddl is missing" >&2; exit 1; }
	roles=$(sed -n 's/^CREATE ROLE "\([^"]*\)".*/\1/p' "$ddl")
	d="grizzle_positioned_range_$$"
	psql -X -q -d postgres -c "CREATE DATABASE $d"
	run -f "$ddl" >/dev/null
	nodes=$(sed -n 's/^CREATE TABLE \("__grizzle__Owned"\.rk__[a-z0-9]*\) .*/\1/p' "$ddl")
	fill=$(grep "^INSERT INTO $nodes " "$ddl")
	run -c "INSERT INTO \"Owned\".\"LiveOwner\" SELECT 'item-' || lpad(j::text, 7, '0'), 1, 'owner-a', sha256('owner-a'::bytea), j FROM generate_series(1, 300000) j" \
		-c "TRUNCATE $nodes" -c "$fill" -c "VACUUM ANALYZE \"Owned\".\"LiveOwner\"" -c "VACUUM ANALYZE $nodes"
	text=$(grep -o 'text: "SELECT g__0\.\\"identifier\\"[^"]*\(\\"[^"]*\)*LIMIT \$6::int8"' "$g/owned.schema.g.ts" | head -1 | sed 's/^text: "//; s/"$//; s/\\"/"/g')
	[ -n "$text" ] || { echo "pg19-positioned-range: no positioned statement in $g" >&2; exit 1; }
	# the statement's advice as the generated module states it, which the runtime sets before it prepares the statement
	advice=$(grep -o 'LIMIT \$6::int8", advice: "[^"]*\(\\"[^"]*\)*"' "$g/owned.schema.g.ts" | head -1 | sed 's/^.*advice: "//; s/"$//; s/\\"/"/g')
	read_role=$(sed -n 's/^CREATE ROLE "\(r__[^"]*\)".*/\1/p' "$ddl" | head -1)
	login=$(sed -n 's/^CREATE ROLE "\(l__[^"]*\)".*/\1/p' "$ddl" | head -1)
	for p in "$@"; do
		got=$(run -c "LOAD 'pg_plan_advice'" -c "SET pg_plan_advice.advice = '$advice'" -c "SET ROLE \"$login\"" -c "SET ROLE \"$read_role\"" -c "SET plan_cache_mode = force_generic_plan" -c "SET grizzle_r.claims = '{}'" \
			-c "PREPARE page(text, int8, text, bytea, int8, int8) AS $text" -c "EXECUTE page('$bound', 1, 'owner-a', sha256('owner-a'::bytea), $p, 51)")
		want=$(run -c "SELECT identifier, \"updatedAt\" FROM \"Owned\".\"LiveOwner\" WHERE kind = 1 AND owner = 'owner-a' AND $(sed "s/\$B/'$bound'/" <<<"$cond") ORDER BY identifier $ord OFFSET $p LIMIT 51" | tr '\t' '|')
		[ "$got" = "$want" ] || { printf 'pg19-positioned-range: %s at %s answered:\n%s\nexpected:\n%s\n' "$name" "$p" "$(head -3 <<<"$got")" "$(head -3 <<<"$want")" >&2; exit 1; }
		plan=$(run -c "LOAD 'pg_plan_advice'" -c "SET pg_plan_advice.advice = '$advice'" -c "SET ROLE \"$login\"" -c "SET ROLE \"$read_role\"" -c "SET plan_cache_mode = force_generic_plan" -c "SET grizzle_r.claims = '{}'" \
			-c "PREPARE page(text, int8, text, bytea, int8, int8) AS $text" -c "EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF) EXECUTE page('$bound', 1, 'owner-a', sha256('owner-a'::bytea), $p, 51)")
		if grep -q "Seq Scan\|Sort" <<<"$plan" || ! grep -q "InitPlan" <<<"$plan" || ! grep -q 'LiveOwner__kind__owner__ownerDigest__identifier__idx' <<<"$plan"; then
			printf 'pg19-positioned-range: %s at %s is not one Select and one seek:\n%s\n' "$name" "$p" "$plan" >&2; exit 1
		fi
		echo "pg19-positioned-range: $name at $p answers OFFSET's rows within its range ($(sed -n 's/.*Buffers: shared hit=\([0-9]*\).*/\1/p' <<<"$plan" | head -1) buffers)"
	done
	budget "$name" "$ddl" "$nodes" "$text" "$advice" "$read_role" "$login" "$bound" "$@"
	cleanup
}
# The budget, derived and never a literal: LiveOwner's rank entry from its declared widths (KeySize's sizing: an 8-byte
# index tuple header; kind int8 8 at worst padding 7; owner text of 256 bytes, 260 with its header, padding 3;
# ownerDigest sha256 36, padding 3; identifier text 260, padding 3; the node key's level int2 2, padding 1; the whole
# MAXALIGNed), its entries a page (8,152 bytes past a B-tree page's header and special space, each with its 4-byte line
# pointer): leaf and fan. Its depth: the fill's levels over n rows, a leaf group of leaf/2 and a node group of fan/2 (at
# least 2). A page's index tuples: its Count and its Select each read at most (fan + 1) nodes a level plus two lookups,
# and at most leaf + 1 entries of the table's index, and the page its k + 1 rows. A fan or depth past these fails here.
maxalign() { echo $(( ($1 + 7) / 8 * 8 )); }
budget() {
	local name=$1 ddl=$2 nodes=$3 text=$4 advice=$5 read_role=$6 login=$7 bound=$8 n=300000 k=51 base node leaf fan levels lg ng m depth p before after rank_t base_t rank_bound base_bound
	shift 8
	base=$(maxalign $((8 + 8 + 7 + 260 + 3 + 36 + 3 + 260 + 3)))
	node=$(maxalign $((8 + 8 + 7 + 260 + 3 + 36 + 3 + 2 + 1 + 260 + 3)))
	leaf=$((8152 / (base + 4))); fan=$((8152 / (node + 4)))
	grep -q "x__2 <= $leaf;" "$ddl" || { echo "pg19-positioned-range: $name's rank index does not split its leaves past $leaf rows" >&2; exit 1; }
	grep -q "x__2 <= $fan;" "$ddl" || { echo "pg19-positioned-range: $name's rank index does not split its nodes past $fan children" >&2; exit 1; }
	lg=$((leaf / 2)); [ "$lg" -ge 2 ] || lg=2
	ng=$((fan / 2)); [ "$ng" -ge 2 ] || ng=2
	depth=1; m=$(( (n + lg - 1) / lg ))
	while [ "$m" -gt "$fan" ]; do m=$(( (m + ng - 1) / ng )); depth=$((depth + 1)); done
	levels=$(run -c "SELECT max(__level) + 1 FROM $nodes")
	[ "$levels" -le "$depth" ] || { echo "pg19-positioned-range: $name's rank index is $levels levels deep, past $depth (leaf $leaf, fan $fan, $n rows)" >&2; exit 1; }
	rank_bound=$((2 * (depth * (fan + 1) + 2)))
	base_bound=$((2 * (leaf + 1) + k + 1))
	tuples() { run -c "SELECT pg_stat_force_next_flush()" >/dev/null; run -c "SELECT coalesce(sum(idx_tup_read) FILTER (WHERE schemaname = '__grizzle__Owned'), 0) || ' ' || coalesce(sum(idx_tup_read) FILTER (WHERE schemaname = 'Owned'), 0) FROM pg_stat_user_indexes"; }
	for p in "$@"; do
		before=$(tuples)
		run -c "LOAD 'pg_plan_advice'" -c "SET pg_plan_advice.advice = '$advice'" -c "SET ROLE \"$login\"" -c "SET ROLE \"$read_role\"" -c "SET plan_cache_mode = force_generic_plan" -c "SET grizzle_r.claims = '{}'" \
			-c "PREPARE page(text, int8, text, bytea, int8, int8) AS $text" -c "EXECUTE page('$bound', 1, 'owner-a', sha256('owner-a'::bytea), $p, $k)" >/dev/null
		after=$(tuples)
		rank_t=$(( ${after% *} - ${before% *} )); base_t=$(( ${after#* } - ${before#* } ))
		[ "$rank_t" -le "$rank_bound" ] && [ "$base_t" -le "$base_bound" ] \
			|| { echo "pg19-positioned-range: $name at $p read $rank_t rank and $base_t table index tuples, past $rank_bound and $base_bound" >&2; exit 1; }
		echo "pg19-positioned-range: $name at $p read $rank_t rank index tuples (bound $rank_bound: $levels of $depth levels, fan $fan) and $base_t table index tuples (bound $base_bound: leaf $leaf, k $k)"
	done
}
check owner-positioned-range "identifier >= \$B" "" "item-0100000" 0 1000 150000 199990 200001
check owner-positioned-range-desc "identifier < \$B" "DESC" "item-0200000" 0 1000 150000 199990 200001
echo "pg19-positioned-range: ok"
