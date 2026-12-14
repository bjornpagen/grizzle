#!/bin/bash
# den's flow requests on PostgreSQL 19 (DenRequest's goldens, lane N-KEYS): for each case whose goldens exist, the
# generated DDL installs whole on a fresh database and its write runs as the login's principal, exactly as the generated
# module prepares it. Usage, with PGHOST naming a PostgreSQL 19 server: `pg19-den.sh`.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
dbs=(); roles=()
cleanup() {
	for d in "${dbs[@]}"; do psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $d"; done
	for r in "${roles[@]}"; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\""; done
}
trap cleanup EXIT
run() { local d=$1; shift; psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 "$@"; }
install() {
	local r
	d="grizzle_nkeys_den_$1_$$"
	for r in $(sed -n 's/^CREATE ROLE "\([^"]*\)".*/\1/p' "$2"); do roles+=("$r"); done
	psql -X -q -d postgres -c "CREATE DATABASE $d"
	dbs+=("$d")
	run "$d" -f "$2" >/dev/null
}
hex() { printf '\\x'; printf "$1%.0s" $(seq 64); }

# The probe: the app's own write inserts roots of the flow Sweeps; an identical replay adds nothing; another row under a
# stored root is refused whole by SweepsRoot__pkey, its key in DETAIL.
g="$here/golden/probe"
if [ -f "$g/jobs.ddl.sql" ]; then
	install probe "$g/jobs.ddl.sql"
	w=$(sed -n 1p "$g/jobs.statements.sql"); wn=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$w")
	as=(-v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Jobs__worker"' -c 'SET ROLE "r__Jobs__app"' -c "SET grizzle_r.claims = '{}'" -c "$w")
	call() { psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 "${as[@]}" -c "EXECUTE $wn($1)" 2>&1; }
	rows() { run "$d" -c "SELECT encode(root, 'hex') || '|' || kind || '|' || key FROM \"Jobs\".\"SweepsRoot\" ORDER BY 1"; }
	a=$(hex a); b=$(hex b)
	call "ARRAY['2026-12-14 00:00:00+00'::timestamptz, '2026-12-14 00:01:00+00'], ARRAY['k1','k2'], ARRAY[0,0]::\"Jobs\".\"SweepsRootKind\"[], ARRAY['$a'::bytea, '$b'::bytea]" >/dev/null
	first=$(rows)
	[ "$(wc -l <<<"$first")" = 2 ] || { printf 'pg19-den: the first request wrote:\n%s\n' "$first" >&2; exit 1; }
	call "ARRAY['2026-12-14 00:00:00+00'::timestamptz], ARRAY['k1'], ARRAY[0]::\"Jobs\".\"SweepsRootKind\"[], ARRAY['$a'::bytea]" >/dev/null
	[ "$(rows)" = "$first" ] || { echo "pg19-den: the identical replay changed the roots" >&2; exit 1; }
	echo "pg19-den: probe: two roots requested, the identical replay adds nothing"
	out=$(call "ARRAY['2026-12-14 00:00:00+00'::timestamptz], ARRAY['other'], ARRAY[0]::\"Jobs\".\"SweepsRootKind\"[], ARRAY['$a'::bytea]" || true)
	if ! grep -q "ERROR:  23505:" <<<"$out" || ! grep -q 'CONSTRAINT NAME:  SweepsRoot__pkey$' <<<"$out"; then
		printf 'pg19-den: another row under a stored root was not refused by SweepsRoot__pkey:\n%s\n' "$out" >&2; exit 1
	fi
	[ "$(rows)" = "$first" ] || { echo "pg19-den: the refused request left rows behind" >&2; exit 1; }
	echo "pg19-den: probe: another row under a stored root is refused whole by SweepsRoot__pkey"
	grep -o 'INDEX_SCAN(g__1 [^)]*)' "$g/jobs.ddl.sql" | sed 's/^/pg19-den: probe: the replay probe advises /'
fi
