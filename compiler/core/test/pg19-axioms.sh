#!/bin/bash
# Runs every PostgreSQL 19.0 assumption whose test is a result probe (PgAxiom.axiomTest ResultProbe, AxLeakproofCatalog
# among them: every comparison the scalar registry marks leakproof, read from pg_proc) on a stock PostgreSQL 19.0, each
# on a fresh database: its setup, then its statement in the same session, whose first line must be the expected text. Fails naming the
# first axiom that does not hold. Limit, error and two-session probes are not run here; the count of each is printed.
# Usage (after the Idris gate built grizzle-core-axioms), with PGHOST/PGPORT naming a PostgreSQL 19 server whose roles
# this run may create (a cluster of its own: ~/.local/libexec/metis-box/pg-held <name> -- compiler/core/test/pg19-axioms.sh).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
json=$("$here/build/exec/grizzle-core-axioms")
version=$(psql -X -At -d postgres -c "SHOW server_version_num")
[ "${version:0:2}" = 19 ] || { echo "pg19-axioms: the server is $version, not PostgreSQL 19" >&2; exit 1; }
ran=0
while IFS= read -r axiom; do
	index=$(jq -r '.index' <<<"$axiom")
	db="gz_axiom_${index}_$$"
	psql -X -q -d postgres -c "CREATE DATABASE $db"
	trap 'psql -X -q -d postgres -c "DROP DATABASE IF EXISTS '"$db"'"' EXIT
	# One session: the setup's statements (their output discarded), then the probe, whose first line is its value.
	args=(-c '\o /dev/null')
	while IFS= read -r statement; do
		args+=(-c "$statement")
	done < <(jq -r '.probe.setup[]' <<<"$axiom")
	args+=(-c '\o' -c "$(jq -r '.probe.sql' <<<"$axiom")")
	expected=$(jq -r '.probe.expected' <<<"$axiom")
	got=$(psql -X -q -At -d "$db" -v ON_ERROR_STOP=1 "${args[@]}" | head -n 1)
	psql -X -q -d postgres -c "DROP DATABASE $db"
	trap - EXIT
	if [ "$got" != "$expected" ]; then
		echo "pg19-axioms: axiom $index ($(jq -r '.citation' <<<"$axiom")) does not hold: expected $expected, got $got" >&2
		exit 1
	fi
	ran=$((ran + 1))
done < <(jq -c '.[] | select(.probe.kind == "result")' <<<"$json")
echo "pg19-axioms: $ran result probes hold; every assumption by its probe's kind: $(jq -r '[.[] | .probe.kind] | group_by(.) | map("\(.[0]) \(length)") | join(", ")' <<<"$json")"
