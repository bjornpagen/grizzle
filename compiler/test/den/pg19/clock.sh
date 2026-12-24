#!/bin/bash
# commit clock on PG19 (commit-clock): Scan commits through recordScan, whose `at` den binds to the database clock; the
# task's commit passes no `at`, and the Scanned row's `at` is the commit transaction's time, as epoch microseconds.
set -euo pipefail
g=$1; d=den_clk_$$
run() { psql -X -q -A -t -v ON_ERROR_STOP=1 -d "$d" "$@"; }
roles=$(sed -n 's/^CREATE ROLE "\([^"]*\)".*/\1/p' "$g/installation.sql")
for r in $roles; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\"" >/dev/null 2>&1 || true; done
psql -X -q -d postgres -c "CREATE DATABASE $d" >/dev/null
trap 'psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $d" >/dev/null; for r in $roles; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\"" >/dev/null 2>&1 || true; done' EXIT
run -f "$g/installation.sql" >/dev/null
s='"__grizzle__Jobs"'
fn() { for f in $(grep -o "CREATE FUNCTION $s.w__[a-z0-9]*" "$g/installation.sql" | sed 's/.*\.//'); do l=$(grep -n "CREATE FUNCTION $s.$f" "$g/installation.sql" | cut -d: -f1); if sed -n "${l}p" "$g/installation.sql" | grep -q "$1" && sed -n "${l}p" "$g/installation.sql" | grep -q "$2"; then echo "$f"; fi; done; }
request=$(fn '(p__1 "__grizzle__Jobs"\.t__' 'SweepsSweepRequest' | head -1)
req_ty=$(grep "CREATE FUNCTION $s.$request(" "$g/installation.sql" | sed -n 's/.*(p__1 \([^,]*\)\[\],.*/\1/p')
admit=$(fn 'AdmissionOutcome' 'SweepsUnadmitted' | head -1)
claim=$(fn 'INSERT INTO "Jobs"."SweepsClaim"' 'p__4 int8' | head -1)
commit=$(fn 'INSERT INTO "Jobs"."Scanned"' 'p__5 "__grizzle__Jobs"\.t__' | head -1)
commit_ty=$(grep "CREATE FUNCTION $s.$commit(" "$g/installation.sql" | sed -n 's/.*p__5 \([^,]*\)\[\],.*/\1/p')
[ -n "$request" ] && [ -n "$req_ty" ] && [ -n "$admit" ] && [ -n "$claim" ] && [ -n "$commit" ] && [ -n "$commit_ty" ] || { echo "clock: functions not found ($request/$req_ty/$admit/$claim/$commit/$commit_ty)"; exit 1; }
q() { run -c "SET grizzle_r.claims = '{}'" -c "$1"; }
q "SELECT 1 FROM $s.$request(ARRAY[ROW('k1','r1')::$req_ty])" >/dev/null
q "SELECT 1 FROM $s.$admit()" >/dev/null
read -r root task < <(q "SELECT encode(root,'hex') || ' ' || encode(task,'hex') FROM \"Jobs\".\"SweepsTask\" t WHERE NOT EXISTS (SELECT 1 FROM \"Jobs\".\"SweepsGroup\" g WHERE g.root = t.root AND g.finish = t.task)")
[ -n "$task" ] || { echo "clock: no Scan task spawned"; exit 1; }
holder="sha256('worker-1')"
q "SELECT 1 FROM $s.$claim(decode('$root','hex'), decode('$task','hex'), $holder, 60000)" >/dev/null
attempt=$(q "SELECT encode(attempt,'hex') FROM \"Jobs\".\"SweepsClaim\" WHERE root = decode('$root','hex') AND task = decode('$task','hex')")
[ -n "$attempt" ] || { echo "clock: the claim took no attempt"; exit 1; }
out=$(run -c "BEGIN" -c "SET LOCAL grizzle_r.claims = '{}'" -c "SELECT 1 FROM $s.$commit(decode('$root','hex'), decode('$task','hex'), decode('$attempt','hex'), $holder, ARRAY[ROW('r1')::$commit_ty])" \
	-c "SELECT (extract(epoch FROM now()) * 1000000)::int8 = (SELECT at FROM \"Jobs\".\"Scanned\" WHERE release = 'r1')" -c "COMMIT")
[ "$(tail -1 <<<"$out")" = t ] || { echo "clock: Scanned.at is not the commit's transaction time: $out"; q 'SELECT * FROM "Jobs"."Scanned"'; exit 1; }
echo "clock: Scan's commit passes no time; Scanned.at is its own transaction's clock in epoch microseconds"
