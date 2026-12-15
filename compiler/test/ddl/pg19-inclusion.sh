#!/bin/bash
# Inclusion targets on PostgreSQL 19 (InclusionTest): metis's ItemMode referencing Document(package, path, root), a
# superkey of Document's key (package, path), beside Document's declared key (slug). The install applies whole; the
# foreign key holds (a child of no parent is refused, 23503); the declared key holds and PostgreSQL names the
# constraint constraintIdent names (23505); and without the UNIQUE on exactly the referenced columns PostgreSQL refuses
# the foreign key (42830), which is why Ddl.Objects builds it.
# Usage (after the Idris gate built grizzle-ddl-test), with PGHOST/PGPORT naming a PostgreSQL 19 server.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
exe="$here/../build/tools/grizzle-ddl-test"
"$exe"
sql=$("$exe" sql)
install=$(sed '/^-- names$/,$d' <<<"$sql")
slugKey=$(sed '1,/^-- names$/d' <<<"$sql" | sed -n 1p)
superUnique=$(sed '1,/^-- names$/d' <<<"$sql" | sed -n 2p)
db="gz_inclusion_$$"
psql -X -q -d postgres -c "CREATE DATABASE $db"
trap 'psql -X -q -d postgres -c "DROP DATABASE $db"' EXIT
apply() { sed 's/$/;/' | psql -X -q -d "$db" -v ON_ERROR_STOP=1; }
fk=$(grep ' FOREIGN KEY ' <<<"$install")
# Each statement is one line. The tables, then the foreign key without its UNIQUE (refused), then with it.
grep -v ' FOREIGN KEY ' <<<"$install" | apply
psql -X -q -d "$db" -v ON_ERROR_STOP=1 -c "ALTER TABLE \"Metis\".\"Document\" DROP CONSTRAINT \"$superUnique\""
out=$(psql -X -q -d "$db" -v VERBOSITY=verbose -c "$fk" 2>&1 || true)
grep -q 42830 <<<"$out" || { echo "pg19-inclusion: a foreign key onto a superkey with no UNIQUE was not refused (42830): $out" >&2; exit 1; }
psql -X -q -d "$db" -c "DROP SCHEMA \"Metis\" CASCADE"
apply <<<"$install"
psql -X -q -d "$db" -v ON_ERROR_STOP=1 -c "INSERT INTO \"Metis\".\"Document\" VALUES ('a', 'b', 'r', 's')" \
	-c "INSERT INTO \"Metis\".\"ItemMode\" VALUES ('m', 'a', 'b', 'r')"
out=$(psql -X -q -d "$db" -v VERBOSITY=verbose -c "INSERT INTO \"Metis\".\"ItemMode\" VALUES ('n', 'a', 'b', 'x')" 2>&1 || true)
grep -q 23503 <<<"$out" || { echo "pg19-inclusion: the foreign key onto the superkey did not refuse an orphan (23503): $out" >&2; exit 1; }
out=$(psql -X -q -d "$db" -v VERBOSITY=verbose -c "INSERT INTO \"Metis\".\"Document\" VALUES ('a', 'c', 'r', 's')" 2>&1 || true)
grep -q 23505 <<<"$out" && grep -q "constraint \"$slugKey\"" <<<"$out" || { echo "pg19-inclusion: the declared key did not refuse a duplicate as $slugKey (23505): $out" >&2; exit 1; }
echo "pg19-inclusion: the superkey install applies and holds (23503); the declared key holds as $slugKey (23505); no UNIQUE, no foreign key (42830)"
