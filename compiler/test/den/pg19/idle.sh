#!/bin/bash
# idle precondition on PG19 (admit-idle: Sweeps' root idle on Others). Sequential: while an Others root is live (its
# OthersOpen row) Sweeps admits nothing; once it ends, Sweeps admits. Race: an Others admission holding its transaction
# open makes a concurrent Sweeps admission wait on OthersOpenLock, and once it commits the Sweeps admission sees the live
# root and admits nothing: the two never both pass. Bound: the idle test over 100k live roots is one seek of
# OthersOpen__pkey (Index Only Scan, Index Searches: 1, Heap Fetches: 0 once its pages are all-visible; under write load
# its heap fetches are bounded by the pages not yet all-visible).
set -euo pipefail
g=$1; d=den_idle_$$
run() { psql -X -q -A -t -v ON_ERROR_STOP=1 -d "$d" "$@"; }
roles=$(sed -n 's/^CREATE ROLE "\([^"]*\)".*/\1/p' "$g/installation.sql")
for r in $roles; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\"" >/dev/null 2>&1 || true; done
psql -X -q -d postgres -c "CREATE DATABASE $d" >/dev/null
trap 'psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $d WITH (FORCE)" >/dev/null; for r in $roles; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\"" >/dev/null 2>&1 || true; done' EXIT
run -f "$g/installation.sql" >/dev/null
s='"__grizzle__Jobs"'
fn() { for f in $(grep -o "CREATE FUNCTION $s.w__[a-z0-9]*" "$g/installation.sql" | sed 's/.*\.//'); do line=$(grep "CREATE FUNCTION $s.$f" "$g/installation.sql"); ok=1; for p in "$@"; do grep -q -- "$p" <<<"$line" || ok=0; done; [ $ok = 1 ] && echo "$f"; done; true; }
oreq=$(fn 'p__1 "__grizzle__Jobs"\.t__' 'INSERT INTO "Jobs"."OthersOtherRequest"' | sed -n 1p)
oreq_ty=$(grep "CREATE FUNCTION $s.$oreq(" "$g/installation.sql" | sed -n 's/.*(p__1 \([^,]*\)\[\],.*/\1/p')
sreq=$(fn 'p__1 "__grizzle__Jobs"\.t__' 'INSERT INTO "Jobs"."SweepsSweepRequest"' | sed -n 1p)
sreq_ty=$(grep "CREATE FUNCTION $s.$sreq(" "$g/installation.sql" | sed -n 's/.*(p__1 \([^,]*\)\[\],.*/\1/p')
oadmit=$(fn '(OUT o__0 xid8)' 'INSERT INTO "Jobs"."OthersOpen"' | sed -n 1p)
sadmit=$(fn '(OUT o__0 xid8)' 'INSERT INTO "Jobs"."SweepsAdmission"' | sed -n 1p)
ofinish=$(fn '(OUT o__0 xid8)' 'INSERT INTO "Jobs"."OthersTask"' | grep -v "$oadmit" | sed -n 1p)
oclaim=$(fn 'INSERT INTO "Jobs"."OthersClaim"' 'p__4 int8' | sed -n 1p)
oend=$(fn 'DELETE FROM "Jobs"."OthersOpen"' | sed -n 1p)
for v in oreq oreq_ty sreq sreq_ty oadmit sadmit ofinish oclaim oend; do [ -n "${!v}" ] || { echo "idle: $v not found"; exit 1; }; done
q() { run -c "SET grizzle_r.claims = '{}'" -c "$1"; }
open() { q 'SELECT count(*) FROM "Jobs"."OthersOpen"'; }
admitted() { q 'SELECT count(*) FROM "Jobs"."SweepsAdmission"'; }
q "SELECT 1 FROM $s.$oreq(ARRAY[ROW('o1')::$oreq_ty])" >/dev/null
q "SELECT 1 FROM $s.$sreq(ARRAY[ROW('s1')::$sreq_ty])" >/dev/null
q "SELECT 1 FROM $s.$oadmit()" >/dev/null
[ "$(open)" = 1 ] || { echo "idle: Others' admission wrote no Open row"; exit 1; }
q "SELECT 1 FROM $s.$sadmit()" >/dev/null
[ "$(admitted)" = 0 ] || { echo "idle: RED: Sweeps admitted while Others has a live root"; exit 1; }
echo "idle: while Others has a live root (OthersOpen 1), Sweeps' admission admits nothing"
q "SELECT 1 FROM $s.$ofinish()" >/dev/null
read -r root task < <(q "SELECT encode(root,'hex') || ' ' || encode(task,'hex') FROM \"Jobs\".\"OthersTask\"")
q "SELECT 1 FROM $s.$oclaim(decode('$root','hex'), decode('$task','hex'), sha256('w'), 60000)" >/dev/null
attempt=$(q "SELECT encode(attempt,'hex') FROM \"Jobs\".\"OthersClaim\" WHERE root = decode('$root','hex')")
q "SELECT 1 FROM $s.$oend(decode('$root','hex'), decode('$task','hex'), decode('$attempt','hex'), sha256('w'))" >/dev/null
[ "$(open)" = 0 ] || { echo "idle: the root's finish did not delete its Open row"; exit 1; }
q "SELECT 1 FROM $s.$sadmit()" >/dev/null
[ "$(admitted)" = 1 ] || { echo "idle: Sweeps did not admit once Others was idle"; exit 1; }
echo "idle: Others' root finish deletes its Open row (OthersOpen 0); Sweeps' admission then admits"
# race
q "SELECT 1 FROM $s.$oreq(ARRAY[ROW('o2')::$oreq_ty])" >/dev/null
q "SELECT 1 FROM $s.$sreq(ARRAY[ROW('s2')::$sreq_ty])" >/dev/null
run -c "SET application_name = 'idle_a'" -c "BEGIN" -c "SET LOCAL grizzle_r.claims = '{}'" -c "SELECT 1 FROM $s.$oadmit()" -c "SELECT pg_sleep(3)" -c "COMMIT" >/dev/null &
a=$!
run -c "DO \$\$ BEGIN FOR i IN 1..200 LOOP PERFORM pg_stat_clear_snapshot(); EXIT WHEN EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name = 'idle_a' AND query LIKE '%pg_sleep(3)%'); PERFORM pg_sleep(0.02); END LOOP; END \$\$" >/dev/null
run -c "SET application_name = 'idle_b'" -c "SET grizzle_r.claims = '{}'" -c "SELECT 1 FROM $s.$sadmit()" >/dev/null &
b=$!
waited=$(run -c "CREATE TEMP TABLE w(n int)" -c "DO \$\$ DECLARE n int := 0; BEGIN FOR i IN 1..100 LOOP PERFORM pg_stat_clear_snapshot(); IF EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name = 'idle_b' AND wait_event_type = 'Lock' AND wait_event = 'advisory') THEN n := n + 1; END IF; PERFORM pg_sleep(0.02); END LOOP; INSERT INTO w VALUES (n); END \$\$" -c "SELECT n FROM w")
wait $a; wait $b
[ "$waited" -gt 0 ] || { echo "idle: the Sweeps admission did not wait on Others' lock (waited=$waited, open $(open), admitted $(admitted))"; exit 1; }
[ "$(open)" = 1 ] && [ "$(admitted)" = 1 ] || { echo "idle: RED: race: Others open $(open), Sweeps admitted $(admitted)"; exit 1; }
echo "idle: race: a Sweeps admission concurrent with an open Others admission waits on its lock ($waited polls), then admits nothing: never both"
# bound
q "INSERT INTO \"Jobs\".\"OthersOpen\" SELECT sha256(int8send(i)), 0 FROM generate_series(1, 100000) i" >/dev/null
run -c "VACUUM (INDEX_CLEANUP ON, FREEZE, ANALYZE) \"Jobs\".\"OthersOpen\"" >/dev/null
# the Sweeps admission's idle-gated statement (and optional advice), read from its function's body as plain SQL to EXPLAIN
{ read -r adv; read -r stmt; } < <(perl -ne '
	next unless index($_, "CREATE FUNCTION \"__grizzle__Jobs\".'"$sadmit"'") == 0;
	my ($body) = /AS E\x27(.*)\x27;$/; $body =~ s/\x27\x27/\x27/g; $body =~ s/\\n/\n/g; $body =~ s/\\t/\t/g;
	if ($body =~ /SET LOCAL pg_plan_advice\.advice = E\x27([^\x27]*OthersOpen__pkey[^\x27]*)\x27;\n\s*(SELECT .*?);\n/s) {
		my ($a, $s) = ($1, $2); $s =~ s/INTO p__\d+(?:, p__\d+)* FROM/FROM/; print "$a\n$s\n";
	} elsif ($body =~ /(SELECT [^\n]*?"Jobs"\."OthersOpen"[^\n]*?);\n/s) {
		my $s = $1; $s =~ s/INTO p__\d+(?:, p__\d+)* FROM/FROM/; print "\n$s\n";
	}' "$g/installation.sql")
if [ -n "$adv" ]; then
	plan=$(run -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "SET pg_plan_advice.advice = '$adv'" -c "EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF) $stmt")
else
	plan=$(run -c "SET plan_cache_mode = force_generic_plan" -c "SET enable_seqscan = off" -c "EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF) $stmt")
fi
probe=$(grep -A4 'Index Only Scan using "OthersOpen__pkey"' <<<"$plan" || true)
grep -q 'Index Searches: 1' <<<"$probe" && grep -q 'Heap Fetches: 0' <<<"$probe" || { printf 'idle: the idle test is not one index-only seek reading no heap:\n%s\n' "$plan"; exit 1; }
echo "idle: over 100001 live Others roots, vacuumed, the Sweeps admission's own statement under its advice tests idleness by one index-only seek of OthersOpen__pkey, no heap page read:"
grep -B1 -A4 'OthersOpen__pkey' <<<"$plan" | sed 's/^/  /'
