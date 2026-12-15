#!/bin/bash
# Column grants on PostgreSQL 19, from Migrate.Draft's own folders (grizzle-ddl-acl sql): a reader's SELECT narrowed
# from (id, title) to (id) keeps id, and widened back gains title, each case one transaction rolled back.
# Usage (from compiler/test/ddl, after grizzle-ddl-acl is built): acl/pg19.sh, PGHOST/PGPORT naming a PG 19 server.
# It creates its own scratch database and drops it on exit.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
db="gz_acl_$$"
psql -X -q -d postgres -c "CREATE DATABASE $db"
trap 'psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $db" > /dev/null' EXIT
out=$("$here/../../build/tools/grizzle-ddl-acl" sql | psql -X -q -At -d "$db" -v ON_ERROR_STOP=1)
want=$(printf '%s\n' 't|t' 't|f' 't|f' 't|t')
if [ "$out" = "$want" ]; then echo "ok: narrow keeps id (t|t then t|f); widen gains title (t|f then t|t)"; else echo "FAILED: got [$out] want [$want]"; exit 1; fi
