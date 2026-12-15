#!/bin/bash
# The tuple-constraint slice on PostgreSQL 19: grizzle-ddl-tuple prints metis-tuples.desc's tables (each tuple
# constraint its table's CHECK), they install into a scratch database, and each constraint admits a row its predicate
# holds of and refuses, with 23514 naming that constraint, a row it does not (AxCheckPerRow). The foreign fixture's
# tuple constraint reading the transaction time is refused at its node, and one casting a timestamp to text (a stable
# function) at its predicate (GZ0407).
# Usage (from compiler/test/ddl, after the Idris gate built it): tuple/tuple.sh, with PGHOST/PGPORT naming a PG 19 server.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
exe="$here/../../build/tools/grizzle-ddl-tuple"
db="tuple_$$"
psql -X -q -d postgres -c "CREATE DATABASE $db"
trap 'psql -X -q -d postgres -c "DROP DATABASE $db"' EXIT
fail=0
run() { psql -X -q -d "$db" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -Atc "$1" 2>&1 || true; }
{ echo 'CREATE SCHEMA "Metis";'; "$exe" "$here/metis-tuples.desc"; } | psql -X -q -d "$db" -v ON_ERROR_STOP=1
# admits: <table> <values>; refuses: <table> <values> <constraint>
admits() { out=$(run "INSERT INTO \"Metis\".\"$1\" VALUES $2"); if [ -n "$out" ]; then echo "FAILED: $1 $2 was refused: $out"; fail=1; else echo "ok: $1 admits $2"; fi; }
refuses() { out=$(run "INSERT INTO \"Metis\".\"$1\" VALUES $2"); if [[ "$out" == *"23514"*"\"$3\""* ]]; then echo "ok: $1 refuses $2 by $3"; else echo "FAILED: $1 $2: $out"; fail=1; fi; }
admits Assignment "(1, 'c', 2, 0)"
refuses Assignment "(2, 'c', 2, 1)" Assignment_ExpiresAfterAssigned_check
admits Test "(5, 't', 5)"
refuses Test "(5, 'u', 4)" Test_ChangedAfterMade_check
admits PersonEmail "('Ab.C@X.org', 'ab.c@x.org', 'p')"
refuses PersonEmail "('Ab.C@X.org', 'Ab.c@x.org', 'q')" PersonEmail_PersonEmailFolded_check
# ASCII lowering only: a non-ASCII capital stays as written (lowerAscii, not lower)
admits PersonEmail "('É@x.org', 'É@x.org', 'r')"
refuses PersonEmail "('É@x.org', 'é@x.org', 's')" PersonEmail_PersonEmailFolded_check
admits UserNumber "(2147483646)"
refuses UserNumber "(2147483647)" UserNumber_UserSeriesWithinPlaces_check
admits CopiedSource "('https://x.org/a')"
refuses CopiedSource "('http://x.org/a')" CopiedSource_CopiedOverHttps_check
# an update is checked as an insert is
out=$(run 'UPDATE "Metis"."Test" SET "updatedAt" = 4')
if [[ "$out" == *"23514"*"Test_ChangedAfterMade_check"* ]]; then echo "ok: an update breaking ChangedAfterMade is refused"; else echo "FAILED: update: $out"; fail=1; fi
foreign=$("$exe" "$here/metis-tuples-foreign.desc" || true)
if [[ "$foreign" == "GZ0407 \$.schemas[0].constraints[4].rule.predicate.right "*"Metis.StampedLater"*"transaction time"* ]]; then
	echo "ok: a tuple constraint reading the transaction time is refused at its node"
else echo "FAILED: foreign: $foreign"; fail=1; fi
stable=$("$exe" "$here/metis-tuples-stable.desc" || true)
if [[ "$stable" == "GZ0407 \$.schemas[0].constraints["*"].rule.predicate "*"Metis.StampedAsText"*"stable function"* ]]; then
	echo "ok: a tuple constraint casting a timestamp to text (stable) is refused"
else echo "FAILED: stable: $stable"; fail=1; fi
exit $fail
