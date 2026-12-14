#!/bin/bash
# Bjorn's rollback case on PostgreSQL 19, on grizzle's printed statements (grizzle-ddl-migrate rollback): QTI
# publishes Item to Analytics' reader, and Analytics v1, still rollback-eligible, imports it.
# - pg_depend holds the dependency of v1's import view on QTI's source view;
# - QTI's retirement (the source view's stored DROP) fails 2BP01 while v1 holds it: the database itself keeps the
#   dependency the plan refuses to drop (Migrate.Live; CoordinatedTest's rollback checks);
# - fencing and draining v1 (its import grant revoked and its import view dropped) releases the dependency: pg_depend
#   holds none and the retirement runs.
# Usage (from compiler/ddl/test, after grizzle-ddl-migrate is built): migrate/rollback.sh, PGHOST/PGPORT naming a
# throwaway PostgreSQL 19 server (the reader role is cluster-wide; the script refuses to run if it exists).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
exe="$here/../build/exec/grizzle-ddl-migrate"
work=$(mktemp -d)
"$exe" rollback > "$work/all.sql"
section() { sed -n "/^-- $1\$/,/^-- /p" "$work/all.sql" | sed '1d;/^-- /d'; }
names=$(section names)
source=$(sed -n 1p <<<"$names"); import=$(sed -n 2p <<<"$names"); role=$(sed -n 3p <<<"$names")
db="gz_rollback_$$"
if [ -n "$(psql -X -Atq -d postgres -c "SELECT 1 FROM pg_roles WHERE rolname = '$role'")" ]; then
	echo "FAILED: role $role already exists on this server"; exit 1
fi
psql -X -q -d postgres -c "CREATE DATABASE $db"
cleanup() {
	psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $db" > /dev/null
	psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$role\"" > /dev/null
	rm -rf "$work"
}
trap cleanup EXIT
sql() { psql -X -q -d "$db" -v ON_ERROR_STOP=1 "$@"; }
fail=0
deps() {
	sql -Atc "SELECT count(*) FROM pg_depend d JOIN pg_rewrite r ON d.classid = 'pg_rewrite'::regclass AND d.objid = r.oid
	          WHERE r.ev_class = to_regclass('$import') AND d.refobjid = to_regclass('$source')"
}
{ section base; section install; } | sql --single-transaction
n=$(deps)
if [ "$n" -gt 0 ]; then echo "ok: pg_depend holds v1's import view on QTI's source view ($n rows)"; else echo "FAILED: no dependency"; fail=1; fi
out=$(section retire | psql -X -q -d "$db" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose 2>&1 || true)
if grep -q 2BP01 <<<"$out"; then echo "ok: QTI's retirement fails 2BP01 while v1 is rollback-eligible"; else echo "FAILED: retirement while v1 holds it: $out"; fail=1; fi
section release | sql --single-transaction
n=$(sql -Atc "SELECT count(*) FROM pg_depend d JOIN pg_rewrite r ON d.classid = 'pg_rewrite'::regclass AND d.objid = r.oid WHERE d.refobjid = to_regclass('$source') AND r.ev_class <> to_regclass('$source')")
if [ "$n" = 0 ]; then echo "ok: once v1 is fenced and drained pg_depend holds no dependency on the source view"; else echo "FAILED: $n dependencies remain"; fail=1; fi
if section retire | sql; then echo "ok: QTI's retirement runs after v1 is released"; else echo "FAILED: retirement after release"; fail=1; fi
exit $fail
