#!/bin/bash
# den's reads on PostgreSQL 19 (lane DEN-LIVE-CLAIMS): for each case directory under $1 holding installation.sql and
# statements.sql (grizzle-den-request reads <fixture> <dir>), a fresh database installs the DDL whole and every
# statement prepares under its plan advice and a generic plan, its EXPLAIN free of a Seq Scan unless the statement is a
# declared whole read (its advice says SEQ_SCAN). One line per case: pass, or the failing step with its SQLSTATE and
# message. Usage, with PGHOST/PGPORT naming a PostgreSQL 19 server: `pg19-den.sh <dir>`.
set -uo pipefail
unset PGHOSTADDR PGOPTIONS PGSERVICE PGSERVICEFILE PGSSLMODE PGTARGETSESSIONATTRS PGCLIENTENCODING PGDATESTYLE PGTZ PSQLRC
export LC_ALL=C.UTF-8
run() { local d=$1; shift; psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose "$@" 2>&1; }
fails=0
for c in "$1"/*/; do
	c=${c%/}; name=$(basename "$c")
	[ -f "$c/installation.sql" ] || continue
	d="den_proof_$$_${name//-/_}"
	roles=$(sed -n 's/^CREATE ROLE "\([^"]*\)".*/\1/p' "$c/installation.sql")
	for r in $roles; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\"" >/dev/null 2>&1; done
	psql -X -q -d postgres -c "CREATE DATABASE $d" >/dev/null
	verdict="pass"
	if ! out=$(run "$d" -f "$c/installation.sql"); then
		verdict="install: $(grep -m1 -E 'ERROR' <<<"$out")"
	else
		n=0
		while IFS= read -r line; do
			[ -n "$line" ] || continue
			n=$((n + 1))
			stmt=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$line")
			if ! out=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$line"); then
				verdict="prepare $stmt: $(grep -m1 -E 'ERROR' <<<"$out")"; break
			fi
			# a generic plan of a statement with no parameters, or of only int8 limits, is explained directly
			types=$(sed -n 's/.*PREPARE [^( ]*(\([^)]*\)).*/\1/p' <<<"$line")
			args=""
			if [ -n "$types" ]; then
				if [ -n "$(tr -d ' ' <<<"$types" | tr ',' '\n' | grep -v '^int8$')" ]; then continue; fi
				args="($(tr -d ' ' <<<"$types" | tr ',' '\n' | sed 's/.*/1/' | paste -sd,))"
			fi
			plan=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$line" -c "EXPLAIN (COSTS OFF) EXECUTE $stmt$args")
			if grep -q "Seq Scan" <<<"$plan" && ! grep -q "SEQ_SCAN" <<<"$line"; then
				verdict="plan $stmt: Seq Scan $(grep -m1 'Seq Scan' <<<"$plan" | sed 's/^ *//')"; break
			fi
		done < "$c/statements.sql"
		[ "$verdict" = pass ] && verdict="pass ($n statements prepared)"
	fi
	echo "$name: $verdict"
	[ "${verdict%% *}" = pass ] || fails=$((fails + 1))
	psql -X -q -d postgres -c "DROP DATABASE $d" >/dev/null
	for r in $roles; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\"" >/dev/null 2>&1; done
done
exit $((fails > 0))
