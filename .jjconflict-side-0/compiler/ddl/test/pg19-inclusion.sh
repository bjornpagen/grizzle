#!/bin/bash
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
# metis's inclusion onto a non-key target on PostgreSQL 19 (InclusionTest). The keyed case's install applies whole and
# its foreign key holds (a child of no parent is refused, 23503). The native key the non-key inclusion would be is
# refused (42830), which is why Ddl.Objects refuses that inclusion by name.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# Inclusion targets on PostgreSQL 19 (InclusionTest): metis's ItemMode referencing Document(package, path, root), a
# superkey of Document's key (package, path), beside Document's declared key (slug). The install applies whole; the
# foreign key holds (a child of no parent is refused, 23503); the declared key holds and PostgreSQL names the
# constraint constraintIdent names (23505); and without the UNIQUE on exactly the referenced columns PostgreSQL refuses
# the foreign key (42830), which is why Ddl.Objects builds it.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# Usage (after the Idris gate built grizzle-ddl-test), with PGHOST/PGPORT naming a PostgreSQL 19 server.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
exe="$here/build/exec/grizzle-ddl-test"
"$exe"
sql=$("$exe" sql)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
install=$(sed '/^-- refused$/,$d' <<<"$sql")
refused=$(sed '1,/^-- refused$/d' <<<"$sql")
=======
install=$(sed '/^-- names$/,$d' <<<"$sql")
slugKey=$(sed '1,/^-- names$/d' <<<"$sql" | sed -n 1p)
superUnique=$(sed '1,/^-- names$/d' <<<"$sql" | sed -n 2p)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
install=$(sed '/^-- names$/,$d' <<<"$sql")
slugKey=$(sed '1,/^-- names$/d' <<<"$sql" | sed -n 1p)
superUnique=$(sed '1,/^-- names$/d' <<<"$sql" | sed -n 2p)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
install=$(sed '/^-- names$/,$d' <<<"$sql")
slugKey=$(sed '1,/^-- names$/d' <<<"$sql" | sed -n 1p)
superUnique=$(sed '1,/^-- names$/d' <<<"$sql" | sed -n 2p)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
install=$(sed '/^-- names$/,$d' <<<"$sql")
slugKey=$(sed '1,/^-- names$/d' <<<"$sql" | sed -n 1p)
superUnique=$(sed '1,/^-- names$/d' <<<"$sql" | sed -n 2p)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
db="gz_inclusion_$$"
psql -X -q -d postgres -c "CREATE DATABASE $db"
trap 'psql -X -q -d postgres -c "DROP DATABASE $db"' EXIT
apply() { sed 's/$/;/' | psql -X -q -d "$db" -v ON_ERROR_STOP=1; }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
