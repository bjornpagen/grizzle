#!/bin/bash
# withPending on PG19: drain requests Release for each ready release (stratum 1, reading Ready) and clears Ready
# (stratum 2); the marker must still name the request (it reads the insert's let, not Ready again), a replay marks
# nothing new, admission admits the root and settles its Unadmitted row, and a replay after admission marks nothing.
set -euo pipefail
g=$1; d=den_wp_$$
run() { psql -X -q -A -t -v ON_ERROR_STOP=1 -d "$d" "$@"; }
roles=$(sed -n 's/^CREATE ROLE "\([^"]*\)".*/\1/p' "$g/installation.sql")
for r in $roles; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\"" >/dev/null 2>&1 || true; done
psql -X -q -d postgres -c "CREATE DATABASE $d" >/dev/null
trap 'psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $d" >/dev/null; for r in $roles; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\"" >/dev/null 2>&1 || true; done' EXIT
run -f "$g/installation.sql" >/dev/null
drain_line=$(grep 'INSERT INTO "Standards"."LoadStandardsReleaseRequest"' "$g/installation.sql" | grep 'DELETE FROM "Standards"."Ready"' | head -1)
drain=$(sed -n 's/^CREATE FUNCTION "__grizzle__Standards"\.\(w__[a-z0-9]*\)(.*/\1/p' <<<"$drain_line")
drain_ty=$(sed -n 's/^CREATE FUNCTION "__grizzle__Standards"\.w__[a-z0-9]*(p__1 \([^,]*\)\[\],.*/\1/p' <<<"$drain_line")
admit=$(grep -o 'w__[a-z0-9]*(OUT o__0 xid8)' "$g/installation.sql" | cut -d'(' -f1)
admitfn=""; for f in $admit; do l=$(grep -n "CREATE FUNCTION \"__grizzle__Standards\".$f" "$g/installation.sql" | cut -d: -f1); sed -n "${l},$((l+15))p" "$g/installation.sql" | grep -q 'AdmissionOutcome' && admitfn=$f; done
[ -n "$drain" ] && [ -n "$drain_ty" ] && [ -n "$admitfn" ] || { echo "withpending: functions not found ($drain / $drain_ty / $admitfn)"; exit 1; }
q() { run -c "SET grizzle_r.claims = '{}'" -c "$1"; }
s='"__grizzle__Standards"'
q "INSERT INTO \"Standards\".\"Ready\" VALUES ('r1'), ('r2')"
q "SELECT 1 FROM $s.$drain(ARRAY[ROW('r1')::$drain_ty])" >/dev/null
[ "$(q 'SELECT count(*) FROM "Standards"."Ready"')" = 1 ] || { echo "withpending: Ready not cleared"; exit 1; }
[ "$(q 'SELECT count(*) FROM "Standards"."LoadStandardsReleaseRequest"')" = 1 ] || { echo "withpending: request not written"; exit 1; }
u=$(q 'SELECT count(*) FROM "Standards"."LoadStandardsUnadmitted" u JOIN "Standards"."LoadStandardsReleaseRequest" r USING (root)')
[ "$u" = 1 ] || { echo "withpending: RED: the request stands unmarked after its source was cleared (Unadmitted $u)"; exit 1; }
echo "withpending: insert from ready, then clear ready in a later stratum: the request is still pending (Unadmitted 1)"
if out=$(q "SELECT 1 FROM $s.$drain(ARRAY[ROW('r1')::$drain_ty])" 2>&1); then echo "withpending: a replay of a release no longer ready was accepted"; exit 1; fi
grep -q 'Ready__pkey' <<<"$out" || { echo "withpending: replay refused otherwise: $out"; exit 1; }
[ "$(q 'SELECT count(*) FROM "Standards"."LoadStandardsUnadmitted"')" = 1 ] && [ "$(q 'SELECT count(*) FROM "Standards"."LoadStandardsReleaseRequest"')" = 1 ] || { echo "withpending: the refused replay changed state"; exit 1; }
echo "withpending: a replay of the same call is refused whole (Ready__pkey: the release is no longer ready), the request still pending once"
q "SELECT 1 FROM $s.$admitfn()" >/dev/null
[ "$(q "SELECT count(*) FROM \"Standards\".\"LoadStandardsAdmission\" a JOIN \"Standards\".\"LoadStandardsReleaseRequest\" r USING (root) WHERE a.outcome = 0")" = 1 ] || { echo "withpending: not admitted"; q 'SELECT * FROM "Standards"."LoadStandardsAdmission"'; exit 1; }
[ "$(q 'SELECT count(*) FROM "Standards"."LoadStandardsUnadmitted"')" = 0 ] || { echo "withpending: Unadmitted not settled"; exit 1; }
echo "withpending: admission wakes it: admitted, its Unadmitted row settled"
q "INSERT INTO \"Standards\".\"Ready\" VALUES ('r1')"
q "SELECT 1 FROM $s.$drain(ARRAY[ROW('r1')::$drain_ty])" >/dev/null || true
[ "$(q 'SELECT count(*) FROM "Standards"."LoadStandardsUnadmitted"')" = 0 ] || { echo "withpending: a replay after admission marked an admitted root"; exit 1; }
echo "withpending: a replay after admission marks no admitted root"
