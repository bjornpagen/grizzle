#!/bin/bash
# caller-key on PG19 (app-request): both writers of the Sweep root's request, den's own request program and the app's
# startSweeps, take the key alone (`name`); the row's root is framedSha256(kind 0, name) computed by the database, the
# request is marked pending, admission admits it under that root, and the same key written again is one request.
set -euo pipefail
g=$1; d=den_ck_$$
run() { psql -X -q -A -t -v ON_ERROR_STOP=1 -d "$d" "$@"; }
roles=$(sed -n 's/^CREATE ROLE "\([^"]*\)".*/\1/p' "$g/installation.sql")
for r in $roles; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\"" >/dev/null 2>&1 || true; done
psql -X -q -d postgres -c "CREATE DATABASE $d" >/dev/null
trap 'psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $d" >/dev/null; for r in $roles; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\"" >/dev/null 2>&1 || true; done' EXIT
run -f "$g/installation.sql" >/dev/null
q() { run -c "SET grizzle_r.claims = '{}'" -c "$1"; }
s='"__grizzle__Jobs"'
writers=$(grep 'INSERT INTO "Jobs"."SweepsSweepRequest"' "$g/installation.sql" | sed -n 's/^CREATE FUNCTION "__grizzle__Jobs"\.\(w__[a-z0-9]*\)(.*/\1/p')
writer_ty=$(grep 'INSERT INTO "Jobs"."SweepsSweepRequest"' "$g/installation.sql" | head -1 | sed -n 's/^CREATE FUNCTION "__grizzle__Jobs"\.w__[a-z0-9]*(p__1 \([^,]*\)\[\],.*/\1/p')
admit=""; for f in $(grep -o 'w__[a-z0-9]*(OUT o__0 xid8)' "$g/installation.sql" | cut -d'(' -f1); do l=$(grep -n "CREATE FUNCTION $s.$f" "$g/installation.sql" | cut -d: -f1); sed -n "${l},$((l+15))p" "$g/installation.sql" | grep -q 'AdmissionOutcome' && admit=$f; done
[ "$(wc -w <<<"$writers")" = 2 ] && [ -n "$writer_ty" ] && [ -n "$admit" ] || { echo "callerkey: functions not found"; exit 1; }
framed() { echo "pg_catalog.sha256(pg_catalog.int8send(2::int8) || pg_catalog.int2send(0::int2) || pg_catalog.int8send(octet_length(convert_to('$1','UTF8'))::int8) || convert_to('$1','UTF8'))"; }
# the root's input is derived from the app's Catalog at its key (DerivedHeading): each name catalogued
q "INSERT INTO \"Jobs\".\"Catalog\" VALUES ('sweep-1'), ('sweep-2')"
i=0
for w in $writers; do
	i=$((i + 1)); k="sweep-$i"
	q "SELECT 1 FROM $s.$w(ARRAY[ROW('$k')::$writer_ty])" >/dev/null
	[ "$(q "SELECT count(*) FROM \"Jobs\".\"SweepsSweepRequest\" WHERE name = '$k' AND root = $(framed "$k")")" = 1 ] || { echo "callerkey: $w: the root is not framedSha256(kind, key)"; exit 1; }
	[ "$(q "SELECT count(*) FROM \"Jobs\".\"SweepsUnadmitted\" WHERE root = $(framed "$k")")" = 1 ] || { echo "callerkey: $w: the request is not pending"; exit 1; }
	if q "SELECT 1 FROM $s.$w(ARRAY[ROW('$k')::$writer_ty])" >/dev/null 2>&1; then again=accepted; else again=refused; fi
	[ "$(q "SELECT count(*) FROM \"Jobs\".\"SweepsSweepRequest\" WHERE name = '$k'")" = 1 ] && [ "$(q "SELECT count(*) FROM \"Jobs\".\"SweepsUnadmitted\" WHERE root = $(framed "$k")")" = 1 ] || { echo "callerkey: $w: the same key written twice is not one request"; exit 1; }
	echo "callerkey: $w writes the request by its key alone; the database computes its root; written again ($again) it is one request, pending once"
done
q "SELECT 1 FROM $s.$admit()" >/dev/null
[ "$(q "SELECT count(*) FROM \"Jobs\".\"SweepsRoot\" WHERE root IN ($(framed sweep-1), $(framed sweep-2))")" = 2 ] || { echo "callerkey: admission did not admit both roots"; q "SELECT encode(root,'hex'), outcome FROM \"Jobs\".\"SweepsAdmission\""; q "SELECT count(*) FROM \"Jobs\".\"SweepsRoot\""; q "SELECT encode(root,'hex') FROM \"Jobs\".\"SweepsUnadmitted\""; exit 1; }
[ "$(q 'SELECT count(*) FROM "Jobs"."SweepsUnadmitted"')" = 0 ] || { echo "callerkey: Unadmitted not settled"; exit 1; }
echo "callerkey: admission admits both roots under their computed keys"
