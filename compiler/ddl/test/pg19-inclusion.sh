#!/bin/bash
# metis's inclusion onto a non-key target on PostgreSQL 19 (InclusionTest). The keyed case's install applies whole and
# its foreign key holds (a child of no parent is refused, 23503). The native key the non-key inclusion would be is
# refused (42830), which is why Ddl.Objects builds no object for that inclusion (its writes probe it at commit).
# Usage (after the Idris gate built grizzle-ddl-test), with PGHOST/PGPORT naming a PostgreSQL 19 server.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
exe="$here/build/exec/grizzle-ddl-test"
"$exe"
sql=$("$exe" sql)
install=$(sed '/^-- refused$/,$d' <<<"$sql")
refused=$(sed '1,/^-- refused$/d' <<<"$sql")
db="gz_inclusion_$$"
psql -X -q -d postgres -c "CREATE DATABASE $db"
trap 'psql -X -q -d postgres -c "DROP DATABASE $db"' EXIT
apply() { sed 's/$/;/' | psql -X -q -d "$db" -v ON_ERROR_STOP=1; }
# Each statement is one line. The tables first, then the refused key (so no name of the installed one can mask it).
grep -v ' FOREIGN KEY ' <<<"$install" | apply
out=$(psql -X -q -d "$db" -v VERBOSITY=verbose -c "$refused" 2>&1 || true)
grep -q 42830 <<<"$out" || { echo "pg19-inclusion: the native key onto a non-key target was not refused (42830): $out" >&2; exit 1; }
grep ' FOREIGN KEY ' <<<"$install" | apply
psql -X -q -d "$db" -v ON_ERROR_STOP=1 -c "INSERT INTO \"Metis\".\"Document\" VALUES ('a', 'b', 'r')" \
	-c "INSERT INTO \"Metis\".\"ItemMode\" VALUES ('m', 'a', 'b', 'r')"
out=$(psql -X -q -d "$db" -v VERBOSITY=verbose -c "INSERT INTO \"Metis\".\"ItemMode\" VALUES ('m', 'x', 'y', 'r')" 2>&1 || true)
grep -q 23503 <<<"$out" || { echo "pg19-inclusion: the installed foreign key did not refuse an orphan (23503): $out" >&2; exit 1; }
echo "pg19-inclusion: the keyed install applies and holds (23503); the native key onto a non-key target is refused (42830)"
