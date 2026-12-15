#!/bin/bash
# Real QTI reads on PostgreSQL 19 (QtiLower's goldens, lane N-EMIT): for each case whose goldens exist, the generated
# DDL installs whole on a fresh database, rows are loaded as the owner, and each read's statement, prepared exactly as
# the generated module states it (golden/<case>/<m>.statements.sql), answers the expected rows in the canonical order
# under a generic plan that reads its table by the planned index (no sequential scan). Usage (after grizzle-lower-qti
# built and its goldens hold), with PGHOST/PGPORT naming a PostgreSQL 19 server: `pg19-qti.sh`.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
set -euo pipefail
=======
set -Eeuo pipefail
# a command that stops the script says where, never silently (functions and substitutions inherit the trap: -E)
trap 'echo "pg19-qti: stopped at line $LINENO (status $?): $BASH_COMMAND" >&2' ERR
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
set -Eeuo pipefail
# a command that stops the script says where, never silently (functions and substitutions inherit the trap: -E)
trap 'echo "pg19-qti: stopped at line $LINENO (status $?): $BASH_COMMAND" >&2' ERR
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
set -Eeuo pipefail
# a command that stops the script says where, never silently (functions and substitutions inherit the trap: -E)
trap 'echo "pg19-qti: stopped at line $LINENO (status $?): $BASH_COMMAND" >&2' ERR
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# Only the server PGHOST, PGPORT, PGUSER and PGDATABASE name is spoken to, as itself: no other libpq setting, startup
# file or locale from the caller's environment reaches a connection or the output this script compares.
unset PGHOSTADDR PGOPTIONS PGSERVICE PGSERVICEFILE PGSSLMODE PGTARGETSESSIONATTRS PGCLIENTENCODING PGDATESTYLE PGTZ PSQLRC CDPATH
export LC_ALL=C.UTF-8
here=$(cd "$(dirname "$0")" && pwd)
hex() { printf '\\x'; printf "$1%.0s" $(seq 64); }

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# A relation input is one parameter, an array of its row type (`"<internals>".t__<digest>[]`, the heading's attributes
# in its CREATE TYPE's order). Its argument here is that array's text literal, written from one array per field:
# rows_sql <array expression>... zips the fields' arrays (each an SQL expression, e.g. ARRAY[...]) row by row into one
# quoted literal of records, `'{"(Tea,s1)","(Cake,s2)"}'`, or `'{}'` for no rows, asking the case's database ($d, whose
# types an expression may name) to print it, so every field is quoted and escaped exactly as array_out and record_out
# write it; rows_of <array literal>... does the same from each field's array literal text (`{"Tea","Cake"}`). Fields of
# unequal lengths are no input: refused.
rows_sql() {
	local i ns=() fields=() cells=() out
	for ((i = 1; i <= $#; i++)); do
		ns+=("cardinality(f.c$i)"); fields+=("${!i} AS c$i"); cells+=("f.c$i[o]")
	done
	local IFS=,
	# each field indexed by its subscript, not unnested: unnest would spread a field of a composite type into its columns
	out=$(run "$d" -c "SELECT cardinality(ARRAY(SELECT DISTINCT unnest(ARRAY[${ns[*]}]))) || ' ' || quote_literal(coalesce((SELECT array_agg(ROW(${cells[*]}) ORDER BY o)::text FROM generate_subscripts(f.c1, 1) AS o), '{}')) FROM (SELECT ${fields[*]}) AS f") || return 1
	if [ "${out%% *}" != 1 ]; then
		printf 'pg19-qti: a relation input given fields of unequal lengths: %s\n' "$*" >&2
		return 1
	fi
	printf '%s' "${out#* }"
}
rows_of() {
	local f fields=()
	for f in "$@"; do fields+=("'${f//\'/\'\'}'::text[]"); done
	rows_sql "${fields[@]}"
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# install <name> <ddl file>: a fresh database for one case holding its generated DDL, its name in $d. The DDL creates the
# installation's roles, which are cluster-wide: each must not exist yet (another run holds it), and at exit every
# database is dropped, then every role. Both lists are global here, never filled in a subshell.
dbs=()
roles=()
cleanup() {
	for d in "${dbs[@]}"; do psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $d WITH (FORCE)"; done
	for r in "${roles[@]}"; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\""; done
}
trap cleanup EXIT
install() {
	local r
	d="grizzle_nemit_$1_$$"
	for r in $(sed -n 's/^CREATE ROLE "\([^"]*\)".*/\1/p' "$2"); do
		if [ -n "$(psql -X -q -A -t -d postgres -c "SELECT 1 FROM pg_roles WHERE rolname = '$r'")" ]; then
			echo "pg19-qti: the role $r already exists on this cluster; another run holds it" >&2
			exit 1
		fi
		roles+=("$r")
	done
	psql -X -q -d postgres -c "CREATE DATABASE $d"
	dbs+=("$d")
	run "$d" -f "$2" >/dev/null
}
run() { local d=$1; shift; psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 "$@"; }
# required <file>: a case's golden must exist; a missing one fails the run, never skips its case.
required() { [ -f "$1" ] || { echo "pg19-qti: $1 is missing" >&2; exit 1; }; }

# expect <case> <db> <statement line> <execute args> <expected rows> <index>: the rows, then the generic plan's scan.
expect() {
	local c=$1 d=$2 prepare=$3 args=$4 want=$5 index=$6 name got plan
	name=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$prepare")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	got=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$prepare" -c "EXECUTE $name($args)")
=======
	got=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$prepare" -c "EXECUTE $name${args:+($args)}")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	got=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$prepare" -c "EXECUTE $name${args:+($args)}")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	got=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$prepare" -c "EXECUTE $name${args:+($args)}")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if [ "$got" != "$want" ]; then
		printf 'pg19-qti: %s answered:\n%s\nexpected:\n%s\n' "$c" "$got" "$want" >&2
		exit 1
	fi
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	plan=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$prepare" -c "EXPLAIN (COSTS OFF) EXECUTE $name($args)")
=======
	plan=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$prepare" -c "EXPLAIN (COSTS OFF) EXECUTE $name${args:+($args)}")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	plan=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$prepare" -c "EXPLAIN (COSTS OFF) EXECUTE $name${args:+($args)}")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	plan=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$prepare" -c "EXPLAIN (COSTS OFF) EXECUTE $name${args:+($args)}")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if grep -q "Seq Scan" <<<"$plan" || ! grep -q "Index.*Scan\( Backward\)\{0,1\} using \"\{0,1\}$index\"\{0,1\} " <<<"$plan"; then
		printf 'pg19-qti: %s does not seek %s:\n%s\n' "$c" "$index" "$plan" >&2
		exit 1
	fi
	echo "pg19-qti: $c answers its rows; its generic plan:"
	echo "$plan"
}

# pantry's author_app_author_packageOf: a seek by the whole key, so at most one row and no ORDER BY.
g="$here/golden/pantry-packageof"
if required "$g/pantry.ddl.sql"; then
	install pantry "$g/pantry.ddl.sql"
	run "$d" -c "INSERT INTO \"Qti\".\"Package\" VALUES ('$(hex a)'::bytea, '$(hex 1)'::bytea), ('$(hex b)'::bytea, '$(hex 2)'::bytea)"
	prepare=$(sed -n 1p "$g/pantry.statements.sql")
	expect "author_app_author_packageOf" "$d" "$prepare" "'$(hex 2)'::bytea" "$(hex b)|$(hex 2)" "Package__pkey"
	expect "author_app_author_packageOf (no such package)" "$d" "$prepare" "'$(hex 3)'::bytea" "" "Package__pkey"
fi

# timeback's modulePathsOf: a key set, unnested, each key sought in ModulePath's key; the rows by the whole heading.
g="$here/golden/qti-modulepaths"
if required "$g/timeback.ddl.sql"; then
	install timeback "$g/timeback.ddl.sql"
	run "$d" -c "INSERT INTO \"TimebackStored\".\"MediaFile\" VALUES ('json', '$(hex 1)'::bytea), ('json', '$(hex 2)'::bytea), ('json', '$(hex 3)'::bytea)" \
		-c "INSERT INTO \"TimebackStored\".\"ModulePath\" VALUES ('$(hex 1)'::bytea, 'b', '/b'), ('$(hex 1)'::bytea, 'a', '/a'), ('$(hex 2)'::bytea, 'c', '/c'), ('$(hex 3)'::bytea, 'z', '/z')"
	prepare=$(sed -n 1p "$g/timeback.statements.sql")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	expect "timeback_reader_app_reader_modulePathsOf" "$d" "$prepare" "$(rows_sql "ARRAY['$(hex 2)'::bytea, '$(hex 1)'::bytea]")" \
=======
	expect "timeback_reader_app_reader_modulePathsOf" "$d" "$prepare" "ARRAY['$(hex 2)'::bytea, '$(hex 1)'::bytea]" \
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	expect "timeback_reader_app_reader_modulePathsOf" "$d" "$prepare" "$(rows_sql "ARRAY['$(hex 2)'::bytea, '$(hex 1)'::bytea]")" \
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	expect "timeback_reader_app_reader_modulePathsOf" "$d" "$prepare" "$(rows_sql "ARRAY['$(hex 2)'::bytea, '$(hex 1)'::bytea]")" \
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		"$(printf '%s\n' "$(hex 1)|a|/a" "$(hex 1)|b|/b" "$(hex 2)|c|/c")" "ModulePath__pkey"
	# MediaFile's extension is a text of a pattern some text fails: its CHECK (VALUE ~ its ARE) refuses one outside it.
	bad=$(run "$d" -c "INSERT INTO \"TimebackStored\".\"MediaFile\" VALUES ('JSON!', '$(hex 4)'::bytea)" 2>&1 || true)
	if ! grep -q 'extension__pattern__check' <<<"$bad"; then
		printf 'pg19-qti: an extension outside its pattern was not refused by its CHECK:\n%s\n' "$bad" >&2
		exit 1
	fi
	echo "pg19-qti: timeback's pattern CHECK refuses an extension outside it"
fi

# Shop v1 (the e2e consumer, test/e2e/consumer/v1): the generated DDL installs whole, roles and authority included; the
# login, as its principal's read role, adds products through the generated write function and reads them back by the
# generated read, in the canonical order; a duplicate sku is refused by Product__pkey inside the function; the read
# role cannot insert directly.
g="$here/golden/shop"
if required "$g/shop.ddl.sql"; then
	install shop "$g/shop.ddl.sql"
	read=$(sed -n 1p "$g/shop.statements.sql")
	call=$(sed -n 2p "$g/shop.statements.sql")
	rname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$read")
	cname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$call")
	# As the runtime's prologue leaves a call: its role the principal's read role, its claims (none) in grizzle_r.claims.
	as=(-c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Shop__till"' -c 'SET ROLE "r__Shop__clerk"' -c "SET plan_cache_mode = force_generic_plan"
		-c "SET grizzle_r.claims = '{}'")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname($(rows_of '{"Tea","Cake"}' '{"s2","s1"}'))" >/dev/null
=======
	run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname('{\"Tea\",\"Cake\"}', '{\"s2\",\"s1\"}')" >/dev/null
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname($(rows_of '{"Tea","Cake"}' '{"s2","s1"}'))" >/dev/null
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname($(rows_of '{"Tea","Cake"}' '{"s2","s1"}'))" >/dev/null
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	got=$(run "$d" "${as[@]}" -c "$read" -c "EXECUTE $rname")
	want=$(printf '%s\n' "Cake|s1" "Tea|s2")
	if [ "$got" != "$want" ]; then
		printf 'pg19-qti: shop added and read:\n%s\nexpected:\n%s\n' "$got" "$want" >&2
		exit 1
	fi
	echo "pg19-qti: shop's addProducts and products answer, as the login's principal"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	dup=$(run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname($(rows_of '{"Tea again"}' '{"s2"}'))" 2>&1 || true)
=======
	dup=$(run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname('{\"Tea again\"}', '{\"s2\"}')" 2>&1 || true)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	dup=$(run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname($(rows_of '{"Tea again"}' '{"s2"}'))" 2>&1 || true)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	dup=$(run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname($(rows_of '{"Tea again"}' '{"s2"}'))" 2>&1 || true)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if ! grep -q 'Product__pkey' <<<"$dup"; then
		printf 'pg19-qti: a duplicate sku was not refused by Product__pkey:\n%s\n' "$dup" >&2
		exit 1
	fi
	echo "pg19-qti: shop's duplicate sku is refused by Product__pkey"
	direct=$(run "$d" "${as[@]}" -c "INSERT INTO \"Shop\".\"Product\" VALUES ('x', 's9')" 2>&1 || true)
	if ! grep -q 'permission denied' <<<"$direct"; then
		printf 'pg19-qti: the read role inserted directly:\n%s\n' "$direct" >&2
		exit 1
	fi
	echo "pg19-qti: shop's read role cannot insert directly"
fi

# Erasure (fixtures/erase.desc, N-KEYS): Learner and Note belong to the erasable group Learners, Course is kept. As the
# login's principal, two learners and their notes and a course are added; eraseLearners(bob) leaves no row of bob in
# any table and every row of alice and the course; a second erase of bob changes nothing and is no refusal; the read
# role cannot delete directly.
g="$here/golden/erase"
if required "$g/learning.ddl.sql"; then
	install learning "$g/learning.ddl.sql"
	courses=$(sed -n 1p "$g/learning.statements.sql")
	learners=$(sed -n 2p "$g/learning.statements.sql")
	notes=$(sed -n 3p "$g/learning.statements.sql")
	erase=$(sed -n 4p "$g/learning.statements.sql")
	name() { sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$1"; }
	as=(-c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Learning__till"' -c 'SET ROLE "r__Learning__clerk"' -c "SET plan_cache_mode = force_generic_plan"
		-c "SET grizzle_r.claims = '{}'")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	run "$d" "${as[@]}" -c "$courses" -c "EXECUTE $(name "$courses")($(rows_of '{"algebra"}'))" \
		-c "$learners" -c "EXECUTE $(name "$learners")($(rows_of '{"alice","bob"}' '{"Alice","Bob"}'))" \
		-c "$notes" -c "EXECUTE $(name "$notes")($(rows_of '{"alice","bob","bob"}' '{"a1","b1","b2"}'))" >/dev/null
=======
	run "$d" "${as[@]}" -c "$courses" -c "EXECUTE $(name "$courses")('{\"algebra\"}')" \
		-c "$learners" -c "EXECUTE $(name "$learners")('{\"alice\",\"bob\"}', '{\"Alice\",\"Bob\"}')" \
		-c "$notes" -c "EXECUTE $(name "$notes")('{\"alice\",\"bob\",\"bob\"}', '{\"a1\",\"b1\",\"b2\"}')" >/dev/null
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	run "$d" "${as[@]}" -c "$courses" -c "EXECUTE $(name "$courses")($(rows_of '{"algebra"}'))" \
		-c "$learners" -c "EXECUTE $(name "$learners")($(rows_of '{"alice","bob"}' '{"Alice","Bob"}'))" \
		-c "$notes" -c "EXECUTE $(name "$notes")($(rows_of '{"alice","bob","bob"}' '{"a1","b1","b2"}'))" >/dev/null
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	run "$d" "${as[@]}" -c "$courses" -c "EXECUTE $(name "$courses")($(rows_of '{"algebra"}'))" \
		-c "$learners" -c "EXECUTE $(name "$learners")($(rows_of '{"alice","bob"}' '{"Alice","Bob"}'))" \
		-c "$notes" -c "EXECUTE $(name "$notes")($(rows_of '{"alice","bob","bob"}' '{"a1","b1","b2"}'))" >/dev/null
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	left() { run "$d" -c "SELECT (SELECT string_agg(learner::text, ',' ORDER BY learner) FROM \"Learning\".\"Learner\") || ' ' || (SELECT string_agg(learner::text || '/' || note, ',' ORDER BY learner, note) FROM \"Learning\".\"Note\") || ' ' || (SELECT string_agg(course, ',') FROM \"Learning\".\"Course\")"; }
	before=$(left)
	if [ "$before" != "alice,bob alice/a1,bob/b1,bob/b2 algebra" ]; then
		printf 'pg19-qti: erase seeded:\n%s\n' "$before" >&2
		exit 1
	fi
	run "$d" "${as[@]}" -c "$erase" -c "EXECUTE $(name "$erase")('bob')" >/dev/null
	after=$(left)
	if [ "$after" != "alice alice/a1 algebra" ]; then
		printf 'pg19-qti: eraseLearners(bob) left:\n%s\nexpected:\nalice alice/a1 algebra\n' "$after" >&2
		exit 1
	fi
	run "$d" "${as[@]}" -c "$erase" -c "EXECUTE $(name "$erase")('bob')" >/dev/null
	if [ "$(left)" != "alice alice/a1 algebra" ]; then
		echo "pg19-qti: a second eraseLearners(bob) changed rows" >&2
		exit 1
	fi
	echo "pg19-qti: eraseLearners(bob) leaves no row of bob in any table, alice's and the course's whole, and erases again as nothing"
	direct=$(run "$d" "${as[@]}" -c "DELETE FROM \"Learning\".\"Note\"" 2>&1 || true)
	if ! grep -q 'permission denied' <<<"$direct"; then
		printf 'pg19-qti: the read role deleted directly:\n%s\n' "$direct" >&2
		exit 1
	fi
	echo "pg19-qti: learning's read role cannot delete directly"
fi

# Two same-shape writes of one principal on one lock group (fixtures/lock-pair.desc, a fixture of this directory): each
# is its own program's write function (two functions, never one name installed twice), each locking as the robust plan
# orders for its own program, and each, called as the login's principal, writes its own rows.
g="$here/golden/lock-pair"
if required "$g/shelves.ddl.sql"; then
	install shelves "$g/shelves.ddl.sql"
	fns=$(run "$d" -c "SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__Shelves' AND p.proname LIKE 'w\_\_%'")
	if [ "$fns" != 2 ]; then
		printf 'pg19-qti: the two writes installed %s write functions, not 2\n' "$fns" >&2
		exit 1
	fi
	a=$(sed -n 1p "$g/shelves.statements.sql"); b=$(sed -n 2p "$g/shelves.statements.sql")
	an=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$a"); bn=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$b")
	as=(-c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Shelves__till"' -c 'SET ROLE "r__Shelves__clerk"' -c "SET grizzle_r.claims = '{}'")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	run "$d" "${as[@]}" -c "$a" -c "EXECUTE $an($(rows_of '{"top"}' '{"s1"}'))" >/dev/null
	run "$d" "${as[@]}" -c "$b" -c "EXECUTE $bn($(rows_of '{"low"}' '{"s2"}'))" >/dev/null
=======
	run "$d" "${as[@]}" -c "$a" -c "EXECUTE $an('{\"top\"}', '{\"s1\"}')" >/dev/null
	run "$d" "${as[@]}" -c "$b" -c "EXECUTE $bn('{\"low\"}', '{\"s2\"}')" >/dev/null
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	run "$d" "${as[@]}" -c "$a" -c "EXECUTE $an($(rows_of '{"top"}' '{"s1"}'))" >/dev/null
	run "$d" "${as[@]}" -c "$b" -c "EXECUTE $bn($(rows_of '{"low"}' '{"s2"}'))" >/dev/null
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	run "$d" "${as[@]}" -c "$a" -c "EXECUTE $an($(rows_of '{"top"}' '{"s1"}'))" >/dev/null
	run "$d" "${as[@]}" -c "$b" -c "EXECUTE $bn($(rows_of '{"low"}' '{"s2"}'))" >/dev/null
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	got=$(run "$d" -c "SELECT shelf || '|' || sku FROM \"Shelves\".\"Stock\" ORDER BY 1")
	if [ "$got" != "$(printf '%s\n' "low|s2" "top|s1")" ]; then
		printf 'pg19-qti: the two writes wrote:\n%s\n' "$got" >&2
		exit 1
	fi
	echo "pg19-qti: two same-shape writes are two functions, each writing its own rows; their lock statements:"
	run "$d" -c "SELECT p.proname || ': ' || (regexp_match(pg_get_functiondef(p.oid), 'FOR __lock IN [^;]*'))[1] FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__Shelves' AND p.proname LIKE 'w\_\_%' ORDER BY 1"
fi

# QTI's mediaVerdictsWrite (N-PLANAUTH's two-table slice: MediaFile, then ModulePath under its native foreign key onto
# MediaFile) and modulePathsOf, all from the generated DDL and statements, each called as its login's principal:
# a write is accepted; its identical replay with a fresh sibling is accepted and adds only the sibling; a different
# path under a stored (configDigest, module) is refused whole (23505 ModulePath__pkey, its key in DETAIL, the call's
# fresh MediaFile absent); a ModulePath with no MediaFile is refused whole (23503 under the inclusion's own constraint,
# exactly the orphan's whole child key in DETAIL, nothing written); the reader answers exactly the requested configuration's paths.
g="$here/golden/qti-media"
if required "$g/timeback.ddl.sql"; then
	# The modulePaths case holds the same installation's roles (cluster-wide): it is retired first.
	cleanup; dbs=(); roles=()
	install media "$g/timeback.ddl.sql"
	w=$(sed -n 3p "$g/timeback.statements.sql"); wn=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$w")
	r=$(sed -n 1p "$g/timeback.statements.sql"); rn=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$r")
	loader=(-v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__TimebackLists__timeback_loader_app"'
		-c 'SET ROLE "r__TimebackLists__timeback_loader_app_loader"' -c "SET grizzle_r.claims = '{}'" -c "$w")
	reader=(-c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__TimebackLists__timeback_reader_app"'
		-c 'SET ROLE "r__TimebackLists__timeback_reader_app_reader"' -c "SET grizzle_r.claims = '{}'" -c "$r")
	b() { printf "'\\\\x%s'" "$(printf "$1%.0s" $(seq 64))"; }
	call() { psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 "${loader[@]}" -c "EXECUTE $wn($1)" 2>&1; }
	rows() { run "$d" -c "SELECT encode(\"mediaDigest\", 'hex') || '|' || extension FROM \"TimebackLists\".\"MediaFile\" ORDER BY 1" -c "SELECT encode(\"configDigest\", 'hex') || '|' || module || '|' || path FROM \"TimebackLists\".\"ModulePath\" ORDER BY 1"; }
	refused() { # refused <what> <out> <sqlstate> <constraint> <detail>
		if ! grep -q "ERROR:  $3:" <<<"$2" || ! grep -q "CONSTRAINT NAME:  $4\$" <<<"$2" || ! grep -qF "DETAIL:  $5" <<<"$2"; then
			printf 'pg19-qti: %s was not refused %s %s with DETAIL %s:\n%s\n' "$1" "$3" "$4" "$5" "$2" >&2
			exit 1
		fi
	}
	a=$(b a); c=$(b c); f=$(b f); z=$(b 9)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	call "$(rows_sql "ARRAY['json','json']" "ARRAY[$a::bytea, $c::bytea]"), $(rows_sql "ARRAY[$a::bytea, $a::bytea]" "ARRAY['graph','equation']" "ARRAY['modules/graph','modules/equation']")" >/dev/null
	before=$(rows)
	out=$(call "$(rows_sql "ARRAY['json','json']" "ARRAY[$a::bytea, $f::bytea]"), $(rows_sql "ARRAY[$a::bytea]" "ARRAY['graph']" "ARRAY['modules/graph']")")
=======
	call "ARRAY['json','json'], ARRAY[$a::bytea, $c::bytea], ARRAY[$a::bytea, $a::bytea], ARRAY['graph','equation'], ARRAY['modules/graph','modules/equation']" >/dev/null
	before=$(rows)
	out=$(call "ARRAY['json','json'], ARRAY[$a::bytea, $f::bytea], ARRAY[$a::bytea], ARRAY['graph'], ARRAY['modules/graph']")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	call "$(rows_sql "ARRAY['json','json']" "ARRAY[$a::bytea, $c::bytea]"), $(rows_sql "ARRAY[$a::bytea, $a::bytea]" "ARRAY['graph','equation']" "ARRAY['modules/graph','modules/equation']")" >/dev/null
	before=$(rows)
	out=$(call "$(rows_sql "ARRAY['json','json']" "ARRAY[$a::bytea, $f::bytea]"), $(rows_sql "ARRAY[$a::bytea]" "ARRAY['graph']" "ARRAY['modules/graph']")")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	call "$(rows_sql "ARRAY['json','json']" "ARRAY[$a::bytea, $c::bytea]"), $(rows_sql "ARRAY[$a::bytea, $a::bytea]" "ARRAY['graph','equation']" "ARRAY['modules/graph','modules/equation']")" >/dev/null
	before=$(rows)
	out=$(call "$(rows_sql "ARRAY['json','json']" "ARRAY[$a::bytea, $f::bytea]"), $(rows_sql "ARRAY[$a::bytea]" "ARRAY['graph']" "ARRAY['modules/graph']")")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	after=$(rows)
	if [ "$after" != "$(printf '%s\n' "$before" | sed '2a '"$(printf 'f%.0s' $(seq 64))"'|json')" ]; then
		printf 'pg19-qti: the identical replay with a fresh sibling did not add exactly the sibling:\n%s\nafter:\n%s\n%s\n' "$before" "$after" "$out" >&2
		exit 1
	fi
	echo "pg19-qti: mediaVerdictsWrite is accepted, and its identical replay adds only its fresh sibling"
	before=$(rows)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	out=$(call "$(rows_sql "ARRAY['json']" "ARRAY[$(b d)::bytea]"), $(rows_sql "ARRAY[$a::bytea]" "ARRAY['graph']" "ARRAY['unexpected']")" || true)
	refused "a different path under a stored key" "$out" 23505 ModulePath__pkey '{"(\"\\\\x'"$(printf 'a%.0s' $(seq 64))"'\",graph)"}'
	[ "$(rows)" = "$before" ] || { echo "pg19-qti: the refused conflict left rows behind" >&2; exit 1; }
	echo "pg19-qti: a different path under a stored key is refused whole by ModulePath__pkey, its key in DETAIL"
	out=$(call "$(rows_sql "ARRAY['json']" "ARRAY[$(b e)::bytea]"), $(rows_sql "ARRAY[$a::bytea, $z::bytea]" "ARRAY['table', 'bad']" "ARRAY['modules/table', 'modules/bad']")" || true)
	refused "an orphan ModulePath" "$out" 23503 TimebackStored_in_ModulePath_112 '{"(\"\\\\x'"$(printf '9%.0s' $(seq 64))"'\",bad)"}'
	[ "$(rows)" = "$before" ] || { echo "pg19-qti: the refused orphan left rows behind" >&2; exit 1; }
	echo "pg19-qti: an orphan ModulePath is refused whole under TimebackStored_in_ModulePath_112, exactly its key in DETAIL"
	got=$(run "$d" "${reader[@]}" -c "EXECUTE $rn($(rows_sql "ARRAY[$a::bytea, $c::bytea, $z::bytea]"))" | sort)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	out=$(call "ARRAY['json'], ARRAY[$(b d)::bytea], ARRAY[$a::bytea], ARRAY['graph'], ARRAY['unexpected']" || true)
	refused "a different path under a stored key" "$out" 23505 ModulePath__pkey '{"(\"\\\\x'"$(printf 'a%.0s' $(seq 64))"'\",graph)"}'
	[ "$(rows)" = "$before" ] || { echo "pg19-qti: the refused conflict left rows behind" >&2; exit 1; }
	echo "pg19-qti: a different path under a stored key is refused whole by ModulePath__pkey, its key in DETAIL"
	out=$(call "ARRAY['json'], ARRAY[$(b e)::bytea], ARRAY[$a::bytea, $z::bytea], ARRAY['table', 'bad'], ARRAY['modules/table', 'modules/bad']" || true)
	refused "an orphan ModulePath" "$out" 23503 TimebackStored_in_ModulePath_112 '{"(\"\\\\x'"$(printf '9%.0s' $(seq 64))"'\",bad)"}'
	[ "$(rows)" = "$before" ] || { echo "pg19-qti: the refused orphan left rows behind" >&2; exit 1; }
	echo "pg19-qti: an orphan ModulePath is refused whole under TimebackStored_in_ModulePath_112, exactly its key in DETAIL"
	got=$(run "$d" "${reader[@]}" -c "EXECUTE $rn(ARRAY[$a::bytea, $c::bytea, $z::bytea])" | sort)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	want=$(printf '%s\n' "\\x$(printf 'a%.0s' $(seq 64))|equation|modules/equation" "\\x$(printf 'a%.0s' $(seq 64))|graph|modules/graph")
	if [ "$got" != "$want" ]; then
		printf 'pg19-qti: modulePathsOf answered:\n%s\nexpected:\n%s\n' "$got" "$want" >&2
		exit 1
	fi
	echo "pg19-qti: modulePathsOf answers exactly the requested configuration's paths, as its reader"
fi

# The document write's budget (lane N-ONETRIP, the PlanetScale triage of 14 Dec: v1's document write ran about 76 law
# and upkeep statements for 22 ms against a bound near 2 ms). QTI's whole media write (qti-media-whole: six relations,
# six laws) is called once as its login's principal with k = 4 file addresses and k absent ones, each address's url,
# absence, content name, file and module path, every key fresh, on a stored address, in one transaction that then
# reads its own counters. Bound: each submitted row is one seek of its relation's key to write it (the insert's arbiter)
# and one to accept its identical replay (ReplayIdentical's probe), and each law one seek of its parent per child row
# (MediaAbsent and MediaUrl into MediaAddress, MediaAddress's two verdicts into MediaAbsent and MediaUrl, the native
# keys of MediaContentName into MediaAddress and of ModulePath into MediaFile): MediaAddress__pkey 7k (2k + 2k + k + k
# + k), MediaAbsent__pkey, MediaUrl__pkey and MediaFile__pkey 3k, MediaContentName__pkey and ModulePath__pkey 2k, and
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
# no sequential scan. The function runs at most 26 statements whatever k is: 6 parameter guards (one a relation
# input: no NULL row or cell), the claims, the lock set and its 2 locks, 6 inserts, 10 probes (auto_explain's nested statements). Each budget is a bound that only goes
=======
# no sequential scan. The function runs at most 34 statements whatever k is: 14 parameter guards, the claims, the lock
# set and its 2 locks, 6 inserts, 10 probes (auto_explain's nested statements). Each budget is a bound that only goes
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
# no sequential scan. The function runs at most 26 statements whatever k is: 6 parameter guards (one a relation
# input: no NULL row or cell), the claims, the lock set and its 2 locks, 6 inserts, 10 probes (auto_explain's nested statements). Each budget is a bound that only goes
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
# no sequential scan. The function runs at most 26 statements whatever k is: 6 parameter guards (one a relation
# input: no NULL row or cell), the claims, the lock set and its 2 locks, 6 inserts, 10 probes (auto_explain's nested statements). Each budget is a bound that only goes
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# down: a fused probe set lowers it, and any extra seek or statement fails here.
g="$here/golden/qti-media-whole"
if required "$g/timeback.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install whole "$g/timeback.ddl.sql"
	w=$(sed -n 3p "$g/timeback.statements.sql"); wn=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$w")
	k=4
	# EXECUTE takes no subquery: each argument is an array literal the server prints first, of its parameter's type.
	url() { printf "ARRAY(SELECT convert_to('https://%s/' || i, 'UTF8') FROM generate_series(1, $k) AS i)" "$1"; }
	digest() { printf "ARRAY(SELECT sha256(convert_to('https://%s/' || i, 'UTF8')) FROM generate_series(1, $k) AS i)" "$1"; }
	media="ARRAY(SELECT sha256(convert_to('m/' || i, 'UTF8')) FROM generate_series(1, $k) AS i)"
	names="ARRAY(SELECT 'example.invalid/' || repeat('a', 39) || i || '.png' FROM generate_series(1, $k) AS i)"
	texts() { printf "array_fill('%s'::text, ARRAY[$k])" "$1"; }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	# one row array per relation input, in the statement's parameter order: MediaAbsent (status, urlDigest), MediaAddress
	# (url, verdict), MediaContentName (contentName, urlDigest), MediaFile (extension, mediaDigest), MediaUrl (extension,
	# mediaDigest, urlDigest), ModulePath (configDigest, module, path)
	args="$(rows_sql "array_fill(2::smallint, ARRAY[$k])" "$(digest a)"), $(rows_sql "$(url f) || $(url a)" "array_fill(1::smallint, ARRAY[$k]) || array_fill(0::smallint, ARRAY[$k])"), $(rows_sql "$names" "$(digest f)"), $(rows_sql "$(texts json)" "$media"), $(rows_sql "$(texts json)" "$media" "$(digest f)"), $(rows_sql "$media" "$(texts mod)" "$(texts /p)")"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	lit() { printf "quote_literal((%s)::text) || '::%s'" "$1" "$2"; }
	args=$(run "$d" -c "SELECT concat_ws(', ', $(lit "array_fill(2::smallint, ARRAY[$k])" '"TimebackStored"."MediaAbsentStatus"[]'), $(lit "$(digest a)" 'bytea[]'), $(lit "$(url f) || $(url a)" 'bytea[]'), $(lit "array_fill(1::smallint, ARRAY[$k]) || array_fill(0::smallint, ARRAY[$k])" '"TimebackStored"."MediaVerdict"[]'), $(lit "$names" 'text[]'), $(lit "$(digest f)" 'bytea[]'), $(lit "$(texts json)" 'text[]'), $(lit "$media" 'bytea[]'), $(lit "$(texts json)" 'text[]'), $(lit "$media" 'bytea[]'), $(lit "$(digest f)" 'bytea[]'), $(lit "$media" 'bytea[]'), $(lit "$(texts mod)" 'text[]'), $(lit "$(texts /p)" 'text[]'))")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	run "$d" -c "INSERT INTO \"TimebackStored\".\"MediaAddress\" (url, verdict) VALUES (convert_to('https://stored/0', 'UTF8'), 0)" \
		-c "INSERT INTO \"TimebackStored\".\"MediaAbsent\" VALUES (2, sha256(convert_to('https://stored/0', 'UTF8')))"
	out=$(psql -X -q -A -t -F ' ' -d "$d" -v ON_ERROR_STOP=1 -c "LOAD 'pg_plan_advice'" -c "LOAD 'auto_explain'" \
		-c "SET auto_explain.log_min_duration = 0" -c "SET auto_explain.log_nested_statements = on" -c "SET client_min_messages = log" \
		-c 'SET ROLE "l__TimebackLists__timeback_loader_app"' -c 'SET ROLE "r__TimebackLists__timeback_loader_app_loader"' \
		-c "SET grizzle_r.claims = '{}'" -c "$w" -c BEGIN -c "EXECUTE $wn($args)" -c "SET client_min_messages = warning" \
		-c "SELECT 'seeks', c.relname, pg_stat_get_xact_numscans(c.oid) FROM pg_index AS i JOIN pg_class AS c ON c.oid = i.indexrelid JOIN pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' ORDER BY 2" \
		-c "SELECT 'scans', coalesce(sum(seq_scan), 0) FROM pg_stat_xact_user_tables WHERE schemaname = 'TimebackStored'" -c COMMIT 2>&1 || true)
	if grep -q "ERROR" <<<"$out"; then
		printf 'pg19-qti: the whole media write was refused:\n%s\n' "$out" >&2
		exit 1
	fi
	statements=$(grep -c 'LOG:  duration:' <<<"$out")
	# auto_explain logs each nested statement and the EXECUTE itself (the call's own statement)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	if [ $((statements - 1)) -gt 26 ]; then
		printf 'pg19-qti: the whole media write ran %d statements, over its budget of 26:\n%s\n' $((statements - 1)) "$out" >&2
=======
	if [ $((statements - 1)) -gt 34 ]; then
		printf 'pg19-qti: the whole media write ran %d statements, over its budget of 34:\n%s\n' $((statements - 1)) "$out" >&2
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	if [ $((statements - 1)) -gt 26 ]; then
		printf 'pg19-qti: the whole media write ran %d statements, over its budget of 26:\n%s\n' $((statements - 1)) "$out" >&2
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	if [ $((statements - 1)) -gt 26 ]; then
		printf 'pg19-qti: the whole media write ran %d statements, over its budget of 26:\n%s\n' $((statements - 1)) "$out" >&2
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		exit 1
	fi
	for budget in MediaAddress__pkey:7 MediaAbsent__pkey:3 MediaUrl__pkey:3 MediaFile__pkey:3 MediaContentName__pkey:2 ModulePath__pkey:2; do
		ix=${budget%%:*}; most=$((${budget##*:} * k))
		got=$(sed -n "s/^seeks $ix \([0-9]*\)\$/\1/p" <<<"$out")
		if [ -z "$got" ] || [ "$got" -gt "$most" ]; then
			printf 'pg19-qti: the whole media write sought %s %s times, over its budget of %d:\n%s\n' "$ix" "${got:-no}" "$most" "$out" >&2
			exit 1
		fi
	done
	grep -q '^scans 0$' <<<"$out" || { printf 'pg19-qti: the whole media write scanned a table:\n%s\n' "$out" >&2; exit 1; }
	echo "pg19-qti: the whole media write ran $((statements - 1)) statements and $(awk '$1 == "seeks" { s += $3 } END { print s }' <<<"$out") seeks for 7k rows (k = $k), within its budgets, scanning no table"
fi

# An installed helper (Scalar.Helpers, minted by Lower.Program's helperObjects): MediaAddress's urlDigest is computed
# from a text url, sha256 over the helper utf8_bytes, which PostgreSQL runs as the role writing the row and checks
# EXECUTE on. The loader's writer role writes a row and its digest is SHA-256 of the url's UTF-8 bytes; the same write
# with the writer's EXECUTE revoked is refused 42501, so the grant the lowering minted is the one the write needs.
g="$here/golden/helper"
if [ -f "$g/timeback.ddl.sql" ]; then
	# The media cases hold the same installation's roles (cluster-wide): they are retired first.
	cleanup; dbs=(); roles=()
	install helper "$g/timeback.ddl.sql"
	writer='SET ROLE "w__TimebackLists__timeback_loader_app_loader"'
	add() { psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -c "$writer" -c "INSERT INTO \"TimebackStored\".\"MediaAddress\" (url, verdict) VALUES ('$1', 0)" 2>&1; }
	add 'https://example.test/é' >/dev/null
	got=$(run "$d" -c "SELECT (\"urlDigest\" = sha256(convert_to(url, 'UTF8')))::text FROM \"TimebackStored\".\"MediaAddress\"")
	if [ "$got" != "true" ]; then
		printf 'pg19-qti: the writer wrote no row whose digest is its url'"'"'s SHA-256: %s\n' "$got" >&2
		exit 1
	fi
	run "$d" -c 'REVOKE EXECUTE ON FUNCTION "__grizzle__TimebackLists".utf8_bytes(text) FROM "w__TimebackLists__timeback_loader_app_loader"'
	out=$(add 'https://example.test/b' || true)
	if ! grep -q "permission denied for function utf8_bytes" <<<"$out"; then
		printf 'pg19-qti: a writer without EXECUTE on the helper was not refused:\n%s\n' "$out" >&2
		exit 1
	fi
	echo "pg19-qti: the loader's writer computes a text url's digest through the installed helper, and needs its EXECUTE"
fi

# A refusal's DETAIL round trip: the keys a write function gathers (Sql.Print's keysInto, its composite texts sorted,
# raised as `__keys::text`), one row and six rows holding bytea, commas, quotes, a newline, a backslash, parentheses and
# braces, read by packages/run's kit.detailKeys exactly as PostgreSQL reads that array back (unnest).
db=grizzle_nemit_detail_$$
psql -X -q -d postgres -c "CREATE DATABASE $db"
dbs+=("$db")
for rowsql in "VALUES ('only', '\\x00'::bytea)" \
	"VALUES ('a,b', '\\x00ff'::bytea), ('q\"uote', '\\x01'::bytea), (E'new\\nline', '\\x02'::bytea), (E'back\\\\slash', '\\x03'::bytea), ('(paren)', '\\x04'::bytea), ('{brace}', '\\x05'::bytea)"; do
	keys="SELECT coalesce(array_agg(ROW(v.k, v.b)::text ORDER BY ROW(v.k, v.b)::text), '{}') AS k FROM ($rowsql) AS v(k, b)"
	detail=$(run "$db" -c "SELECT ($keys)::text")
	want=$(run "$db" -c "SELECT json_agg(e ORDER BY o) FROM ($keys) AS s, unnest(s.k) WITH ORDINALITY AS u(e, o)")
	got=$(cd "$here/../../../packages/run" && node "$here/detail-keys.ts" "$detail")
	if [ "$(jq -c . <<<"$got")" != "$(jq -c . <<<"$want")" ]; then
		printf 'pg19-qti: kit.detailKeys read DETAIL %s as %s, PostgreSQL as %s\n' "$detail" "$got" "$want" >&2
		exit 1
	fi
done
echo "pg19-qti: a refusal's DETAIL keys read back exactly as PostgreSQL reads them (one row; six rows of bytea, commas, quotes, a newline)"

# Set-wise checks over derived relations (lane N-SETDERIVED; fixtures parent-derived.desc and child-derived.desc), each
# write called as the login's principal: a derived relation has no table, so each commit-time probe reads it through
# its definition. Reviewer is derived from Review (its author and sku). Mention[sku, author] ⊆ Reviewer[sku, author]
# probes Review by its key; Fan[author] ⊆ Reviewer[author] by the index on Review's author the probe's demand planned;
# Reviewer[sku] ⊆ Product[sku] (a derived child) probes Product by its key for each Review row the write adds. A
# violating write is refused whole, 23514 under the inclusion's own name, exactly its counterexamples' keys in DETAIL; a
# valid one is accepted; and each probe, run by the write function, seeks its relation by the index (auto_explain of
# the function's nested statements), never scanning it.
# write_of <golden dir> <relation>: the PREPARE line of the write inserting into <relation>.
write_of() {
	local fn
	fn=$(grep "^CREATE FUNCTION \"__grizzle__Shop\".w__.*INSERT INTO \"Shop\".\"$2\"" "$1/shop.ddl.sql" | sed -n 's/^CREATE FUNCTION "__grizzle__Shop".\(w__[a-z0-9]*\)(.*/\1/p')
	grep "$fn(" "$1/shop.statements.sql"
}
derived_call() { # derived_call <write PREPARE line> <args>
	local name
	name=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$1")
	# auto_explain, loaded and set by the superuser before the role changes, logs each nested statement's plan to the client
	psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c "LOAD 'auto_explain'" \
		-c "SET auto_explain.log_min_duration = 0" -c "SET auto_explain.log_nested_statements = on" -c "SET client_min_messages = log" \
		-c 'SET ROLE "l__Shop__till"' -c 'SET ROLE "r__Shop__clerk"' -c "SET grizzle_r.claims = '{}'" -c "$1" -c "EXECUTE $name($2)" 2>&1
}
derived_refused() { # derived_refused <what> <out> <constraint> <detail>
	if ! grep -q "ERROR:  23514:" <<<"$2" || ! grep -q "CONSTRAINT NAME:  $3\$" <<<"$2" || ! grep -qF "DETAIL:  $4" <<<"$2"; then
		printf 'pg19-qti: %s was not refused 23514 %s with DETAIL %s:\n%s\n' "$1" "$3" "$4" "$2" >&2
		exit 1
	fi
}
derived_seeks() { # derived_seeks <what> <out> <relation> <index>: the probe's nested plan seeks <relation> by <index>
	if grep -q "Seq Scan on \"\{0,1\}$3\"\{0,1\} " <<<"$2" || ! grep -q "Index.*Scan using \"\{0,1\}$4\"\{0,1\} on \"\{0,1\}$3\"\{0,1\} " <<<"$2"; then
		printf 'pg19-qti: %s does not seek %s by %s:\n%s\n' "$1" "$3" "$4" "$2" >&2
		exit 1
	fi
}
g="$here/golden/parent-derived"
if required "$g/shop.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install derived_parent "$g/shop.ddl.sql"
	run "$d" -c "INSERT INTO \"Shop\".\"Product\" VALUES ('Tea', 's1')" \
		-c "INSERT INTO \"Shop\".\"Review\" VALUES (now(), 'ann', 'good', 'Tea', 's1')"
	mention=$(write_of "$g" Mention); fan=$(write_of "$g" Fan)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	out=$(derived_call "$mention" "$(rows_of '{"ann"}' '{"s1"}')")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a reviewer'"'"'s mention was refused:\n%s\n' "$out" >&2; exit 1; }
	derived_seeks "Mention's probe of Reviewer" "$out" Review Review__pkey
	out=$(derived_call "$mention" "$(rows_of '{"bob","cat"}' '{"s1","s1"}')" || true)
	derived_refused "a mention of no reviewer" "$out" mentionReviewed '{"(bob,s1)","(cat,s1)"}'
	[ "$(run "$d" -c "SELECT author || '|' || sku FROM \"Shop\".\"Mention\" ORDER BY 1")" = "ann|s1" ] \
		|| { echo "pg19-qti: the refused mention left rows behind" >&2; exit 1; }
	out=$(derived_call "$fan" "$(rows_of '{"ann"}' '{"tea"}')")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a reviewer fan was refused:\n%s\n' "$out" >&2; exit 1; }
	derived_seeks "Fan's probe of Reviewer" "$out" Review Review__author__idx
	out=$(derived_call "$fan" "$(rows_of '{"dan"}' '{"tea"}')" || true)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	out=$(derived_call "$mention" "'{\"ann\"}', '{\"s1\"}'")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a reviewer'"'"'s mention was refused:\n%s\n' "$out" >&2; exit 1; }
	derived_seeks "Mention's probe of Reviewer" "$out" Review Review__pkey
	out=$(derived_call "$mention" "'{\"bob\",\"cat\"}', '{\"s1\",\"s1\"}'" || true)
	derived_refused "a mention of no reviewer" "$out" mentionReviewed '{"(bob,s1)","(cat,s1)"}'
	[ "$(run "$d" -c "SELECT author || '|' || sku FROM \"Shop\".\"Mention\" ORDER BY 1")" = "ann|s1" ] \
		|| { echo "pg19-qti: the refused mention left rows behind" >&2; exit 1; }
	out=$(derived_call "$fan" "'{\"ann\"}', '{\"tea\"}'")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a reviewer fan was refused:\n%s\n' "$out" >&2; exit 1; }
	derived_seeks "Fan's probe of Reviewer" "$out" Review Review__author__idx
	out=$(derived_call "$fan" "'{\"dan\"}', '{\"tea\"}'" || true)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	derived_refused "a fan of no review" "$out" fanReviews '{"(dan,tea)"}'
	echo "pg19-qti: set-wise checks into a derived parent admit valid writes and refuse violating ones, each probe seeking Review by its index"
	# The two sides' writers take no lock (lane DERIVED-SIDE-KEYED): no served write removes a derived parent's row
	# (lower-qti's refused case derived-leaver: ProbeDerivedRowsOtherwise), so a Review row a Mention probe sees stays,
	# Review's negative atom has no writer, and nothing cycles; each probe reads Review alone (a child table's arrivals
	# are the call's own rows). Statically, the Mention, Fan and Review write functions take no advisory lock; a write
	# that removes a parent row, once it compiles, gives them the check's key lock (ConstraintKey at the paired values)
	# and this law turns red with it.
	addReview=$(write_of "$g" Review)
	for rel in Mention Fan Review; do
		if grep "^CREATE FUNCTION \"__grizzle__Shop\".w__.*INSERT INTO \"Shop\".\"$rel\"" "$g/shop.ddl.sql" | grep -q pg_advisory; then
			printf 'pg19-qti: the %s write of parent-derived takes an advisory lock, though no served write removes a parent row\n' "$rel" >&2
			exit 1
		fi
	done
	# Dynamically, through served writes alone: session X calls the Review write for (fred, s1) and the Mention write
	# for (cat, s1) and holds its transaction open. Meanwhile one call takes Mention writes for (ann, s1) and (dan, s1),
	# a Fan write for cat and a Review write for (eve, s1) to its commit, under a 5 s lock_timeout: none waits on X.
	# A Mention write for (fred, s1), whose only parent is X's uncommitted row, is refused 23514 at once (it comes
	# before X in the serial order), never waiting. When X commits, no mention is an orphan.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	derived_call "$addReview" "$(rows_of '{"cat","dan"}' '{"fine","ok"}' '{"Tea","Tea"}' '{"s1","s1"}')" >/dev/null
=======
	derived_call "$addReview" "'{\"cat\",\"dan\"}', '{\"fine\",\"ok\"}', '{\"Tea\",\"Tea\"}', '{\"s1\",\"s1\"}'" >/dev/null
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	derived_call "$addReview" "$(rows_of '{"cat","dan"}' '{"fine","ok"}' '{"Tea","Tea"}' '{"s1","s1"}')" >/dev/null
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	derived_call "$addReview" "$(rows_of '{"cat","dan"}' '{"fine","ok"}' '{"Tea","Tea"}' '{"s1","s1"}')" >/dev/null
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	mname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$mention"); rname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$addReview")
	fname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$fan")
	as_principal="LOAD 'pg_plan_advice'; SET ROLE \"l__Shop__till\"; SET ROLE \"r__Shop__clerk\"; SET grizzle_r.claims = '{}';"
	race=$(mktemp -d)
	coproc X { psql -X -q -A -t -d "$d" -v VERBOSITY=verbose >"$race/X" 2>&1; }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	echo "BEGIN; $as_principal $addReview; $mention; EXECUTE $rname($(rows_of '{"fred"}' '{"new"}' '{"Tea"}' '{"s1"}')); EXECUTE $mname($(rows_of '{"cat"}' '{"s1"}')); SELECT 'X holds';" >&"${X[1]}"
=======
	echo "BEGIN; $as_principal $addReview; $mention; EXECUTE $rname('{\"fred\"}', '{\"new\"}', '{\"Tea\"}', '{\"s1\"}'); EXECUTE $mname('{\"cat\"}', '{\"s1\"}'); SELECT 'X holds';" >&"${X[1]}"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	echo "BEGIN; $as_principal $addReview; $mention; EXECUTE $rname($(rows_of '{"fred"}' '{"new"}' '{"Tea"}' '{"s1"}')); EXECUTE $mname($(rows_of '{"cat"}' '{"s1"}')); SELECT 'X holds';" >&"${X[1]}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	echo "BEGIN; $as_principal $addReview; $mention; EXECUTE $rname($(rows_of '{"fred"}' '{"new"}' '{"Tea"}' '{"s1"}')); EXECUTE $mname($(rows_of '{"cat"}' '{"s1"}')); SELECT 'X holds';" >&"${X[1]}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	for _ in $(seq 100); do grep -q "X holds" "$race/X" && break; sleep 0.1; done
	if ! grep -q "X holds" "$race/X"; then
		echo '\q' >&"${X[1]}"; wait
		printf 'pg19-qti: session X did not reach its end:\n%s\n' "$(cat "$race/X")" >&2; exit 1
	fi
	principal() { timeout 10 psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "SET lock_timeout = '5s'" -c "BEGIN" \
		-c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Shop__till"' -c 'SET ROLE "r__Shop__clerk"' -c "SET grizzle_r.claims = '{}'" "$@" 2>&1; }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	other=$(principal -c "$mention" -c "EXECUTE $mname($(rows_of '{"ann","dan"}' '{"s1","s1"}'))" -c "$fan" -c "EXECUTE $fname($(rows_of '{"cat"}' '{"club"}'))" \
		-c "$addReview" -c "EXECUTE $rname($(rows_of '{"eve"}' '{"fine"}' '{"Tea"}' '{"s1"}'))" -c "COMMIT" -c "SELECT 'Y done'") || true
	early=$(principal -c "$mention" -c "EXECUTE $mname($(rows_of '{"fred"}' '{"s1"}'))" -c "COMMIT") || true
=======
	other=$(principal -c "$mention" -c "EXECUTE $mname('{\"ann\",\"dan\"}', '{\"s1\",\"s1\"}')" -c "$fan" -c "EXECUTE $fname('{\"cat\"}', '{\"club\"}')" \
		-c "$addReview" -c "EXECUTE $rname('{\"eve\"}', '{\"fine\"}', '{\"Tea\"}', '{\"s1\"}')" -c "COMMIT" -c "SELECT 'Y done'") || true
	early=$(principal -c "$mention" -c "EXECUTE $mname('{\"fred\"}', '{\"s1\"}')" -c "COMMIT") || true
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	other=$(principal -c "$mention" -c "EXECUTE $mname($(rows_of '{"ann","dan"}' '{"s1","s1"}'))" -c "$fan" -c "EXECUTE $fname($(rows_of '{"cat"}' '{"club"}'))" \
		-c "$addReview" -c "EXECUTE $rname($(rows_of '{"eve"}' '{"fine"}' '{"Tea"}' '{"s1"}'))" -c "COMMIT" -c "SELECT 'Y done'") || true
	early=$(principal -c "$mention" -c "EXECUTE $mname($(rows_of '{"fred"}' '{"s1"}'))" -c "COMMIT") || true
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	other=$(principal -c "$mention" -c "EXECUTE $mname($(rows_of '{"ann","dan"}' '{"s1","s1"}'))" -c "$fan" -c "EXECUTE $fname($(rows_of '{"cat"}' '{"club"}'))" \
		-c "$addReview" -c "EXECUTE $rname($(rows_of '{"eve"}' '{"fine"}' '{"Tea"}' '{"s1"}'))" -c "COMMIT" -c "SELECT 'Y done'") || true
	early=$(principal -c "$mention" -c "EXECUTE $mname($(rows_of '{"fred"}' '{"s1"}'))" -c "COMMIT") || true
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	echo "COMMIT;" >&"${X[1]}"; echo '\q' >&"${X[1]}"
	wait
	grep -q "Y done" <<<"$other" || { printf 'pg19-qti: writers beside a held Mention and Review write waited or failed:\n%s\n' "$other" >&2; exit 1; }
	derived_refused "a mention of an uncommitted reviewer" "$early" mentionReviewed '{"(fred,s1)"}'
	grep -q "lock timeout\|55P03" <<<"$early" && { printf 'pg19-qti: the mention of an uncommitted reviewer waited:\n%s\n' "$early" >&2; exit 1; }
	[ "$(run "$d" -c "SELECT author FROM \"Shop\".\"Mention\" ORDER BY 1")" = "$(printf '%s\n' ann cat dan)" ] \
		|| { printf 'pg19-qti: the mentions did not all commit:\n%s\n%s\n' "$(cat "$race/X")" "$other" >&2; exit 1; }
	orphans=$(run "$d" -c "SELECT count(*) FROM \"Shop\".\"Mention\" AS m WHERE NOT EXISTS (SELECT 1 FROM \"Shop\".\"Review\" AS r WHERE r.sku = m.sku AND r.author = m.author)")
	[ "$orphans" = 0 ] || { printf 'pg19-qti: %s orphan mention(s) committed\n' "$orphans" >&2; exit 1; }
	rm -r "$race"
	echo "pg19-qti: the Mention, Fan and Review writes take no lock: writers beside a held Mention and Review write never wait, a mention of an uncommitted reviewer is refused at once, 0 orphans"
fi
g="$here/golden/child-derived"
if required "$g/shop.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install derived_child "$g/shop.ddl.sql"
	run "$d" -c "INSERT INTO \"Shop\".\"Product\" VALUES ('Tea', 's1')"
	review=$(write_of "$g" Review)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	out=$(derived_call "$review" "$(rows_of '{"ann"}' '{"good"}' '{"Tea"}' '{"s1"}')")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a review of a product was refused:\n%s\n' "$out" >&2; exit 1; }
	derived_seeks "Reviewer's probe of Product" "$out" Product Product__pkey
	out=$(derived_call "$review" "$(rows_of '{"bob","cat"}' '{"x","y"}' '{"Tea","Cake"}' '{"s1","s9"}')" || true)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	out=$(derived_call "$review" "'{\"ann\"}', '{\"good\"}', '{\"Tea\"}', '{\"s1\"}'")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a review of a product was refused:\n%s\n' "$out" >&2; exit 1; }
	derived_seeks "Reviewer's probe of Product" "$out" Product Product__pkey
	out=$(derived_call "$review" "'{\"bob\",\"cat\"}', '{\"x\",\"y\"}', '{\"Tea\",\"Cake\"}', '{\"s1\",\"s9\"}'" || true)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	derived_refused "a review of no product" "$out" reviewerProduct '{"(cat,s9)"}'
	[ "$(run "$d" -c "SELECT author FROM \"Shop\".\"Review\" ORDER BY 1")" = "ann" ] \
		|| { echo "pg19-qti: the refused review left rows behind" >&2; exit 1; }
	echo "pg19-qti: a set-wise check out of a derived child refuses a write whose added reviewer has no product, seeking Product by its key"
fi
# An inclusion into a constant parent (fixture constant-parent.desc: Tag[kind, colour] ⊆ KindColour[kind, colour],
# KindColour a VALUES list) is Tag's own CHECK, its members known at compile time: no probe. The write refuses a pair
# no row of the list holds, 23514 under the inclusion's name with the row's key in DETAIL, before inserting it; the
# table's CHECK refuses the same pair from any other writer.
g="$here/golden/constant-parent"
if required "$g/shop.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install constant_parent "$g/shop.ddl.sql"
	tag=$(write_of "$g" Tag)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	out=$(derived_call "$tag" "$(rows_of '{"red","blue"}' '{"fruit","berry"}' '{"s1","s2"}')")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: tags the list holds were refused:\n%s\n' "$out" >&2; exit 1; }
	grep -q "NOT EXISTS" <<<"$out" && { printf 'pg19-qti: the constant parent was probed:\n%s\n' "$out" >&2; exit 1; }
	out=$(derived_call "$tag" "$(rows_of '{"red"}' '{"berry"}' '{"s3"}')" || true)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	out=$(derived_call "$tag" "'{\"red\",\"blue\"}', '{\"fruit\",\"berry\"}', '{\"s1\",\"s2\"}'")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: tags the list holds were refused:\n%s\n' "$out" >&2; exit 1; }
	grep -q "NOT EXISTS" <<<"$out" && { printf 'pg19-qti: the constant parent was probed:\n%s\n' "$out" >&2; exit 1; }
	out=$(derived_call "$tag" "'{\"red\"}', '{\"berry\"}', '{\"s3\"}'" || true)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	derived_refused "a tag the list does not hold" "$out" tagColour '{"(berry,s3)"}'
	[ "$(run "$d" -c "SELECT sku FROM \"Shop\".\"Tag\" ORDER BY 1")" = "$(printf '%s\n' s1 s2)" ] \
		|| { echo "pg19-qti: the refused tag left rows behind" >&2; exit 1; }
	direct=$(run "$d" -c "INSERT INTO \"Shop\".\"Tag\" VALUES ('red', 'berry', 's4')" 2>&1 || true)
	grep -q 'tagColour' <<<"$direct" || { printf 'pg19-qti: the CHECK did not refuse a direct write:\n%s\n' "$direct" >&2; exit 1; }
	echo "pg19-qti: an inclusion into a VALUES list is the child's CHECK: valid tags accepted, others refused, no probe"
fi
# One owner of several families (fixture current-counts.desc, R4-ICE): the loader inserts members of the families Subject
# and Pull own, so its writer reads and advances each owner through every family it appends to. Each of its append
# policies is one per table (two of one name on one table fail 42710): the DDL installs whole.
g="$here/golden/current-counts"
if required "$g/checks.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install current_counts "$g/checks.ddl.sql"
	dup=$(run "$d" -c "SELECT c.relname || ' ' || p.polname FROM pg_catalog.pg_policy p JOIN pg_catalog.pg_class c ON c.oid = p.polrelid GROUP BY 1 HAVING count(*) > 1")
	[ -z "$dup" ] || { printf 'pg19-qti: current-counts states a policy twice on one table:\n%s\n' "$dup" >&2; exit 1; }
	echo "pg19-qti: current-counts installs whole, each append policy once on each table its families reach"
fi
# QTI's gapless-sequence laws (lane QTI-E1; fixture gapless.desc): Version[doc, pred(number)] ⊆ Version[doc, number],
# so every version above 0 holds its predecessor and a document's versions have no gap. Version is insert-only, so the
# law is one probe at commit: each arriving version above 0 seeks its predecessor in Version's key, one seek per row
# (the bound: O(k log n) for a write of k rows), never a scan. A family written whole in one call is accepted whatever
# its order; appending n + 1 onto a stored n is accepted; appending n + 2 with n + 1 absent is refused whole, 23514
# under the law's name with exactly that row's key in DETAIL; a version 0 seeks nothing. A delete of a version is no
# program a schema can state: Version is insert-only. A parent side's predecessor, Head[doc, at] ⊆ Version[doc,
# pred(number)] (a head names a version with a successor), seeks Version at at + 1: a head at 2 of a document holding
# version 3 is accepted, a head at 0 of one holding no version 1 is refused naming its key.
g="$here/golden/gapless"
if required "$g/docs.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install gapless "$g/docs.ddl.sql"
	# each write's PREPARE line, found by its program's statement name (programs.json), never by its call's spelling
	wn=$(jq -r '.addVersions[0]' "$g/docs.programs.json"); w=$(grep "PREPARE $wn[ (]" "$g/docs.statements.sql")
	# gap_call <args>: addVersions as its login's principal, each nested statement's plan
	# logged by auto_explain (loaded by the superuser before the role changes), then its transaction's seeks and scans
	gap_call() {
		psql -X -q -A -t -F ' ' -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c "LOAD 'auto_explain'" \
			-c "SET auto_explain.log_min_duration = 0" -c "SET auto_explain.log_nested_statements = on" -c "SET client_min_messages = log" \
			-c 'SET ROLE "l__Docs__editor_app"' -c 'SET ROLE "r__Docs__editor"' -c "SET grizzle_r.claims = '{}'" -c "$w" \
			-c BEGIN -c "EXECUTE $wn($1)" -c "SET client_min_messages = warning" \
			-c "SELECT 'seeks', pg_stat_get_xact_numscans('\"Docs\".\"Version__pkey\"'::regclass)" \
			-c "SELECT 'scans', coalesce(sum(seq_scan), 0) FROM pg_stat_xact_user_tables WHERE schemaname = 'Docs'" -c COMMIT 2>&1
	}
	hn=$(jq -r '.addHeads[0]' "$g/docs.programs.json"); heads=$(grep "PREPARE $hn[ (]" "$g/docs.statements.sql")
	head_call() {
		psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Docs__editor_app"' \
			-c 'SET ROLE "r__Docs__editor"' -c "SET grizzle_r.claims = '{}'" -c "$heads" -c "EXECUTE $hn($1)" 2>&1
	}
	versions() { run "$d" -c "SELECT doc || number FROM \"Docs\".\"Version\" ORDER BY doc, number" | paste -sd' '; }
	# accepted <what> <out> <rows>: no error, the probe's plan seeks Version__pkey and scans nothing, at most 2 seeks a row
	# (the insert's arbiter, the probe's predecessor)
	accepted() {
		local seeks
		seeks=$(sed -n 's/^seeks \([0-9]*\)$/\1/p' <<<"$2")
		if grep -q "ERROR" <<<"$2" || ! grep -q '^scans 0$' <<<"$2" || grep -q "Seq Scan" <<<"$2" \
			|| ! grep -q 'Index.*Scan using "\{0,1\}Version__pkey"\{0,1\} on "\{0,1\}Version"\{0,1\} ' <<<"$2" \
			|| [ -z "$seeks" ] || [ "$seeks" -gt $((2 * $3)) ]; then
			printf 'pg19-qti: %s was not accepted by %s keyed seeks of Version__pkey, no scan (seeks %s):\n%s\n' "$1" $((2 * $3)) "${seeks:-none}" "$2" >&2
			exit 1
		fi
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	out=$(gap_call "$(rows_of '{"a","b","a","a"}' '{2,0,0,1}')")
	accepted "a whole family in one call, out of order" "$out" 4
	[ "$(versions)" = "a0 a1 a2 b0" ] || { printf 'pg19-qti: the family wrote %s\n' "$(versions)" >&2; exit 1; }
	out=$(gap_call "$(rows_of '{"a"}' '{3}')")
	accepted "appending version 3 onto a stored 2" "$out" 1
	out=$(gap_call "$(rows_of '{"b","a"}' '{1,5}')" || true)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	out=$(gap_call "'{\"a\",\"b\",\"a\",\"a\"}', '{2,0,0,1}'")
	accepted "a whole family in one call, out of order" "$out" 4
	[ "$(versions)" = "a0 a1 a2 b0" ] || { printf 'pg19-qti: the family wrote %s\n' "$(versions)" >&2; exit 1; }
	out=$(gap_call "'{\"a\"}', '{3}'")
	accepted "appending version 3 onto a stored 2" "$out" 1
	out=$(gap_call "'{\"b\",\"a\"}', '{1,5}'" || true)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if ! grep -q "ERROR:  23514:" <<<"$out" || ! grep -q "CONSTRAINT NAME:  versionsGapless\$" <<<"$out" || ! grep -qF 'DETAIL:  {"(a,5)"}' <<<"$out"; then
		printf 'pg19-qti: appending version 5 with 4 absent was not refused 23514 versionsGapless naming (a,5):\n%s\n' "$out" >&2
		exit 1
	fi
	[ "$(versions)" = "a0 a1 a2 a3 b0" ] || { printf 'pg19-qti: the refused gap left %s\n' "$(versions)" >&2; exit 1; }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	out=$(head_call "$(rows_of '{2}' '{"a"}')")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a head at 2 of a document holding version 3 was refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(head_call "$(rows_of '{0}' '{"b"}')" || true)
=======
	out=$(head_call "'{2}', '{\"a\"}'")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a head at 2 of a document holding version 3 was refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(head_call "'{0}', '{\"b\"}'" || true)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	out=$(head_call "$(rows_of '{2}' '{"a"}')")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a head at 2 of a document holding version 3 was refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(head_call "$(rows_of '{0}' '{"b"}')" || true)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	out=$(head_call "$(rows_of '{2}' '{"a"}')")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a head at 2 of a document holding version 3 was refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(head_call "$(rows_of '{0}' '{"b"}')" || true)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if ! grep -q "ERROR:  23514:" <<<"$out" || ! grep -q "CONSTRAINT NAME:  headHasNext\$" <<<"$out" || ! grep -qF 'DETAIL:  {(b)}' <<<"$out"; then
		printf 'pg19-qti: a head at 0 of a document holding no version 1 was not refused 23514 headHasNext naming (b):\n%s\n' "$out" >&2
		exit 1
	fi
	# k versions of a new document in one call: 2k seeks at most, whatever k is
	k=64
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	out=$(gap_call "$(rows_of "{$(printf '"c",%.0s' $(seq $k) | sed 's/,$//')}" "{$(seq -s, 0 $((k - 1)))}")")
	accepted "$k versions of one document in one call" "$out" $k
	echo "pg19-qti: gapless versions: a family in one call, an append onto its predecessor and $k versions at once are accepted, each probe seeking Version__pkey ($(sed -n 's/^seeks //p' <<<"$out") seeks for $k rows, no scan); a gap is refused whole under versionsGapless naming its row; a head seeks its successor, refused under headHasNext where none is stored"
fi
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 080817ee0e3bf3f1e1ca70d78158793a4d4a0ff3:.jjconflict-side-0/compiler/lower/test/pg19-qti.sh
=======
=======
	out=$(gap_call "'{$(printf '"c",%.0s' $(seq $k) | sed 's/,$//')}', '{$(seq -s, 0 $((k - 1)))}'")
	accepted "$k versions of one document in one call" "$out" $k
	echo "pg19-qti: gapless versions: a family in one call, an append onto its predecessor and $k versions at once are accepted, each probe seeking Version__pkey ($(sed -n 's/^seeks //p' <<<"$out") seeks for $k rows, no scan); a gap is refused whole under versionsGapless naming its row; a head seeks its successor, refused under headHasNext where none is stored"
fi
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# A dense sequence its caller writes (lane DENSE-SEQ; fixture dense-sequence.desc, metis analytics' refresh-inputs
# revisions and snapshot publications): each relation is keyed by its number alone, so no number is held twice, and the
# relation's own set-wise inclusion R[pred(n)] ⊆ R[n] holds each number above 0 with its predecessor, so the numbers
# are exactly 0 .. k - 1. Both relations are insert-only, so the law is one probe at commit: each arriving number above 0
# seeks its predecessor in the relation's key, one seek per row (the bound: O(k log n) for a write of k rows), never a
# scan. A first batch 0..2 out of order is accepted; appending 3 is accepted; appending 5 with 4 absent is refused whole,
# 23514 under the dense sequence's name, DETAIL naming 5; a first number other than 0 is refused; a number twice is
# refused 23505 by the key; 64 numbers in one call take at most three seeks of the key a row (the arbiter's, the
# replay probe's of a stored row that differs, the predecessor's).
g="$here/golden/dense-sequence"
if required "$g/ledger.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install dense_sequence "$g/ledger.ddl.sql"
	pn=$(jq -r '.publish[0]' "$g/ledger.programs.json"); pw=$(grep "PREPARE $pn[ (]" "$g/ledger.statements.sql")
	rn=$(jq -r '.appendRevisions[0]' "$g/ledger.programs.json"); rw=$(grep "PREPARE $rn[ (]" "$g/ledger.statements.sql")
	# dense_call <relation> <statement name> <PREPARE line> <args>: the write as its login's principal, each nested
	# statement's plan logged by auto_explain, then its transaction's seeks of the relation's key and scans
	dense_call() {
		psql -X -q -A -t -F ' ' -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c "LOAD 'auto_explain'" \
			-c "SET auto_explain.log_min_duration = 0" -c "SET auto_explain.log_nested_statements = on" -c "SET client_min_messages = log" \
			-c 'SET ROLE "l__Ledger__writer_app"' -c 'SET ROLE "r__Ledger__writer"' -c "SET grizzle_r.claims = '{}'" -c "$3" \
			-c BEGIN -c "EXECUTE $2($4)" -c "SET client_min_messages = warning" \
			-c "SELECT 'seeks', pg_stat_get_xact_numscans('\"Ledger\".\"$1__pkey\"'::regclass)" \
			-c "SELECT 'scans', coalesce(sum(seq_scan), 0) FROM pg_stat_xact_user_tables WHERE schemaname = 'Ledger'" -c COMMIT 2>&1
	}
	numbers() { run "$d" -c "SELECT $2 FROM \"Ledger\".\"$1\" ORDER BY $2" | paste -sd' '; }
	# dense_accepted <relation> <what> <out> <rows>: no error, the probe's plan seeks the relation's key and nothing is
	# scanned, at most 3 seeks a row
	dense_accepted() {
		local seeks
		seeks=$(sed -n 's/^seeks \([0-9]*\)$/\1/p' <<<"$3")
		if grep -q "ERROR" <<<"$3" || ! grep -q '^scans 0$' <<<"$3" || grep -q "Seq Scan" <<<"$3" \
			|| ! grep -q "Index.*Scan using \"\{0,1\}$1__pkey\"\{0,1\} on \"\{0,1\}$1\"\{0,1\} " <<<"$3" \
			|| [ -z "$seeks" ] || [ "$seeks" -gt $((3 * $4)) ]; then
			printf 'pg19-qti: %s was not accepted by %s keyed seeks of %s__pkey, no scan (seeks %s):\n%s\n' "$2" $((3 * $4)) "$1" "${seeks:-none}" "$3" >&2
			exit 1
		fi
	}
	# dense_refused <what> <out> <sqlstate> <constraint> <detail>
	dense_refused() {
		if ! grep -q "ERROR:  $3:" <<<"$2" || ! grep -q "CONSTRAINT NAME:  $4\$" <<<"$2" || ! grep -qF "DETAIL:  $5" <<<"$2"; then
			printf 'pg19-qti: %s was not refused %s %s naming %s:\n%s\n' "$1" "$3" "$4" "$5" "$2" >&2
			exit 1
		fi
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	out=$(dense_call Published "$pn" "$pw" "$(rows_of '{2,0,1}' '{"c","a","b"}')")
	dense_accepted Published "publications 0..2 in one call, out of order" "$out" 3
	out=$(dense_call Published "$pn" "$pw" "$(rows_of '{3}' '{"d"}')")
	dense_accepted Published "publication 3 onto a stored 2" "$out" 1
	out=$(dense_call Published "$pn" "$pw" "$(rows_of '{5}' '{"f"}')" || true)
	dense_refused "publication 5 with 4 absent" "$out" 23514 Published_publication_dense '{(5)}'
	out=$(dense_call Published "$pn" "$pw" "$(rows_of '{3}' '{"e"}')" || true)
	dense_refused "publication 3 twice" "$out" 23505 Published__pkey '{(3)}'
	[ "$(numbers Published publication)" = "0 1 2 3" ] || { printf 'pg19-qti: the refused publications left %s\n' "$(numbers Published publication)" >&2; exit 1; }
	# a Change travels as its int2 code (0, 1, 2), as the generated module encodes it
	out=$(dense_call Revision "$rn" "$rw" "$(rows_of '{0}' '{1}')" || true)
	dense_refused "a first revision 1 with no 0" "$out" 23514 Revision_revision_dense '{(1)}'
	k=64
	out=$(dense_call Revision "$rn" "$rw" "$(rows_of "{$(printf '1,%.0s' $(seq $k) | sed 's/,$//')}" "{$(seq -s, $((k - 1)) -1 0)}")")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	out=$(dense_call Published "$pn" "$pw" "'{2,0,1}', '{\"c\",\"a\",\"b\"}'")
	dense_accepted Published "publications 0..2 in one call, out of order" "$out" 3
	out=$(dense_call Published "$pn" "$pw" "'{3}', '{\"d\"}'")
	dense_accepted Published "publication 3 onto a stored 2" "$out" 1
	out=$(dense_call Published "$pn" "$pw" "'{5}', '{\"f\"}'" || true)
	dense_refused "publication 5 with 4 absent" "$out" 23514 Published_publication_dense '{(5)}'
	out=$(dense_call Published "$pn" "$pw" "'{3}', '{\"e\"}'" || true)
	dense_refused "publication 3 twice" "$out" 23505 Published__pkey '{(3)}'
	[ "$(numbers Published publication)" = "0 1 2 3" ] || { printf 'pg19-qti: the refused publications left %s\n' "$(numbers Published publication)" >&2; exit 1; }
	# a Change travels as its int2 code (0, 1, 2), as the generated module encodes it
	out=$(dense_call Revision "$rn" "$rw" "'{0}', '{1}'" || true)
	dense_refused "a first revision 1 with no 0" "$out" 23514 Revision_revision_dense '{(1)}'
	k=64
	out=$(dense_call Revision "$rn" "$rw" "'{$(printf '1,%.0s' $(seq $k) | sed 's/,$//')}', '{$(seq -s, $((k - 1)) -1 0)}'")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	dense_accepted Revision "$k revisions in one call, descending" "$out" $k
	[ "$(numbers Revision revision)" = "$(seq -s' ' 0 $((k - 1)))" ] || { printf 'pg19-qti: the revisions wrote %s\n' "$(numbers Revision revision)" >&2; exit 1; }
	echo "pg19-qti: caller-written dense sequences: numbers in one call out of order, an append onto the greatest and $k at once are accepted, each probe seeking its relation's key ($(sed -n 's/^seeks //p' <<<"$out") seeks for $k rows, no scan); a gap and a first number past 0 are refused whole under the sequence's name, a number twice under the key"
fi
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 2704090b39281813e613957ec388bf65ccd99f35:compiler/lower/test/pg19-qti.sh
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# A hierarchy (lane HIERARCHY; fixture hierarchy.desc, metis Blueprint's Outline_tree over Outline): one name on
# Outline, Outline__Outline_tree__key, for its row law's CHECK (a root at start 0, every other row after its parent, so no
# cycle is writable), its slots' partial unique index (release, framework, parent, at) over the rows past start 0, and
# its two commit-time probes, each arriving member's parent sought in Outline's key and its position above 0's
# predecessor sibling in the slots' key; each parent's children count advanced past its greatest new position after the
# insert. The bound: a write of k rows is O(k log n), a few keyed seeks a row, never a scan. A tree in one call, out of
# order, is accepted with its counts; a child appended later advances its parent; a cycle, a dangling parent, a gap and
# a slot twice are refused whole under the hierarchy's name; 64 children in one call take at most five seeks a row.
g="$here/golden/hierarchy"
if required "$g/standards.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install hierarchy "$g/standards.ddl.sql"
	hn=$(jq -r '.loadOutline[0]' "$g/standards.programs.json"); hw=$(grep "PREPARE $hn[ (]" "$g/standards.statements.sql")
	f=00000000-0000-4000-8000-000000000001
	u() { printf '00000000-0000-4000-8000-%012d' "$1"; }
	# tree_call <rows>: the write of rows "start parent at standard end" under framework `f` as its login's principal,
	# each nested statement's plan logged by auto_explain, then its transaction's seeks of Outline's two indexes and its scans
	tree_call() {
		local starts="" parents="" ats="" ends="" standards="" frames="" releases="" s p a st e
		while read -r s p a st e; do
			starts+="$s,"; parents+="$p,"; ats+="$a,"; ends+="$e,"; standards+="\"$(u "$st")\","; frames+="\"$1\","; releases+="0,"
		done <<<"$2"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
		psql -X -q -A -t -F ' ' -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c "LOAD 'auto_explain'" \
			-c "SET auto_explain.log_min_duration = 0" -c "SET auto_explain.log_nested_statements = on" -c "SET client_min_messages = log" \
			-c 'SET ROLE "l__Standards__standards_loader_app"' -c 'SET ROLE "r__Standards__standardsLoader"' -c "SET grizzle_r.claims = '{}'" -c "$hw" \
			-c BEGIN -c "EXECUTE $hn('{${ats%,}}', '{${ends%,}}', '{${frames%,}}', '{${parents%,}}', '{${releases%,}}', '{${standards%,}}', '{${starts%,}}')" \
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		local rows
		rows=$(rows_of "{${ats%,}}" "{${ends%,}}" "{${frames%,}}" "{${parents%,}}" "{${releases%,}}" "{${standards%,}}" "{${starts%,}}") || return 1
		psql -X -q -A -t -F ' ' -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c "LOAD 'auto_explain'" \
			-c "SET auto_explain.log_min_duration = 0" -c "SET auto_explain.log_nested_statements = on" -c "SET client_min_messages = log" \
			-c 'SET ROLE "l__Standards__standards_loader_app"' -c 'SET ROLE "r__Standards__standardsLoader"' -c "SET grizzle_r.claims = '{}'" -c "$hw" \
			-c BEGIN -c "EXECUTE $hn($rows)" \
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			-c "SET client_min_messages = warning" \
			-c "SELECT 'seeks', pg_stat_get_xact_numscans('\"Standards\".\"Outline__pkey\"'::regclass) + pg_stat_get_xact_numscans('\"Standards\".\"Outline__Outline_tree__key\"'::regclass)" \
			-c "SELECT 'scans', coalesce(sum(seq_scan), 0) FROM pg_stat_xact_user_tables WHERE schemaname = 'Standards'" -c COMMIT 2>&1
	}
	counts() { run "$d" -c "SELECT start || ':' || children FROM \"Standards\".\"Outline\" WHERE framework = '$1' ORDER BY start" | paste -sd' '; }
	# tree_accepted <what> <out> <rows>: no error, no scan, no sequential scan in any plan, at most 5 seeks a row
	tree_accepted() {
		local seeks
		seeks=$(sed -n 's/^seeks \([0-9]*\)$/\1/p' <<<"$2")
		if grep -q "ERROR" <<<"$2" || ! grep -q '^scans 0$' <<<"$2" || grep -q "Seq Scan" <<<"$2" \
			|| [ -z "$seeks" ] || [ "$seeks" -gt $((5 * $3)) ]; then
			printf 'pg19-qti: %s was not accepted by %s keyed seeks of Outline, no scan (seeks %s):\n%s\n' "$1" $((5 * $3)) "${seeks:-none}" "$2" >&2
			exit 1
		fi
	}
	# tree_refused <what> <out> <sqlstate>: refused whole under the hierarchy's one name
	tree_refused() {
		if ! grep -q "ERROR:  $3:" <<<"$2" || ! grep -q 'CONSTRAINT NAME:  Outline__Outline_tree__key$' <<<"$2"; then
			printf 'pg19-qti: %s was not refused %s under Outline__Outline_tree__key:\n%s\n' "$1" "$3" "$2" >&2
			exit 1
		fi
	}
	out=$(tree_call "$f" "$(printf '%s\n' "3 1 1 13 4" "0 0 0 1 5" "4 0 1 14 5" "2 1 0 12 3" "1 0 0 11 4")")
	tree_accepted "a tree of five rows in one call, out of order" "$out" 5
	[ "$(counts "$f")" = "0:2 1:2 2:0 3:0 4:0" ] || { printf 'pg19-qti: the tree counted %s\n' "$(counts "$f")" >&2; exit 1; }
	out=$(tree_call "$f" "5 4 0 15 6")
	tree_accepted "a child appended to a stored leaf" "$out" 1
	[ "$(counts "$f")" = "0:2 1:2 2:0 3:0 4:1 5:0" ] || { printf 'pg19-qti: the append counted %s\n' "$(counts "$f")" >&2; exit 1; }
	out=$(tree_call "$f" "$(printf '%s\n' "6 7 0 16 7" "7 6 0 17 8")" || true)
	tree_refused "a cycle of two rows" "$out" 23514
	out=$(tree_call "$(u 99)" "2 1 0 21 3" || true)
	tree_refused "a row whose parent no row holds" "$out" 23514
	out=$(tree_call "$f" "6 1 3 16 7" || true)
	tree_refused "a third child of a parent at position 3, 2 absent" "$out" 23514
	out=$(tree_call "$f" "6 4 0 16 7" || true)
	tree_refused "a second child of a parent at position 0" "$out" 23505
	[ "$(counts "$f")" = "0:2 1:2 2:0 3:0 4:1 5:0" ] || { printf 'pg19-qti: the refused writes left %s\n' "$(counts "$f")" >&2; exit 1; }
	k=64
	h=$(u 98)
	out=$(tree_call "$h" "$(echo "0 0 0 98 $((k + 1))"; for i in $(seq 1 $k); do echo "$i 0 $((i - 1)) $((100 + i)) $((i + 1))"; done)")
	tree_accepted "a root and its $k children in one call" "$out" $((k + 1))
	[ "$(counts "$h" | cut -d' ' -f1)" = "0:$k" ] || { printf 'pg19-qti: the wide tree counted %s\n' "$(counts "$h" | cut -d' ' -f1)" >&2; exit 1; }
	echo "pg19-qti: a hierarchy: a tree in one call out of order, an append onto a stored leaf and $k children at once are accepted with their counts, each probe keyed ($(sed -n 's/^seeks //p' <<<"$out") seeks for $((k + 1)) rows, no scan); a cycle, a dangling parent, a gap and a slot twice are refused whole under Outline__Outline_tree__key"
fi
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# Stated-equals-stored count laws (lane QTI-E1, qti-pie checks' closed-pull and sealed-subject laws; fixture
# counts.desc): Pull's `tests` and Subject's `runsHeld` are counted families' accumulators (g.counted), kept by the writes
# that insert PullTest and Ran, one keyed update of each owner a write appends under. PullDone[store, source, tests] ⊆
# Pull[store, source, tests] holds a close to its pull's count; Subject[digest, ran] ⊆ Subject[digest, runsHeld] seals a
# subject's stated runs. The parent's paired accumulator moves with each append, so each law is probed both ways: a close
# (or a subject) arriving locks its parent row by key as an append does, then seeks it by its pair; an append's
# advanced owners' children are sought by the owner's key, then the parent again. Each is a keyed seek per row or per
# advanced owner, never a count: a close that miscounts, a page after its pull's close and a run after its subject are
# each refused whole, 23514 under the law's name, the child's key in DETAIL.
g="$here/golden/counts"
if required "$g/pulls.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install counts "$g/pulls.ddl.sql"
	# the PREPARE line of the write function inserting into <relation> (and not into <other>, where two do)
	count_write() {
		local fn
		for fn in $(grep "^CREATE FUNCTION \"__grizzle__Pulls\".w__.*INSERT INTO \"Pulls\".\"$1\"" "$g/pulls.ddl.sql" | sed -n 's/^CREATE FUNCTION "__grizzle__Pulls".\(w__[a-z0-9]*\)(.*/\1/p'); do
			if [ -z "${2:-}" ] || ! grep "^CREATE FUNCTION \"__grizzle__Pulls\".$fn(" "$g/pulls.ddl.sql" | grep -q "INSERT INTO \"Pulls\".\"$2\""; then
				grep "$fn(" "$g/pulls.statements.sql"
			fi
		done
	}
	count_call() { # count_call <write PREPARE line> <args>
		local name
		name=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$1")
		psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c "LOAD 'auto_explain'" \
			-c "SET auto_explain.log_min_duration = 0" -c "SET auto_explain.log_nested_statements = on" -c "SET client_min_messages = log" \
			-c 'SET ROLE "l__Pulls__loader_app"' -c 'SET ROLE "r__Pulls__loader"' -c "SET grizzle_r.claims = '{}'" -c "$1" -c "EXECUTE $name($2)" 2>&1
	}
	count_refused() { # count_refused <what> <out> <constraint> <detail>
		if ! grep -q "ERROR:  23514:" <<<"$2" || ! grep -q "CONSTRAINT NAME:  $3\$" <<<"$2" || ! grep -qF "DETAIL:  $4" <<<"$2"; then
			printf 'pg19-qti: %s was not refused 23514 %s with DETAIL %s:\n%s\n' "$1" "$3" "$4" "$2" >&2
			exit 1
		fi
	}
	count_accepted() { # count_accepted <what> <out>: no error, and no statement of the call scans a table
		if grep -q "ERROR" <<<"$2" || grep -q "Seq Scan" <<<"$2"; then
			printf 'pg19-qti: %s was not accepted without a scan:\n%s\n' "$1" "$2" >&2
			exit 1
		fi
	}
	open=$(count_write Pull); tests=$(count_write PullTest); close=$(count_write PullDone)
	subjects=$(count_write Subject); runs=$(count_write Ran Subject)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	count_accepted "two pulls opened" "$(count_call "$open" "$(rows_of '{1,2}' '{"s","s"}')")"
	count_accepted "three tests of pull 1" "$(count_call "$tests" "$(rows_of '{1,1,1}' '{"s","s","s"}' '{"a","b","c"}')")"
	[ "$(run "$d" -c "SELECT tests FROM \"Pulls\".\"Pull\" ORDER BY source" | paste -sd' ')" = "3 0" ] \
		|| { echo "pg19-qti: the pulls do not hold their tests' counts" >&2; exit 1; }
	out=$(count_call "$close" "$(rows_of '{1}' '{"s"}' '{3}')")
	count_accepted "pull 1 closed at its 3 tests" "$out"
	grep -q 'Index.*Scan using "\{0,1\}Pull__pkey"\{0,1\} on "\{0,1\}Pull"\{0,1\} ' <<<"$out" \
		|| { printf 'pg19-qti: the close does not seek Pull by its key:\n%s\n' "$out" >&2; exit 1; }
	count_refused "pull 2 closed at 1 test it does not hold" "$(count_call "$close" "$(rows_of '{2}' '{"s"}' '{1}')" || true)" doneHeld '{"(2,s)"}'
	out=$(count_call "$tests" "$(rows_of '{1}' '{"s"}' '{"d"}')" || true)
	count_refused "a test of pull 1 after its close" "$out" doneHeld '{"(1,s)"}'
	[ "$(run "$d" -c "SELECT count(*) FROM \"Pulls\".\"PullTest\"")" = 3 ] && [ "$(run "$d" -c "SELECT tests FROM \"Pulls\".\"Pull\" WHERE source = 1")" = 3 ] \
		|| { echo "pg19-qti: the refused late test left rows behind" >&2; exit 1; }
	count_accepted "a subject stating its 2 runs, with them" "$(count_call "$subjects" "$(rows_of '{"c1","c2"}' '{"x","x"}'), $(rows_of '{"x"}' '{2}')")"
	count_refused "a subject stating 1 run, with 2" "$(count_call "$subjects" "$(rows_of '{"c1","c2"}' '{"y","y"}'), $(rows_of '{"y"}' '{1}')" || true)" ranHeld '{(y)}'
	out=$(count_call "$runs" "$(rows_of '{"c3"}' '{"x"}')" || true)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	count_accepted "two pulls opened" "$(count_call "$open" "'{1,2}', '{\"s\",\"s\"}'")"
	count_accepted "three tests of pull 1" "$(count_call "$tests" "'{1,1,1}', '{\"s\",\"s\",\"s\"}', '{\"a\",\"b\",\"c\"}'")"
	[ "$(run "$d" -c "SELECT tests FROM \"Pulls\".\"Pull\" ORDER BY source" | paste -sd' ')" = "3 0" ] \
		|| { echo "pg19-qti: the pulls do not hold their tests' counts" >&2; exit 1; }
	out=$(count_call "$close" "'{1}', '{\"s\"}', '{3}'")
	count_accepted "pull 1 closed at its 3 tests" "$out"
	grep -q 'Index.*Scan using "\{0,1\}Pull__pkey"\{0,1\} on "\{0,1\}Pull"\{0,1\} ' <<<"$out" \
		|| { printf 'pg19-qti: the close does not seek Pull by its key:\n%s\n' "$out" >&2; exit 1; }
	count_refused "pull 2 closed at 1 test it does not hold" "$(count_call "$close" "'{2}', '{\"s\"}', '{1}'" || true)" doneHeld '{"(2,s)"}'
	out=$(count_call "$tests" "'{1}', '{\"s\"}', '{\"d\"}'" || true)
	count_refused "a test of pull 1 after its close" "$out" doneHeld '{"(1,s)"}'
	[ "$(run "$d" -c "SELECT count(*) FROM \"Pulls\".\"PullTest\"")" = 3 ] && [ "$(run "$d" -c "SELECT tests FROM \"Pulls\".\"Pull\" WHERE source = 1")" = 3 ] \
		|| { echo "pg19-qti: the refused late test left rows behind" >&2; exit 1; }
	count_accepted "a subject stating its 2 runs, with them" "$(count_call "$subjects" "'{\"c1\",\"c2\"}', '{\"x\",\"x\"}', '{\"x\"}', '{2}'")"
	count_refused "a subject stating 1 run, with 2" "$(count_call "$subjects" "'{\"c1\",\"c2\"}', '{\"y\",\"y\"}', '{\"y\"}', '{1}'" || true)" ranHeld '{(y)}'
	out=$(count_call "$runs" "'{\"c3\"}', '{\"x\"}'" || true)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	count_refused "a run of a sealed subject" "$out" ranHeld '{(x)}'
	grep -q 'Index.*Scan using "\{0,1\}Subject__pkey"\{0,1\} on "\{0,1\}Subject"\{0,1\} ' <<<"$out" \
		|| { printf 'pg19-qti: the late run does not seek Subject by its key:\n%s\n' "$out" >&2; exit 1; }
	echo "pg19-qti: stated-equals-stored counts: a close at its pull's count and a subject with its stated runs are accepted; a miscounted close, a page after its close and a run after its subject are refused whole, each probe a keyed seek"
fi
# Two served writes racing in two sessions (lane MUTABLE-CYCLE): `hold` calls a write in session X and holds its
# transaction open; `against` calls another write in session Y to its commit, under a 10 s lock_timeout, while X holds;
# `release` commits X. Y's output is in $race/Y, X's in $race/X, and $race/waited holds the wait event Y waited on,
# where it waited (pg_stat_activity), read while X held.
race_principal=()
race_db=
race_hold() { # race_hold <PREPARE line> <args>
	local name
	name=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$1")
	race=$(mktemp -d)
	coproc X { psql -X -q -A -t -d "$race_db" -v VERBOSITY=verbose >"$race/X" 2>&1; }
	printf '%s\n' "BEGIN;" "${race_principal[@]}" "$1" "EXECUTE $name($2);" "SELECT 'X holds';" >&"${X[1]}"
	for _ in $(seq 100); do grep -q "X holds" "$race/X" && return 0; sleep 0.1; done
	echo '\q' >&"${X[1]}"; wait
	printf 'pg19-qti: session X did not reach its end:\n%s\n' "$(cat "$race/X")" >&2; exit 1
}
race_against() { # race_against <PREPARE line> <args>
	local name
	name=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$1")
	( printf '%s\n' "SET lock_timeout = '10s';" "BEGIN;" "${race_principal[@]}" "$1" "EXECUTE $name($2);" "COMMIT;" "SELECT 'Y committed';" \
		| psql -X -q -A -t -d "$race_db" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose >"$race/Y" 2>&1 || true ) &
	race_y=$!
	: >"$race/waited"
	for _ in $(seq 50); do
		psql -X -q -A -t -d postgres -c "SELECT wait_event_type || ' ' || wait_event FROM pg_stat_activity WHERE datname = '$race_db' AND wait_event_type = 'Lock'" >"$race/waited"
		[ -s "$race/waited" ] && break
		grep -q "Y committed\|ERROR" "$race/Y" && break
		sleep 0.1
	done
}
race_release() {
	echo "COMMIT;" >&"${X[1]}"; echo '\q' >&"${X[1]}"
	wait "$race_y"; wait
}
race_waited() { # race_waited <what>: Y waited on a lock X held
	[ -s "$race/waited" ] || { printf 'pg19-qti: %s did not wait on the held write:\n%s\n' "$1" "$(cat "$race/Y")" >&2; exit 1; }
}
race_clean() { # race_clean <what>: neither session failed, no deadlock was detected, and Y committed
	if grep -q "ERROR" "$race/X" "$race/Y" || ! grep -q "Y committed" "$race/Y"; then
		printf 'pg19-qti: %s failed:\nX:\n%s\nY:\n%s\n' "$1" "$(cat "$race/X")" "$(cat "$race/Y")" >&2; exit 1
	fi
}
race_refused() { # race_refused <what> <constraint> <detail>: Y was refused 23514 under the law, X committed, never a deadlock
	if grep -q "ERROR" "$race/X" || grep -q "40P01\|55P03" "$race/Y" || ! grep -q "ERROR:  23514:" "$race/Y" \
		|| ! grep -q "CONSTRAINT NAME:  $2\$" "$race/Y" || ! grep -qF "DETAIL:  $3" "$race/Y"; then
		printf 'pg19-qti: %s was not refused 23514 %s with DETAIL %s:\nX:\n%s\nY:\n%s\n' "$1" "$2" "$3" "$(cat "$race/X")" "$(cat "$race/Y")" >&2
		exit 1
	fi
}
# Locking commit-time probes (lane MUTABLE-CYCLE; fixture mutable-cycle.desc): Product and Stock are mutable (lock group
# ShopSku, keyed by sku), Product[sku] ⊆ Stock[sku] ⊆ Product[sku] a cycle of inclusions whose both sides lose rows, and
# Review[sku] ⊆ Product[sku] an insert-only child of a mutable parent. Each arrival's probe locks the parent rows its
# answer rests on (FOR KEY SHARE, in the parent's key order) and answers against the locked rows alone, one statement; a
# delete's leavers' probe locks the parent rows still at the values it removed and seeks their children by the child's
# paired columns. Through served writes alone, in two sessions: a review racing its product's delete, in either order,
# waits on the other's row lock and the later is refused 23514 under the law's name; two writers over the cycle's rows
# in opposite key orders wait (never a deadlock) and both commit; no law is broken at the end. The row lock alone holds
# each law: no write takes an advisory lock for one (the Review write, whose only lock would be reviewOfProduct's, takes
# none), so dropping the Review probe's FOR KEY SHARE leaves an orphan (pg19-qti.test.ts's kill).
g="$here/golden/mutable-cycle"
if required "$g/shop.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install mutable_cycle "$g/shop.ddl.sql"
	race_db=$d
	race_principal=("LOAD 'pg_plan_advice';" 'SET ROLE "l__Shop__till";' 'SET ROLE "r__Shop__clerk";' "SET grizzle_r.claims = '{}';")
	cycle_prep() { grep "PREPARE $(jq -r ".$1[0]" "$g/shop.programs.json")[ (]" "$g/shop.statements.sql"; }
	addProducts=$(cycle_prep addProducts); addReviews=$(cycle_prep addReviews); dropProducts=$(cycle_prep dropProducts)
	grep "^CREATE FUNCTION \"__grizzle__Shop\".w__.*INSERT INTO \"Shop\".\"Review\"" "$g/shop.ddl.sql" | grep -q pg_advisory \
		&& { echo "pg19-qti: the Review write takes an advisory lock, though its probe's row lock holds reviewOfProduct" >&2; exit 1; }
	cycle_call() { # cycle_call <PREPARE line> <args>: one call to its commit, each nested statement's plan logged
		local name
		name=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$1")
		psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c "LOAD 'auto_explain'" \
			-c "SET auto_explain.log_min_duration = 0" -c "SET auto_explain.log_nested_statements = on" -c "SET client_min_messages = log" \
			-c 'SET ROLE "l__Shop__till"' -c 'SET ROLE "r__Shop__clerk"' -c "SET grizzle_r.claims = '{}'" -c "$1" -c "EXECUTE $name($2)" 2>&1
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	out=$(cycle_call "$addProducts" "$(rows_of '{"Tea","Jam"}' '{"s1","s2"}'), $(rows_of '{"n","n"}' '{"s1","s2"}')")
=======
	out=$(cycle_call "$addProducts" "'{\"Tea\",\"Jam\"}', '{\"s1\",\"s2\"}', '{\"n\",\"n\"}', '{\"s1\",\"s2\"}'")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	out=$(cycle_call "$addProducts" "$(rows_of '{"Tea","Jam"}' '{"s1","s2"}'), $(rows_of '{"n","n"}' '{"s1","s2"}')")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	out=$(cycle_call "$addProducts" "$(rows_of '{"Tea","Jam"}' '{"s1","s2"}'), $(rows_of '{"n","n"}' '{"s1","s2"}')")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if grep -q "ERROR\|Seq Scan" <<<"$out" || ! grep -q "LockRows" <<<"$out"; then
		printf 'pg19-qti: products with their stock were not accepted by locking, keyed probes:\n%s\n' "$out" >&2; exit 1
	fi
	# each lock entry's rows are a keyed seek of the parent (its pair index under LockRows), never a scan or a range: the
	# Stock arrivals lock Product's rows by Product__pkey, the Product arrivals lock Stock's by Stock__pkey
	for parent in Product Stock; do
		grep -A12 "LockRows" <<<"$out" | grep -q "Index Scan using \"\{0,1\}${parent}__pkey\"\{0,1\} on \"\{0,1\}$parent\"\{0,1\} " \
			|| { printf 'pg19-qti: no lock entry seeks %s by its key under LockRows:\n%s\n' "$parent" "$out" >&2; exit 1; }
	done
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	out=$(cycle_call "$addProducts" "$(rows_of '{"Cake"}' '{"s9"}'), $(rows_of '{}' '{}')" || true)
	grep -q "ERROR:  23514:" <<<"$out" && grep -q "CONSTRAINT NAME:  productStocked$" <<<"$out" \
		|| { printf 'pg19-qti: a product with no stock was not refused productStocked:\n%s\n' "$out" >&2; exit 1; }
	# a review racing its product's delete, the delete first: the review's probe waits on the deleted row, then answers
	race_hold "$dropProducts" "$(rows_of '{"s1"}')"
	race_against "$addReviews" "$(rows_of '{"ann"}' '{"good"}' '{"Tea"}' '{"s1"}')"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	out=$(cycle_call "$addProducts" "'{\"Cake\"}', '{\"s9\"}', '{}', '{}'" || true)
	grep -q "ERROR:  23514:" <<<"$out" && grep -q "CONSTRAINT NAME:  productStocked$" <<<"$out" \
		|| { printf 'pg19-qti: a product with no stock was not refused productStocked:\n%s\n' "$out" >&2; exit 1; }
	# a review racing its product's delete, the delete first: the review's probe waits on the deleted row, then answers
	race_hold "$dropProducts" "'{\"s1\"}'"
	race_against "$addReviews" "'{\"ann\"}', '{\"good\"}', '{\"Tea\"}', '{\"s1\"}'"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	race_waited "a review of a product being deleted"
	race_release
	race_refused "a review of a product deleted first" reviewOfProduct '{"(ann,s1)"}'
	rm -r "$race"
	# the review first: the delete waits on the review's lock of its product, then its leavers' probe sees the review
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	race_hold "$addReviews" "$(rows_of '{"bob"}' '{"fine"}' '{"Jam"}' '{"s2"}')"
	race_against "$dropProducts" "$(rows_of '{"s2"}')"
=======
	race_hold "$addReviews" "'{\"bob\"}', '{\"fine\"}', '{\"Jam\"}', '{\"s2\"}'"
	race_against "$dropProducts" "'{\"s2\"}'"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	race_hold "$addReviews" "$(rows_of '{"bob"}' '{"fine"}' '{"Jam"}' '{"s2"}')"
	race_against "$dropProducts" "$(rows_of '{"s2"}')"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	race_hold "$addReviews" "$(rows_of '{"bob"}' '{"fine"}' '{"Jam"}' '{"s2"}')"
	race_against "$dropProducts" "$(rows_of '{"s2"}')"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	race_waited "a delete of a product being reviewed"
	race_release
	race_refused "a delete of a product reviewed first" reviewOfProduct '{"(bob,s2)"}'
	rm -r "$race"
	# two writers over the cycle in opposite key orders: they wait, never deadlock, and both commit
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	race_hold "$addProducts" "$(rows_of '{"Bun","Pie"}' '{"s5","s6"}'), $(rows_of '{"n","n"}' '{"s5","s6"}')"
	race_against "$dropProducts" "$(rows_of '{"s6","s5"}')"
=======
	race_hold "$addProducts" "'{\"Bun\",\"Pie\"}', '{\"s5\",\"s6\"}', '{\"n\",\"n\"}', '{\"s5\",\"s6\"}'"
	race_against "$dropProducts" "'{\"s6\",\"s5\"}'"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	race_hold "$addProducts" "$(rows_of '{"Bun","Pie"}' '{"s5","s6"}'), $(rows_of '{"n","n"}' '{"s5","s6"}')"
	race_against "$dropProducts" "$(rows_of '{"s6","s5"}')"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	race_hold "$addProducts" "$(rows_of '{"Bun","Pie"}' '{"s5","s6"}'), $(rows_of '{"n","n"}' '{"s5","s6"}')"
	race_against "$dropProducts" "$(rows_of '{"s6","s5"}')"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	race_waited "a delete over the cycle in the opposite key order"
	race_release
	race_clean "two writers over the cycle in opposite key orders"
	rm -r "$race"
	[ "$(run "$d" -c "SELECT string_agg(sku, ' ' ORDER BY sku) FROM \"Shop\".\"Product\"")" = "s2" ] \
		&& [ "$(run "$d" -c "SELECT string_agg(sku, ' ' ORDER BY sku) FROM \"Shop\".\"Stock\"")" = "s2" ] \
		|| { echo "pg19-qti: the cycle's writers did not leave exactly s2" >&2; exit 1; }
	broken=$(run "$d" -c "SELECT (SELECT count(*) FROM \"Shop\".\"Review\" AS c WHERE NOT EXISTS (SELECT 1 FROM \"Shop\".\"Product\" AS p WHERE p.sku = c.sku))
		+ (SELECT count(*) FROM \"Shop\".\"Product\" AS c WHERE NOT EXISTS (SELECT 1 FROM \"Shop\".\"Stock\" AS p WHERE p.sku = c.sku))
		+ (SELECT count(*) FROM \"Shop\".\"Stock\" AS c WHERE NOT EXISTS (SELECT 1 FROM \"Shop\".\"Product\" AS p WHERE p.sku = c.sku))")
	[ "$broken" = 0 ] || { printf 'pg19-qti: %s row(s) break the cycle'"'"'s laws\n' "$broken" >&2; exit 1; }
	echo "pg19-qti: locking probes over a mutable parent: a review and its product's delete serialize on the product's row in either order, the later refused 23514 reviewOfProduct; writers over the cycle in opposite key orders wait, never deadlock; 0 rows break a law"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	# The row lock's privilege: PostgreSQL row-locks only for a role holding UPDATE on a column of the table, and every
	# locking probe runs in its law's judge, the internals role's (maintenanceObjects grants it the row mark's UPDATE), so
	# the writer holds no UPDATE for a lock: none on Stock, which no write updates, and on Product only renameProducts'
	# (name). The races above lock through the judges alone.
	[ "$(grep -c "^GRANT UPDATE ([^)]*) ON TABLE \"Shop\".\"Stock\" TO \"w__Shop__clerk\";" "$g/shop.ddl.sql")" = 0 ] \
		|| { echo "pg19-qti: the writer holds UPDATE on Stock, which no write updates" >&2; exit 1; }
	[ "$(grep "^GRANT UPDATE ([^)]*) ON TABLE \"Shop\".\"Product\" TO \"w__Shop__clerk\";" "$g/shop.ddl.sql")" = 'GRANT UPDATE ("name") ON TABLE "Shop"."Product" TO "w__Shop__clerk";' ] \
		|| { echo "pg19-qti: the writer holds UPDATE on Product beyond renameProducts' name" >&2; exit 1; }
	echo "pg19-qti: the writer holds no UPDATE for a row lock (none on Stock, Product's name alone for renameProducts); the judges lock"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	# The row lock's privilege (Access.ReadWrite's lockTouches): PostgreSQL row-locks only for a role holding UPDATE on a
	# column of the table, so the writer holds UPDATE on one paired column of each locked parent (sku), the least grant
	# that locks. It updates nothing through it: no write function's statement sets sku of Product or Stock, the login
	# cannot become the writer, and neither the login nor its read role may UPDATE either table.
	for rel in Product Stock; do
		[ "$(grep "^GRANT UPDATE (\"sku\") ON TABLE \"Shop\".\"$rel\" TO \"w__Shop__clerk\";" "$g/shop.ddl.sql" | wc -l)" = 1 ] \
			|| { echo "pg19-qti: the writer holds no lock-only UPDATE (sku) on $rel" >&2; exit 1; }
		grep "^CREATE FUNCTION \"__grizzle__Shop\".w__" "$g/shop.ddl.sql" | grep -q "UPDATE \"Shop\".\"$rel\" AS g__[0-9]* SET \"sku\"" \
			&& { echo "pg19-qti: a write function sets $rel.sku" >&2; exit 1; }
		for as in 'SET ROLE "l__Shop__till";' 'SET ROLE "l__Shop__till"; SET ROLE "r__Shop__clerk";'; do
			out=$(psql -X -q -A -t -d "$d" -v VERBOSITY=verbose -c "BEGIN; $as UPDATE \"Shop\".\"$rel\" SET sku = sku; ROLLBACK;" 2>&1 || true)
			grep -q "ERROR:  42501:" <<<"$out" || { printf 'pg19-qti: %s updated %s directly:\n%s\n' "$as" "$rel" "$out" >&2; exit 1; }
		done
	done
	[ "$(grep -c "^GRANT UPDATE ([^)]*) ON TABLE \"Shop\".\"Stock\" TO \"w__Shop__clerk\";" "$g/shop.ddl.sql")" = 1 ] \
		|| { echo "pg19-qti: the writer holds UPDATE on more than one column of Stock, which no write updates" >&2; exit 1; }
	# SET ROLE asks the session user's membership, so the login connects as itself
	out=$(psql -X -q -A -t -d "$d" -U l__Shop__till -v VERBOSITY=verbose -c 'SET ROLE "w__Shop__clerk";' 2>&1 || true)
	grep -q "ERROR:  42501:" <<<"$out" || { printf 'pg19-qti: the login became the writer:\n%s\n' "$out" >&2; exit 1; }
	echo "pg19-qti: the row lock's grant is UPDATE (sku) alone on each locked parent; no write function sets sku, the login cannot become the writer, and neither it nor its read role may UPDATE Product or Stock (42501)"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fi
# A close racing a page append (lane MUTABLE-CYCLE, the lead's order; fixture counts.desc): a close's arrival probe
# locks its pull FOR SHARE, which blocks the append's keyed update of the pull's count, so in either order one sees the
# other: the close after the page is refused doneHeld (its locked pull's count moved past it), and a page after the close
# is refused doneHeld (its probe of the advanced pull's children sees the close). Never a closed pull with an uncounted
# page.
g="$here/golden/counts"
if required "$g/pulls.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install counts_race "$g/pulls.ddl.sql"
	race_db=$d
	race_principal=("LOAD 'pg_plan_advice';" 'SET ROLE "l__Pulls__loader_app";' 'SET ROLE "r__Pulls__loader";' "SET grizzle_r.claims = '{}';")
	counts_prep() { grep "PREPARE $(jq -r ".$1[0]" "$g/pulls.programs.json")[ (]" "$g/pulls.statements.sql"; }
	open=$(counts_prep openPulls); tests=$(counts_prep addTests); close=$(counts_prep closePulls)
	run "$d" -c 'SET ROLE "l__Pulls__loader_app"' -c 'SET ROLE "r__Pulls__loader"' -c "SET grizzle_r.claims = '{}'" -c "$open" \
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		-c "EXECUTE $(jq -r '.openPulls[0]' "$g/pulls.programs.json")($(rows_of '{1,2}' '{"s","s"}'))" >/dev/null
	# the page first: the close at the count before it waits on the pull's row, then its locked pull holds 1, not 0
	race_hold "$tests" "$(rows_of '{1}' '{"s"}' '{"a"}')"
	race_against "$close" "$(rows_of '{1}' '{"s"}' '{0}')"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
		-c "EXECUTE $(jq -r '.openPulls[0]' "$g/pulls.programs.json")('{1,2}', '{\"s\",\"s\"}')" >/dev/null
	# the page first: the close at the count before it waits on the pull's row, then its locked pull holds 1, not 0
	race_hold "$tests" "'{1}', '{\"s\"}', '{\"a\"}'"
	race_against "$close" "'{1}', '{\"s\"}', '{0}'"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	race_waited "a close racing a held page"
	race_release
	race_refused "a close at the count before a racing page" doneHeld '{"(1,s)"}'
	rm -r "$race"
	# the close first: the page waits on the close's lock of its pull, then its probe of the pull's children sees it
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	race_hold "$close" "$(rows_of '{2}' '{"s"}' '{0}')"
	race_against "$tests" "$(rows_of '{2}' '{"s"}' '{"b"}')"
=======
	race_hold "$close" "'{2}', '{\"s\"}', '{0}'"
	race_against "$tests" "'{2}', '{\"s\"}', '{\"b\"}'"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	race_hold "$close" "$(rows_of '{2}' '{"s"}' '{0}')"
	race_against "$tests" "$(rows_of '{2}' '{"s"}' '{"b"}')"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	race_hold "$close" "$(rows_of '{2}' '{"s"}' '{0}')"
	race_against "$tests" "$(rows_of '{2}' '{"s"}' '{"b"}')"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	race_waited "a page racing a held close"
	race_release
	race_refused "a page after a racing close" doneHeld '{"(2,s)"}'
	rm -r "$race"
	uncounted=$(run "$d" -c "SELECT count(*) FROM \"Pulls\".\"PullDone\" AS c JOIN \"Pulls\".\"Pull\" AS p ON p.store = c.store AND p.source = c.source
		WHERE c.tests <> p.tests OR p.tests <> (SELECT count(*) FROM \"Pulls\".\"PullTest\" AS t WHERE t.store = c.store AND t.source = c.source)")
	[ "$uncounted" = 0 ] || { printf 'pg19-qti: %s closed pull(s) with an uncounted page\n' "$uncounted" >&2; exit 1; }
	echo "pg19-qti: a close and a racing page serialize on the pull's row in either order, the later refused 23514 doneHeld; no closed pull holds an uncounted page"
fi
# A two-way inclusion between insert-only relations (fixture load-sets.desc: Person[id] ⊆ Card[person] ⊆ Person[id]) lies on
# a cycle of inclusions, so neither is an immediate FOREIGN KEY, which would refuse a new pair's first row before its
# other exists: both are judged at commit (Check.Catalogue's enforcementAt). One call founds a pair; a person with no
# card and a card with no person are each refused 23514 under the law's name, the row's key in DETAIL, leaving no row.
g="$here/golden/load-sets"
if required "$g/sets.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install sets_cycle "$g/sets.ddl.sql"
	if grep '^ALTER TABLE "Sets"\.' "$g/sets.ddl.sql" | grep -q "FOREIGN KEY"; then
		echo "pg19-qti: load-sets' cycle of inclusions holds an immediate FOREIGN KEY" >&2; exit 1
	fi
	sname=$(jq -r '.addSets[0]' "$g/sets.programs.json")
	sets=$(grep "PREPARE $sname[ (]" "$g/sets.statements.sql")
	sets_call() { # sets_call <args>: one addSets call to its commit
		psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Sets__till"' \
			-c 'SET ROLE "r__Sets__clerk"' -c "SET grizzle_r.claims = '{}'" -c "$sets" -c "EXECUTE $sname($1)" 2>&1
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	out=$(sets_call "$(rows_of '{}'), $(rows_of '{"c1"}' '{"ann"}'), $(rows_of '{}' '{}' '{}'), $(rows_of '{"ann"}'), $(rows_of '{}' '{}')")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: one call founding a person and her card was refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(sets_call "$(rows_of '{}'), $(rows_of '{}' '{}'), $(rows_of '{}' '{}' '{}'), $(rows_of '{"bob"}'), $(rows_of '{}' '{}')" || true)
	grep -q "ERROR:  23514:" <<<"$out" && grep -q "CONSTRAINT NAME:  personCarded$" <<<"$out" && grep -qF 'DETAIL:  {(bob)}' <<<"$out" \
		|| { printf 'pg19-qti: a person with no card was not refused 23514 personCarded {(bob)}:\n%s\n' "$out" >&2; exit 1; }
	out=$(sets_call "$(rows_of '{}'), $(rows_of '{"c2"}' '{"cy"}'), $(rows_of '{}' '{}' '{}'), $(rows_of '{}'), $(rows_of '{}' '{}')" || true)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	out=$(sets_call "'{}', '{\"c1\"}', '{\"ann\"}', '{}', '{}', '{}', '{\"ann\"}', '{}', '{}'")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: one call founding a person and her card was refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(sets_call "'{}', '{}', '{}', '{}', '{}', '{}', '{\"bob\"}', '{}', '{}'" || true)
	grep -q "ERROR:  23514:" <<<"$out" && grep -q "CONSTRAINT NAME:  personCarded$" <<<"$out" && grep -qF 'DETAIL:  {(bob)}' <<<"$out" \
		|| { printf 'pg19-qti: a person with no card was not refused 23514 personCarded {(bob)}:\n%s\n' "$out" >&2; exit 1; }
	out=$(sets_call "'{}', '{\"c2\"}', '{\"cy\"}', '{}', '{}', '{}', '{}', '{}', '{}'" || true)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	grep -q "ERROR:  23514:" <<<"$out" && grep -q "CONSTRAINT NAME:  cardPerson$" <<<"$out" && grep -qF 'DETAIL:  {(cy)}' <<<"$out" \
		|| { printf 'pg19-qti: a card with no person was not refused 23514 cardPerson {(cy)}:\n%s\n' "$out" >&2; exit 1; }
	[ "$(run "$d" -c "SELECT string_agg(id, ' ' ORDER BY id) FROM \"Sets\".\"Person\"")" = "ann" ] \
		&& [ "$(run "$d" -c "SELECT string_agg(person, ' ' ORDER BY person) FROM \"Sets\".\"Card\"")" = "ann" ] \
		|| { echo "pg19-qti: the refused calls left rows behind" >&2; exit 1; }
	echo "pg19-qti: a cycle of inclusions between insert-only relations is judged at commit: one call founds a person and her card, a person with no card and a card with no person are refused whole"
fi
# A derived relation read and probed through its definition (lane N-DERIVED2; fixture derived-probes.desc). reviewers
# reads the derived Reviewer: its statement reads Review (no Reviewer table exists) and answers the body's rows.
# reviewerNotAnon, a tuple constraint over Reviewer its body does not prove, and ReviewedName's key (sku) over Review,
# which the body does not prove, are probed at commit by each insert into Review: a violating write is refused whole,
# 23514 under the constraint's name with its keys in DETAIL; a valid one is accepted; the key probe seeks Review by its
# key's sku prefix.
g="$here/golden/derived-probes"
if required "$g/shop.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install derived_probes "$g/shop.ddl.sql"
	run "$d" -c "INSERT INTO \"Shop\".\"Product\" VALUES ('Tea', 's1'), ('Cake', 's2')"
	review=$(write_of "$g" Review)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	out=$(derived_call "$review" "$(rows_of '{"ann","bob"}' '{"good","fine"}' '{"Tea","Tea"}' '{"s1","s1"}')")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: valid reviews were refused:\n%s\n' "$out" >&2; exit 1; }
	derived_seeks "ReviewedName's key probe" "$out" Review Review__pkey
	out=$(derived_call "$review" "$(rows_of '{"anon"}' '{"meh"}' '{"Cake"}' '{"s2"}')" || true)
	derived_refused "an anonymous review" "$out" reviewerNotAnon '{"(anon,s2)"}'
	out=$(derived_call "$review" "$(rows_of '{"cat"}' '{"odd"}' '{"Teapot"}' '{"s1"}')" || true)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	out=$(derived_call "$review" "'{\"ann\",\"bob\"}', '{\"good\",\"fine\"}', '{\"Tea\",\"Tea\"}', '{\"s1\",\"s1\"}'")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: valid reviews were refused:\n%s\n' "$out" >&2; exit 1; }
	derived_seeks "ReviewedName's key probe" "$out" Review Review__pkey
	out=$(derived_call "$review" "'{\"anon\"}', '{\"meh\"}', '{\"Cake\"}', '{\"s2\"}'" || true)
	derived_refused "an anonymous review" "$out" reviewerNotAnon '{"(anon,s2)"}'
	out=$(derived_call "$review" "'{\"cat\"}', '{\"odd\"}', '{\"Teapot\"}', '{\"s1\"}'" || true)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	derived_refused "a second name for s1" "$out" ReviewedName__pkey '{(s1)}'
	[ "$(run "$d" -c "SELECT author FROM \"Shop\".\"Review\" ORDER BY 1")" = "$(printf '%s\n' ann bob)" ] \
		|| { echo "pg19-qti: a refused review left rows behind" >&2; exit 1; }
	reviewers=$(grep "AS \"author\", g__0.\"sku\"" "$g/shop.statements.sql" | grep -v '("Shop"."Sku")' | head -1)
	name=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$reviewers")
	got=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$reviewers" -c "EXECUTE $name")
	[ "$got" = "$(printf '%s\n' 'ann|s1' 'bob|s1')" ] || { printf 'pg19-qti: reviewers answered:\n%s\n' "$got" >&2; exit 1; }
	plan=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$reviewers" -c "EXPLAIN (COSTS OFF) EXECUTE $name")
	grep -q "on \"\{0,1\}Reviewer\"\{0,1\} " <<<"$plan" && { printf 'pg19-qti: reviewers reads a Reviewer table:\n%s\n' "$plan" >&2; exit 1; }
	# a declared scan: Review read whole (reviewers declares its scan through Reviewer)
	grep -q " on \"\{0,1\}Review\"\{0,1\} " <<<"$plan" || { printf 'pg19-qti: reviewers does not read Review:\n%s\n' "$plan" >&2; exit 1; }
	echo "pg19-qti: reviewers answers Reviewer's rows, read off Review:"; echo "$plan"
	echo "pg19-qti: a derived relation is read through its definition, and its tuple constraint and key are probed at commit, valid writes accepted, violating ones refused"
fi
# Keys declared over derived relations (lane N-DERIVED4; fixture derived-keys.desc, qti-pie's four shapes: SittingStage
# a union of TestSession's and ItemStage's stages, CatTestOutcomeOwner and LimitedTestAttempt joins under an antijoin,
# UnendedSitting TestSession under an antijoin on SittingEnd). Each key the body does not prove is a law its author
# states, probed at commit by every write that makes rows arrive in the relation, each probe a keyed seek: a violating
# write is refused whole, 23514 under the key's own name (<relation>__<key>__key), exactly the violating keys in DETAIL;
# a conforming one is accepted. UnendedSitting_child_stage_key, which TestSession's key proves, emits nothing. Two
# sessions racing to take a second unended sitting of one test are serialized: the second waits for the first's commit,
# then is refused.
g="$here/golden/derived-keys"
if required "$g/sittings.ddl.sql"; then
	grep -q UnendedSitting_child_stage_key "$g/sittings.ddl.sql" && { echo "pg19-qti: the proved key UnendedSitting_child_stage_key is checked" >&2; exit 1; }
	cleanup; dbs=(); roles=()
	install derived_keys "$g/sittings.ddl.sql"
	sit_write() { # sit_write <relation>: the PREPARE line of the Sittings write inserting into <relation>
		local fn
		fn=$(grep "^CREATE FUNCTION \"__grizzle__Sittings\".w__.*INSERT INTO \"Sittings\".\"$1\"" "$g/sittings.ddl.sql" | sed -n 's/^CREATE FUNCTION "__grizzle__Sittings".\(w__[a-z0-9]*\)(.*/\1/p')
		grep "$fn(" "$g/sittings.statements.sql"
	}
	sit_call() { # sit_call <write PREPARE line> <args> [<sql after>]: one session as the login's principal, nested plans logged
		local name
		name=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$1")
		psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c "LOAD 'auto_explain'" \
			-c "SET auto_explain.log_min_duration = 0" -c "SET auto_explain.log_nested_statements = on" -c "SET client_min_messages = log" \
			-c 'SET ROLE "l__Sittings__desk"' -c 'SET ROLE "r__Sittings__proctor"' -c "SET grizzle_r.claims = '{}'" -c "$1" \
			-c "BEGIN" -c "EXECUTE $name($2)" -c "${3:-SELECT 1}" -c "COMMIT" 2>&1
	}
	accepted() { grep -q "ERROR" <<<"$2" && { printf 'pg19-qti: %s was refused:\n%s\n' "$1" "$2" >&2; exit 1; }; return 0; }
	sessions=$(sit_write TestSession); items=$(sit_write ItemStage); ends=$(sit_write SittingEnd)
	cats=$(sit_write CatSession); feeds=$(sit_write CatOutcomeFeed); attempts=$(sit_write Attempt); members=$(sit_write TestMember)
	# SittingStage (child, stage): a stage is a test's sitting or an item stage, never both
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	out=$(sit_call "$sessions" "$(rows_of '{c1}' '{p}' '{t1}' '{s1}')"); accepted "a test sitting" "$out"
	derived_seeks "SittingStage's probe of ItemStage" "$out" ItemStage ItemStage__pkey
	out=$(sit_call "$items" "$(rows_of '{c1}' '{s2}')"); accepted "an item stage" "$out"
	out=$(sit_call "$items" "$(rows_of '{c1,c1}' '{s1,s3}')" || true)
	derived_refused "an item stage at a test sitting's stage" "$out" SittingStage__SittingStage_child_stage_key__key '{"(c1,s1)"}'
	out=$(sit_call "$sessions" "$(rows_of '{c1}' '{p}' '{t2}' '{s2}')" || true)
	derived_refused "a test sitting at an item stage" "$out" SittingStage__SittingStage_child_stage_key__key '{"(c1,s2)"}'
	# UnendedSitting (child, package, path): at most one unended sitting of a test a child
	out=$(sit_call "$sessions" "$(rows_of '{c1}' '{p}' '{t1}' '{s4}')" || true)
	derived_refused "a second unended sitting of a test" "$out" UnendedSitting__UnendedSitting_child_package_path_key__key '{"(c1,p,t1)"}'
	derived_seeks "UnendedSitting's probe of TestSession" "$out" TestSession TestSession__package__path__child__idx
	out=$(sit_call "$sessions" "$(rows_of '{c2,c2}' '{p,p}' '{t1,t1}' '{s1,s2}')" || true)
	derived_refused "two unended sittings of a test in one call" "$out" UnendedSitting__UnendedSitting_child_package_path_key__key '{"(c2,p,t1)"}'
	out=$(sit_call "$ends" "$(rows_of '{c1}' '{s1}')"); accepted "an end of the sitting" "$out"
	out=$(sit_call "$sessions" "$(rows_of '{c1}' '{p}' '{t1}' '{s4}')"); accepted "a sitting of a test whose last sitting ended" "$out"
	# LimitedTestAttempt (child, stage, item): one attempt of a limited member a sitting
	out=$(sit_call "$members" "$(rows_of '{i1}' '{p}' '{t1}')"); accepted "a test member" "$out"
	out=$(sit_call "$attempts" "$(rows_of '{a1}' '{c1}' '{i1}' '{s4}')"); accepted "an attempt" "$out"
	derived_seeks "LimitedTestAttempt's probe of Attempt" "$out" Attempt Attempt__pkey
	out=$(sit_call "$attempts" "$(rows_of '{a2}' '{c1}' '{i1}' '{s4}')" || true)
	derived_refused "a second attempt of a limited member" "$out" LimitedTestAttempt__LimitedTestAttempt_key__key '{"(c1,i1,s4)"}'
	# CatTestOutcomeOwner (child, stage, target): one engine a variable of a sitting's test
	out=$(sit_call "$cats" "$(rows_of '{c1,c1}' '{e1,e2}' '{x1,x2}' '{s4,s4}')"); accepted "two CAT sessions" "$out"
	out=$(sit_call "$feeds" "$(rows_of '{c1}' '{x1}' '{s4}' '{v}')"); accepted "a feed of a variable" "$out"
	derived_seeks "CatTestOutcomeOwner's probe of CatOutcomeFeed" "$out" CatOutcomeFeed CatOutcomeFeed__child__stage__target__idx
	out=$(sit_call "$feeds" "$(rows_of '{c1}' '{x2}' '{s4}' '{v}')" || true)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	out=$(sit_call "$sessions" "'{c1}', '{p}', '{t1}', '{s1}'"); accepted "a test sitting" "$out"
	derived_seeks "SittingStage's probe of ItemStage" "$out" ItemStage ItemStage__pkey
	out=$(sit_call "$items" "'{c1}', '{s2}'"); accepted "an item stage" "$out"
	out=$(sit_call "$items" "'{c1,c1}', '{s1,s3}'" || true)
	derived_refused "an item stage at a test sitting's stage" "$out" SittingStage__SittingStage_child_stage_key__key '{"(c1,s1)"}'
	out=$(sit_call "$sessions" "'{c1}', '{p}', '{t2}', '{s2}'" || true)
	derived_refused "a test sitting at an item stage" "$out" SittingStage__SittingStage_child_stage_key__key '{"(c1,s2)"}'
	# UnendedSitting (child, package, path): at most one unended sitting of a test a child
	out=$(sit_call "$sessions" "'{c1}', '{p}', '{t1}', '{s4}'" || true)
	derived_refused "a second unended sitting of a test" "$out" UnendedSitting__UnendedSitting_child_package_path_key__key '{"(c1,p,t1)"}'
	derived_seeks "UnendedSitting's probe of TestSession" "$out" TestSession TestSession__package__path__child__idx
	out=$(sit_call "$sessions" "'{c2,c2}', '{p,p}', '{t1,t1}', '{s1,s2}'" || true)
	derived_refused "two unended sittings of a test in one call" "$out" UnendedSitting__UnendedSitting_child_package_path_key__key '{"(c2,p,t1)"}'
	out=$(sit_call "$ends" "'{c1}', '{s1}'"); accepted "an end of the sitting" "$out"
	out=$(sit_call "$sessions" "'{c1}', '{p}', '{t1}', '{s4}'"); accepted "a sitting of a test whose last sitting ended" "$out"
	# LimitedTestAttempt (child, stage, item): one attempt of a limited member a sitting
	out=$(sit_call "$members" "'{i1}', '{p}', '{t1}'"); accepted "a test member" "$out"
	out=$(sit_call "$attempts" "'{a1}', '{c1}', '{i1}', '{s4}'"); accepted "an attempt" "$out"
	derived_seeks "LimitedTestAttempt's probe of Attempt" "$out" Attempt Attempt__pkey
	out=$(sit_call "$attempts" "'{a2}', '{c1}', '{i1}', '{s4}'" || true)
	derived_refused "a second attempt of a limited member" "$out" LimitedTestAttempt__LimitedTestAttempt_key__key '{"(c1,i1,s4)"}'
	# CatTestOutcomeOwner (child, stage, target): one engine a variable of a sitting's test
	out=$(sit_call "$cats" "'{c1,c1}', '{e1,e2}', '{x1,x2}', '{s4,s4}'"); accepted "two CAT sessions" "$out"
	out=$(sit_call "$feeds" "'{c1}', '{x1}', '{s4}', '{v}'"); accepted "a feed of a variable" "$out"
	derived_seeks "CatTestOutcomeOwner's probe of CatOutcomeFeed" "$out" CatOutcomeFeed CatOutcomeFeed__child__stage__target__idx
	out=$(sit_call "$feeds" "'{c1}', '{x2}', '{s4}', '{v}'" || true)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	derived_refused "a second engine feeding a variable" "$out" CatTestOutcomeOwner__CatTestOutcomeOwner_key__key '{"(c1,s4,v)"}'
	# metis's Active (child, user, test): one active assignment of a test a learner, over Assignment under a conjunction of
	# antijoins, one bound by a literal event kind; AssignmentStanding (child, number): one standing an assignment, a
	# union of literal-headed arms (open under antijoins, submitted, expired)
	assigns=$(sit_write Assignment); events=$(sit_write SittingEvent); expiries=$(sit_write ExpiryHeld)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	out=$(sit_call "$assigns" "$(rows_of '{c1}' '{g}' '{n1}' '{math}' '{T}' '{U}')"); accepted "an assignment" "$out"
	derived_seeks "Active's probe of Assignment" "$out" Assignment Assignment__child__test__user__idx
	out=$(sit_call "$assigns" "$(rows_of '{c1}' '{g}' '{n2}' '{math}' '{T}' '{U}')" || true)
	derived_refused "a second active assignment of a test" "$out" Active__Active_child_user_test_key__key '{"(c1,T,U)"}'
	out=$(sit_call "$events" "$(rows_of '{c1}' '{submit}' '{n1}')"); accepted "a submission" "$out"
	out=$(sit_call "$assigns" "$(rows_of '{c1}' '{g}' '{n2}' '{math}' '{T}' '{U}')"); accepted "an assignment of a test whose last one was submitted" "$out"
	out=$(sit_call "$expiries" "$(rows_of '{c1}' '{n1}')" || true)
	derived_refused "an expiry of a submitted assignment" "$out" AssignmentStanding__AssignmentStanding_child_number_key__key '{"(c1,n1)"}'
	out=$(sit_call "$expiries" "$(rows_of '{c1}' '{n2}')"); accepted "an expiry of an open assignment" "$out"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	out=$(sit_call "$assigns" "'{c1}', '{g}', '{n1}', '{math}', '{T}', '{U}'"); accepted "an assignment" "$out"
	derived_seeks "Active's probe of Assignment" "$out" Assignment Assignment__child__test__user__idx
	out=$(sit_call "$assigns" "'{c1}', '{g}', '{n2}', '{math}', '{T}', '{U}'" || true)
	derived_refused "a second active assignment of a test" "$out" Active__Active_child_user_test_key__key '{"(c1,T,U)"}'
	out=$(sit_call "$events" "'{c1}', '{submit}', '{n1}'"); accepted "a submission" "$out"
	out=$(sit_call "$assigns" "'{c1}', '{g}', '{n2}', '{math}', '{T}', '{U}'"); accepted "an assignment of a test whose last one was submitted" "$out"
	out=$(sit_call "$expiries" "'{c1}', '{n1}'" || true)
	derived_refused "an expiry of a submitted assignment" "$out" AssignmentStanding__AssignmentStanding_child_number_key__key '{"(c1,n1)"}'
	out=$(sit_call "$expiries" "'{c1}', '{n2}'"); accepted "an expiry of an open assignment" "$out"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	[ "$(run "$d" -c "SELECT count(*) FROM \"Sittings\".\"Attempt\"") $(run "$d" -c "SELECT count(*) FROM \"Sittings\".\"CatOutcomeFeed\"") $(run "$d" -c "SELECT count(*) FROM \"Sittings\".\"ItemStage\"")" = "1 1 1" ] \
		|| { echo "pg19-qti: a refused write left rows behind" >&2; exit 1; }
	# The race: X takes a sitting of (c9, p, t9) and holds its transaction 3 s; Y, started while X holds, takes another
	# of the same test. Y waits for X's commit, then its probe sees X's sitting and refuses it; one sitting stands.
	race=$(mktemp -d)
	start=$(date +%s.%N)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	sit_call "$sessions" "$(rows_of '{c9}' '{p}' '{t9}' '{sA}')" "SELECT pg_sleep(3)" >"$race/X" 2>&1 &
	xp=$!
	sleep 1
	out=$(sit_call "$sessions" "$(rows_of '{c9}' '{p}' '{t9}' '{sB}')" || true)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	sit_call "$sessions" "'{c9}', '{p}', '{t9}', '{sA}'" "SELECT pg_sleep(3)" >"$race/X" 2>&1 &
	xp=$!
	sleep 1
	out=$(sit_call "$sessions" "'{c9}', '{p}', '{t9}', '{sB}'" || true)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	took=$(echo "$(date +%s.%N) - $start" | bc)
	wait $xp
	accepted "the first racing sitting" "$(cat "$race/X")"
	derived_refused "the second racing sitting" "$out" UnendedSitting__UnendedSitting_child_package_path_key__key '{"(c9,p,t9)"}'
	[ "$(echo "$took >= 3" | bc)" = 1 ] || { printf 'pg19-qti: the second racing sitting did not wait for the first (%s s)\n' "$took" >&2; exit 1; }
	[ "$(run "$d" -c "SELECT count(*) FROM \"Sittings\".\"TestSession\" WHERE child = 'c9'")" = 1 ] \
		|| { echo "pg19-qti: the race left two sittings of one test" >&2; exit 1; }
	rm -r "$race"
	echo "pg19-qti: keys declared over derived relations hold as laws: conforming writes accepted, violating ones refused 23514 under the key, each probe a keyed seek, a proved key unchecked, a racing second sitting serialized after the first and refused (${took} s)"
fi
# A law over content joined to learner rows, at a founded key (lane DERIVED-SIDE-KEYED, Bjorn's rule: provable checks
# emit nothing; fixture founded-law.desc): Product is clocked under the write-once group Catalog (its key, sku, founded
# by the call that first writes it), Review[sku] ⊆ Product[sku], and Reviewer = Product ⋈ Review on sku carries the
# probed tuple constraint reviewerNotAnon. A Product insert founds its sku, so no Review stood at it before the call
# (the inclusion held at the last commit) and the call writes none: the Product write states no probe of the law
# (statically: its function never names reviewerNotAnon), while the Review write, which founds nothing, keeps it. On
# PG19: products are added at fresh skus with no probe; a review naming anon is refused 23514 by the kept probe; a later
# call founds only the skus of the rows it adds (an exact replay none, so it is accepted; a row at a founded key from
# another transaction is refused 23503, held by the founded section below).
g="$here/golden/founded-law"
if required "$g/shop.ddl.sql"; then
	product=$(grep '^CREATE FUNCTION "__grizzle__Shop".w__.*INSERT INTO "Shop"."Product"' "$g/shop.ddl.sql")
	review=$(grep '^CREATE FUNCTION "__grizzle__Shop".w__.*INSERT INTO "Shop"."Review"' "$g/shop.ddl.sql")
	grep -q reviewerNotAnon <<<"$product" && { echo "pg19-qti: the founding Product write probes reviewerNotAnon" >&2; exit 1; }
	grep -q reviewerNotAnon <<<"$review" || { echo "pg19-qti: the Review write lost its reviewerNotAnon probe" >&2; exit 1; }
	cleanup; dbs=(); roles=()
	install founded_law "$g/shop.ddl.sql"
	addProduct=$(write_of "$g" Product); addReview=$(write_of "$g" Review)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	out=$(derived_call "$addProduct" "$(rows_of '{"Tea","Cake"}' '{"s1","s2"}')")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: products at fresh skus were refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(derived_call "$addReview" "$(rows_of '{"ann"}' '{"good"}' '{"Tea"}' '{"s1"}')")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a review of a product was refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(derived_call "$addReview" "$(rows_of '{"anon"}' '{"meh"}' '{"Cake"}' '{"s2"}')" || true)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	out=$(derived_call "$addProduct" "'{\"Tea\",\"Cake\"}', '{\"s1\",\"s2\"}'")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: products at fresh skus were refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(derived_call "$addReview" "'{\"ann\"}', '{\"good\"}', '{\"Tea\"}', '{\"s1\"}'")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a review of a product was refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(derived_call "$addReview" "'{\"anon\"}', '{\"meh\"}', '{\"Cake\"}', '{\"s2\"}'" || true)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	derived_refused "an anonymous review" "$out" reviewerNotAnon '{"(anon,s2)"}'
	# a later call founds the keys of the rows it adds alone: an exact replay adds none and is refused nothing; a replay
	# beside a new product founds the new sku alone; a replay whose row differs from the stored one is refused 23505 by
	# its key (the insert's own conflict check, never the founding)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	out=$(derived_call "$addProduct" "$(rows_of '{"Tea"}' '{"s1"}')" || true)
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: an exact replay of a founded product was refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(derived_call "$addProduct" "$(rows_of '{"Tea","Pie"}' '{"s1","s3"}')" || true)
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a replay beside a new product was refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(derived_call "$addProduct" "$(rows_of '{"Cake"}' '{"s1"}')" || true)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	out=$(derived_call "$addProduct" "'{\"Tea\"}', '{\"s1\"}'" || true)
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: an exact replay of a founded product was refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(derived_call "$addProduct" "'{\"Tea\",\"Pie\"}', '{\"s1\",\"s3\"}'" || true)
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a replay beside a new product was refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(derived_call "$addProduct" "'{\"Cake\"}', '{\"s1\"}'" || true)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	grep -q "ERROR:  23505: Product__pkey" <<<"$out" || { printf 'pg19-qti: a replay of another payload was not refused 23505:\n%s\n' "$out" >&2; exit 1; }
	[ "$(run "$d" -c "SELECT string_agg(name || ':' || sku, ',' ORDER BY sku) FROM \"Shop\".\"Product\"")" = "Tea:s1,Cake:s2,Pie:s3" ] \
		|| { echo "pg19-qti: the replays left the wrong products" >&2; exit 1; }
	[ "$(run "$d" -c "SELECT author FROM \"Shop\".\"Review\" ORDER BY 1")" = "ann" ] \
		|| { echo "pg19-qti: a refused review left rows behind" >&2; exit 1; }
	echo "pg19-qti: a founding Product write probes no law over its fresh sku; the Review write keeps reviewerNotAnon's probe, refusing anon; an exact replay and a replay beside a new sku are accepted, another payload refused 23505"
fi
# A derived relation of two rules (fixture derived-union.desc, QTI-service's A2): Named is Product's names and Review's
# product names; namesOf(sku) reads it as the union of its two rules, each a seek of its relation by sku.
g="$here/golden/derived-union"
if required "$g/shop.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install derived_union "$g/shop.ddl.sql"
	run "$d" -c "INSERT INTO \"Shop\".\"Product\" VALUES ('Tea', 's1'), ('Cake', 's2')" \
		-c "INSERT INTO \"Shop\".\"Review\" (\"at\", \"author\", \"body\", \"productName\", \"sku\") VALUES (now(), 'ann', 'good', 'Green tea', 's1'), (now(), 'bob', 'ok', 'Tea', 's1'), (now(), 'cat', 'meh', 'Sponge', 's2')" >/dev/null
	names=$(grep '"Shop"."Product" AS g__0 WHERE g__0."sku"' "$g/shop.statements.sql" | grep UNION | head -1)
	expect derived-union-namesOf "$d" "$names" "'s1'" "$(printf '%s\n' 'Green tea' 'Tea')" Product__pkey
	nplan=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$names" -c "EXPLAIN (COSTS OFF) EXECUTE $(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$names")('s1')")
	grep -q "Index.*Scan using \"\{0,1\}Review__pkey" <<<"$nplan" || { printf 'pg19-qti: namesOf does not seek Review:\n%s\n' "$nplan" >&2; exit 1; }
	echo "pg19-qti: a derived relation of two rules reads as their union, each rule a seek by its key"
fi

# Sums (fixtures/sums.desc, N-SUMS, N-SUMS2): Person holds an ExtendedTime (fixedMinutes {minutes: Minutes}, none,
# multiplier {factor}, unlimited) and a Validity (invalid {change, note} checked change < 100, valid), each one typed
# cell (Logical.SumCell) whose tag is its tags enumeration's code (ExtendedTimeTag: fixedMinutes 0, none 1, multiplier
# 2, unlimited 3; ValidityTag: invalid 0, valid 1); Grant holds an Allowance (extra {reason, time: ExtendedTime}, none),
# a sum nested in another's arm. As the login's principal, addPeople writes every arm of both sums from its relation
# parameter; people reads each cell back, longExtra selects by arm (fixedMinutes = 30, multiplier >= 2, unlimited) and
# invalidPeople by tag; addGrants writes an Allowance holding an ExtendedTime and grants reads it back. The sum's
# domain refuses (23514) every cell that is not exactly one arm: another arm's field present, two arms, a tag
# disagreeing with its present arm, a missing field, two elements, a NULL field, a field breaking its own type's check,
# an arm breaking its own check, a text past its bound, an unknown tag; the inner sum's domain refuses an outer arm
# holding an inner cell that is no arm.
g="$here/golden/sums"
if required "$g/sums.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install sums "$g/sums.ddl.sql"
	stmt() { # stmt <program>: its PREPARE line, by its one statement's name in the compiler's record (sums.programs.json)
		local s
		s=$(jq -er --arg p "$1" '.[$p] | if length == 1 then .[0] else error("not one statement") end' "$g/sums.programs.json") || { echo "pg19-qti: sums.programs.json names no one statement of $1" >&2; return 1; }
		grep -E "PREPARE ${s}( |\()" "$g/sums.statements.sql"
	}
	as=(-c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Sums__till"' -c 'SET ROLE "r__Sums__clerk"' -c "SET grizzle_r.claims = '{}'")
	add=$(stmt addPeople); an=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$add")
	q() { local p n; p=$(stmt "$1"); n=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$p"); run "$d" "${as[@]}" -c "$p" -c "EXECUTE $n"; }
	et='{"(0,\"{\"\"(30)\"\"}\",{})","(1,{},{})","(2,{},\"{\"\"(2)\"\"}\")","(3,{},{})","(0,\"{\"\"(10)\"\"}\",{})"}'
	va='{"(1,{})","(0,\"{\"\"(3,late)\"\"}\")","(1,{})","(0,\"{\"\"(0,x)\"\"}\")","(1,{})"}'
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	run "$d" "${as[@]}" -c "$add" -c "EXECUTE $an($(rows_of "$et" '{ada,bo,cy,di,ed}' "$va"))" >/dev/null
=======
	run "$d" "${as[@]}" -c "$add" -c "EXECUTE $an('$et', '{ada,bo,cy,di,ed}', '$va')" >/dev/null
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	run "$d" "${as[@]}" -c "$add" -c "EXECUTE $an($(rows_of "$et" '{ada,bo,cy,di,ed}' "$va"))" >/dev/null
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	run "$d" "${as[@]}" -c "$add" -c "EXECUTE $an($(rows_of "$et" '{ada,bo,cy,di,ed}' "$va"))" >/dev/null
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	got=$(q people)
	want=$(printf '%s\n' '(0,"{(10)}",{})|ed|(1,{})' '(0,"{(30)}",{})|ada|(1,{})' '(1,{},{})|bo|(0,"{""(3,late)""}")' \
		'(2,{},"{(2)}")|cy|(1,{})' '(3,{},{})|di|(0,"{""(0,x)""}")')
	[ "$got" = "$want" ] || { printf 'pg19-qti: people answered:\n%s\nexpected:\n%s\n' "$got" "$want" >&2; exit 1; }
	[ "$(q longExtra | tr '\n' ' ')" = "ada cy di " ] || { echo "pg19-qti: longExtra did not select ada, cy, di by arm: $(q longExtra)" >&2; exit 1; }
	[ "$(q invalidPeople | tr '\n' ' ')" = "bo di " ] || { echo "pg19-qti: invalidPeople did not select bo, di by tag: $(q invalidPeople)" >&2; exit 1; }
	notes=$(q invalidNotes | tr '\n' ' ')
	[ "$notes" = "0|x|di 3|late|bo " ] || { echo "pg19-qti: invalidNotes did not read the invalid arm's fields as rows (bo 3 late, di 0 x): $notes" >&2; exit 1; }
	echo "pg19-qti: invalidNotes reads Validity's invalid arm as rows: one row a person in the arm, none outside it"
	echo "pg19-qti: sums' addPeople writes every arm, people reads each cell back, longExtra and invalidPeople select by arm and tag"
	# The nested sum: Allowance's cell composite and its extra arm's composite, read off the DDL.
	cell=$(sed -n 's/^CREATE DOMAIN "Sums"."Allowance" AS \([^ ]*\) .*/\1/p' "$g/sums.ddl.sql")
	arm=$(grep -F "CREATE TYPE $cell AS" "$g/sums.ddl.sql" | sed -n 's/.*c__1 \([^ ]*\)\[\]);$/\1/p')
	extra() { echo "ROW(0::\"Sums\".\"AllowanceTag\", ARRAY[ROW('$1', '$2'::\"Sums\".\"ExtendedTime\")::$arm])::\"Sums\".\"Allowance\""; }
	none="ROW(1::\"Sums\".\"AllowanceTag\", '{}'::$arm[])::\"Sums\".\"Allowance\""
	grant=$(stmt addGrants); gn=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$grant")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	run "$d" "${as[@]}" -c "$grant" -c "EXECUTE $gn($(rows_sql "ARRAY[$(extra late '(0,"{""(30)""}",{})'), $(extra sick '(3,{},{})'), $none]" "'{ada,bo,cy}'::text[]"))" >/dev/null
=======
	run "$d" "${as[@]}" -c "$grant" -c "EXECUTE $gn(ARRAY[$(extra late '(0,"{""(30)""}",{})'), $(extra sick '(3,{},{})'), $none], '{ada,bo,cy}')" >/dev/null
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	run "$d" "${as[@]}" -c "$grant" -c "EXECUTE $gn($(rows_sql "ARRAY[$(extra late '(0,"{""(30)""}",{})'), $(extra sick '(3,{},{})'), $none]" "'{ada,bo,cy}'::text[]"))" >/dev/null
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	run "$d" "${as[@]}" -c "$grant" -c "EXECUTE $gn($(rows_sql "ARRAY[$(extra late '(0,"{""(30)""}",{})'), $(extra sick '(3,{},{})'), $none]" "'{ada,bo,cy}'::text[]"))" >/dev/null
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	[ "$(q grants | wc -l)" = "3" ] || { echo "pg19-qti: grants did not read three grants back: $(q grants)" >&2; exit 1; }
	inner=$(run "$d" -c "SELECT string_agg(person || ':' || ((((allowance).c__1)[1]).c__1).c__0, ' ' ORDER BY person) FROM \"Sums\".\"Grant\" WHERE (allowance).c__0 = 0")
	[ "$inner" = "ada:0 bo:3" ] || { echo "pg19-qti: an extra allowance's inner ExtendedTime reads $inner" >&2; exit 1; }
	echo "pg19-qti: addGrants writes an Allowance holding an ExtendedTime in its arm, grants reads it back, the inner tag read through the arm"
	refused() { # refused <what> <ExtendedTime cell> <Validity cell>
		local out
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		out=$(run "$d" "${as[@]}" -c "$add" -c "EXECUTE $an($(rows_of "{\"$(sed 's/"/\\"/g' <<<"$2")\"}" '{zz}' "{\"$(sed 's/"/\\"/g' <<<"$3")\"}"))" 2>&1 || true)
=======
		out=$(run "$d" "${as[@]}" -c "$add" -c "EXECUTE $an('{\"$(sed 's/"/\\"/g' <<<"$2")\"}', '{zz}', '{\"$(sed 's/"/\\"/g' <<<"$3")\"}')" 2>&1 || true)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		out=$(run "$d" "${as[@]}" -c "$add" -c "EXECUTE $an($(rows_of "{\"$(sed 's/"/\\"/g' <<<"$2")\"}" '{zz}' "{\"$(sed 's/"/\\"/g' <<<"$3")\"}"))" 2>&1 || true)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		out=$(run "$d" "${as[@]}" -c "$add" -c "EXECUTE $an($(rows_of "{\"$(sed 's/"/\\"/g' <<<"$2")\"}" '{zz}' "{\"$(sed 's/"/\\"/g' <<<"$3")\"}"))" 2>&1 || true)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		grep -q 'violates check constraint "arms__check"' <<<"$out" || { printf 'pg19-qti: %s was not refused by its domain:\n%s\n' "$1" "$out" >&2; exit 1; }
	}
	refused "a none cell holding fixedMinutes' field" '(1,"{""(5)""}",{})' '(1,{})'
	refused "a cell holding two arms" '(0,"{""(5)""}","{""(2)""}")' '(1,{})'
	refused "a tag disagreeing with its present arm" '(2,"{""(5)""}",{})' '(1,{})'
	refused "an arm missing its field" '(0,{},{})' '(1,{})'
	refused "an arm of two elements" '(0,"{""(5)"",""(6)""}",{})' '(1,{})'
	refused "a NULL field" '(0,"{""()""}",{})' '(1,{})'
	refused "a field breaking its refinement" '(0,"{""(-1)""}",{})' '(1,{})'
	refused "an arm breaking its own check (change < 100)" '(1,{},{})' '(0,"{""(100,x)""}")'
	refused "a valid Validity holding invalid's fields" '(1,{},{})' '(1,"{""(1,x)""}")'
	refused "a note past 40 bytes" '(1,{},{})' "(0,\"{\"\"(1,$(printf 'x%.0s' $(seq 41)))\"\"}\")"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	out=$(run "$d" "${as[@]}" -c "$add" -c "EXECUTE $an($(rows_of '{"(9,{},{})"}' '{zz}' '{"(1,{})"}'))" 2>&1 || true)
	grep -q 'violates check constraint' <<<"$out" || { printf 'pg19-qti: an unknown tag code was not refused:\n%s\n' "$out" >&2; exit 1; }
	# the cell's text, its ExtendedTime never cast here: the generated call's own parameter is what refuses it
	bad="ROW(0, ARRAY[ROW('twice', '(0,\"{\"\"(5)\"\"}\",\"{\"\"(2)\"\"}\")'::text)])::text"
	out=$(run "$d" "${as[@]}" -c "$grant" -c "EXECUTE $gn($(rows_sql "ARRAY[$bad]" "'{zz}'::text[]"))" 2>&1 || true)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	out=$(run "$d" "${as[@]}" -c "$add" -c "EXECUTE $an('{\"(9,{},{})\"}', '{zz}', '{\"(1,{})\"}')" 2>&1 || true)
	grep -q 'violates check constraint' <<<"$out" || { printf 'pg19-qti: an unknown tag code was not refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(run "$d" "${as[@]}" -c "$grant" -c "EXECUTE $gn(ARRAY[$(extra twice '(0,"{""(5)""}","{""(2)""}")')], '{zz}')" 2>&1 || true)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	grep -q 'violates check constraint "arms__check"' <<<"$out" || { printf 'pg19-qti: an Allowance holding an ExtendedTime of two arms was not refused:\n%s\n' "$out" >&2; exit 1; }
	[ "$(run "$d" -c "SELECT count(*) FROM \"Sums\".\"Person\"")" = "5" ] || { echo "pg19-qti: a refused cell left a row behind" >&2; exit 1; }
	[ "$(run "$d" -c "SELECT count(*) FROM \"Sums\".\"Grant\"")" = "3" ] || { echo "pg19-qti: a refused grant left a row behind" >&2; exit 1; }
	echo "pg19-qti: every cell that is not exactly one arm is refused by its sum's domain"
fi

# A write-once lock group (fixtures/founded.desc: lock-pair's Shelf, writeOnce, Stock insert-only under it), each call
# as the login's principal: the transaction that founds a shelf may write there as often as it likes; a later
# transaction writing there is refused whole, 23503 under the founding table's key, the shelf in DETAIL; a writer racing
# a founder in flight waits for it, and is refused when it commits, or founds the shelf itself when it rolls back.
g="$here/golden/founded"
if required "$g/shelves.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install founded "$g/shelves.ddl.sql"
	a=$(sed -n 1p "$g/shelves.statements.sql"); an=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$a")
	# founded_call <sql after the PREPARE>: one session as the login's principal, its errors verbose.
	founded_call() {
		psql -X -q -A -t -d "$d" -v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Shelves__till"' \
			-c 'SET ROLE "r__Shelves__clerk"' -c "SET grizzle_r.claims = '{}'" -c "$a" -c "$1" 2>&1 || true
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	put() { echo "EXECUTE $an($(rows_of "{\"$1\"}" "{\"$2\"}"));"; }
=======
	put() { echo "EXECUTE $an('{\"$1\"}', '{\"$2\"}');"; }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	put() { echo "EXECUTE $an($(rows_of "{\"$1\"}" "{\"$2\"}"));"; }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	put() { echo "EXECUTE $an($(rows_of "{\"$1\"}" "{\"$2\"}"));"; }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	skus() { run "$d" -c "SELECT coalesce(string_agg(sku, ',' ORDER BY sku), '') FROM \"Shelves\".\"Stock\" WHERE shelf = '$1'"; }
	founded_refused() {
		if ! grep -q "ERROR:  23503: fd__Shelves__Shelf__pkey" <<<"$2" || ! grep -q "DETAIL:  {($3)}" <<<"$2"; then
			printf 'pg19-qti: %s is not refused at %s:\n%s\n' "$1" "$3" "$2" >&2
			exit 1
		fi
	}
	founded_accepted() {
		if grep -q "ERROR" <<<"$2"; then printf 'pg19-qti: %s was refused:\n%s\n' "$1" "$2" >&2; exit 1; fi
	}
	founded_accepted "the founding transaction" "$(founded_call "BEGIN; $(put s1 a) $(put s1 b) COMMIT;")"
	founded_refused "a later transaction" "$(founded_call "$(put s1 c)")" s1
	[ "$(skus s1)" = "a,b" ] || { printf 'pg19-qti: the founded shelf holds %s\n' "$(skus s1)" >&2; exit 1; }
	founded_accepted "a new shelf" "$(founded_call "$(put s2 a)")"
	# a call founds the keys of the rows it adds alone: an exact replay adds none, so it founds nothing and is refused
	# nothing, and a replay beside a row of a new shelf founds that shelf alone; one racing its founder waits, then adds
	# none
	founded_accepted "an exact replay in a later transaction" "$(founded_call "BEGIN; $(put s1 a) $(put s1 b) COMMIT;")"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	founded_accepted "a replay beside a new shelf" "$(founded_call "EXECUTE $an($(rows_of '{"s1","s5"}' '{"a","a"}'));")"
=======
	founded_accepted "a replay beside a new shelf" "$(founded_call "EXECUTE $an('{\"s1\",\"s5\"}', '{\"a\",\"a\"}');")"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	founded_accepted "a replay beside a new shelf" "$(founded_call "EXECUTE $an($(rows_of '{"s1","s5"}' '{"a","a"}'));")"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	founded_accepted "a replay beside a new shelf" "$(founded_call "EXECUTE $an($(rows_of '{"s1","s5"}' '{"a","a"}'));")"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	[ "$(skus s1)/$(skus s5)" = "a,b/a" ] || { printf 'pg19-qti: the replays left %s/%s\n' "$(skus s1)" "$(skus s5)" >&2; exit 1; }
	founded_refused "a late row at a shelf a replay founded" "$(founded_call "$(put s5 b)")" s5
	founded_call "BEGIN; $(put s6 a) SELECT pg_sleep(2); COMMIT;" >/dev/null &
	first=$!; sleep 0.5
	out=$(founded_call "$(put s6 a)"); wait $first
	founded_accepted "an exact replay racing its founder" "$out"
	[ "$(skus s6)" = "a" ] || { printf 'pg19-qti: the replay race left %s\n' "$(skus s6)" >&2; exit 1; }
	[ "$(run "$d" -c "SELECT count(*) FROM \"__grizzle__Shelves\".\"fd__Shelves__Shelf\" WHERE shelf IN ('s1', 's5', 's6')")" = "3" ] \
		|| { echo "pg19-qti: a replay founded a key twice or lost one" >&2; exit 1; }
	founded_call "BEGIN; $(put s3 a) SELECT pg_sleep(2); COMMIT;" >/dev/null &
	first=$!; sleep 0.5
	out=$(founded_call "$(put s3 b)"); wait $first
	founded_refused "a writer racing a founder that commits" "$out" s3
	[ "$(skus s3)" = "a" ] || { printf 'pg19-qti: the race left %s\n' "$(skus s3)" >&2; exit 1; }
	founded_call "BEGIN; $(put s4 a) SELECT pg_sleep(2); ROLLBACK;" >/dev/null &
	first=$!; sleep 0.5
	out=$(founded_call "$(put s4 b)"); wait $first
	founded_accepted "a writer after a founder that rolled back" "$out"
	[ "$(skus s4)" = "b" ] || { printf 'pg19-qti: the rolled-back race left %s\n' "$(skus s4)" >&2; exit 1; }
	echo "pg19-qti: a founded shelf holds its founding transaction's rows alone; an exact replay founds nothing and is accepted, a replay beside a new shelf founds it alone; a racing writer waits, then is refused or founds"
fi
# Keyed restriction (metis's PlanetScale triage, 14 Dec: the cutover loader read 581 million rows to answer a few
# hundred keys). The bound: a read restricted by its keys is O(keys * log n + rows returned), one btree descent per key;
# a declared scan reads all n. golden/scan: reviewsOfSkus, the loader's shape, reads Review for a set of skus; with
# 200,000 reviews stored and 300 skus asked, its generic plan seeks Review by its key once per sku (the index scan's
# loops are exactly the keys) and no node reads a table sequentially; products, its program's declared scan of
# Product, reads Product's rows once.
g="$here/golden/scan"
if required "$g/shop.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install scan "$g/shop.ddl.sql"
	seq 1 40000 | awk '{ print "p" $1 "\ts" $1 }' | run "$d" -c "COPY \"Shop\".\"Product\" FROM STDIN"
	seq 1 40000 | awk '{ for (j = 1; j <= 5; j++) print "a" j "\tb\tp" $1 "\ts" $1 }' \
		| run "$d" -c "COPY \"Shop\".\"Review\" FROM STDIN"
	run "$d" -c "ANALYZE"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	keyed=$(grep "PREPARE $(jq -r '.reviewsOfSkus[0]' "$g/shop.programs.json")(" "$g/shop.statements.sql")
	whole=$(sed -n 1p "$g/shop.statements.sql")
	kname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$keyed")
	wname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$whole")
	skus=$(rows_of "{$(seq -s, -f '"s%g"' 1 133 40000 | cut -d, -f1-300)}")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	keyed=$(grep "PREPARE [^(]*(\"Shop\".\"Sku\"\[\])" "$g/shop.statements.sql" | grep -v "SELECT \"__grizzle__" | head -1)
	whole=$(sed -n 1p "$g/shop.statements.sql")
	kname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$keyed")
	wname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$whole")
	skus="'{$(seq -s, -f '"s%g"' 1 133 40000 | cut -d, -f1-300)}'"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	asked=$(tr -cd , <<<"$skus" | wc -c); asked=$((asked + 1))
	as=(-c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan")
	plan=$(run "$d" "${as[@]}" -c "$keyed" -c "EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF) EXECUTE $kname($skus)")
	rows=$(run "$d" "${as[@]}" -c "$keyed" -c "EXECUTE $kname($skus)" | wc -l)
	if grep -q "Seq Scan\|Disabled: true" <<<"$plan" || ! grep -q "Index.*Scan using \"\{0,1\}Review__pkey\"\{0,1\} .*loops=$asked)" <<<"$plan" \
		|| [ "$rows" != $((asked * 5)) ]; then
		printf 'pg19-qti: reviewsOfSkus over %s skus is not one seek of Review__pkey per sku (%s rows):\n%s\n' "$asked" "$rows" "$plan" >&2
		exit 1
	fi
	echo "pg19-qti: reviewsOfSkus seeks Review__pkey once per key ($asked keys, $rows rows), no sequential scan"
	plan=$(run "$d" "${as[@]}" -c "$whole" -c "EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF) EXECUTE $wname")
	# Its cost is the one it states: Product's 40,000 rows read once, by the sequential scan its advice names. Its order
	# (name, sku) is no index's, so PostgreSQL builds no full index path for it: an advised walk of Product__pkey came back
	# disabled, a Seq Scan PostgreSQL could not avoid. No node of either plan is disabled: each is advised as it runs.
	if grep -q "Disabled: true" <<<"$plan" || ! grep -q "Seq Scan on \"Product\" .*(actual rows=40000.00 loops=1)" <<<"$plan"; then
		printf 'pg19-qti: products'"'"' declared scan is not one advised sequential scan of Product:\n%s\n' "$plan" >&2
		exit 1
	fi
	echo "pg19-qti: products' declared scan reads Product's 40000 rows once, by its advised sequential scan, no node disabled"
fi

# Boolean conjuncts (fixtures/bool-conjuncts.desc, lane R7 LOCATE, QTI's E4): a bare Boolean column, a bare Boolean
# parameter and `not` of each stand in a read's WHERE as conjuncts beside its key's equality, so each read seeks
# Product__pkey and the Boolean is the residual filter: onSale answers k1's row and not k2's, notOnSale the reverse, and
# whenFlag / whenNotFlag answer k1's row exactly when the flag is true / false.
g="$here/golden/bool-conjuncts"
if required "$g/shop.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install bools "$g/shop.ddl.sql"
	run "$d" -c "INSERT INTO \"Shop\".\"Product\" VALUES ('Apple', true, 'k1'), ('Pear', false, 'k2')"
	stmt() { # stmt <program>: its PREPARE line, by its one statement's name in the compiler's record (shop.programs.json)
		local s
		s=$(jq -er --arg p "$1" '.[$p] | if length == 1 then .[0] else error("not one statement") end' "$g/shop.programs.json") || { echo "pg19-qti: shop.programs.json names no one statement of $1" >&2; return 1; }
		grep -E "PREPARE ${s}( |\()" "$g/shop.statements.sql"
	}
	onSale=$(stmt onSale)
	notOnSale=$(stmt notOnSale)
	whenFlag=$(stmt whenFlag)
	whenNotFlag=$(stmt whenNotFlag)
	expect "onSale (on sale)" "$d" "$onSale" "'k1'" "Apple|k1" "Product__pkey"
	expect "onSale (not on sale)" "$d" "$onSale" "'k2'" "" "Product__pkey"
	expect "notOnSale (not on sale)" "$d" "$notOnSale" "'k2'" "Pear|k2" "Product__pkey"
	expect "notOnSale (on sale)" "$d" "$notOnSale" "'k1'" "" "Product__pkey"
	expect "whenFlag (true)" "$d" "$whenFlag" "true, 'k1'" "Apple|k1" "Product__pkey"
	expect "whenFlag (false)" "$d" "$whenFlag" "false, 'k1'" "" "Product__pkey"
	expect "whenNotFlag (false)" "$d" "$whenNotFlag" "false, 'k1'" "Apple|k1" "Product__pkey"
	expect "whenNotFlag (true)" "$d" "$whenNotFlag" "true, 'k1'" "" "Product__pkey"
fi

# Two strata (fixtures/strata.desc, lane N-STRATA): addReviewed inserts its products (stratum 0), then a review of `sku`
# read off Product (stratum 1), which reads the state stratum 0 left: a product the call itself adds is reviewed in the
# same call (strata reordered, or stratum 1 reading the state before the call, insert no review). A refusal in stratum 1
# (a review of that key and author already stored with another body: Review__pkey) refuses the whole call, so the
# product stratum 0 inserted is not stored either.
g="$here/golden/strata"
if required "$g/strata.ddl.sql"; then
	install strata "$g/strata.ddl.sql"
	call=$(grep -E "PREPARE $(jq -er '.addReviewed | if length == 1 then .[0] else error("not one statement") end' "$g/strata.programs.json")\(" "$g/strata.statements.sql")
	cname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$call")
	as=(-c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Strata__till"' -c 'SET ROLE "r__Strata__clerk"' -c "SET plan_cache_mode = force_generic_plan"
		-c "SET grizzle_r.claims = '{}'")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname('ann', 'good', $(rows_of '{"Tea"}' '{"s1"}'), 's1')" >/dev/null
=======
	run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname('ann', 'good', '{\"Tea\"}', '{\"s1\"}', 's1')" >/dev/null
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname('ann', 'good', $(rows_of '{"Tea"}' '{"s1"}'), 's1')" >/dev/null
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname('ann', 'good', $(rows_of '{"Tea"}' '{"s1"}'), 's1')" >/dev/null
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	got=$(run "$d" -c 'SELECT "sku", "author", "productName", "body" FROM "Strata"."Review" ORDER BY 1, 2')
	if [ "$got" != "s1|ann|Tea|good" ]; then
		printf 'pg19-qti: addReviewed did not review the product its first stratum added:\n%s\n' "$got" >&2
		exit 1
	fi
	echo "pg19-qti: addReviewed's second stratum reads the product its first stratum inserted"
	run "$d" -c "INSERT INTO \"Strata\".\"Review\" VALUES (now(), 'ann', 'stored', 'Cake', 's2')"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	refused=$(run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname('ann', 'other', $(rows_of '{"Cake"}' '{"s2"}'), 's2')" 2>&1 || true)
=======
	refused=$(run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname('ann', 'other', '{\"Cake\"}', '{\"s2\"}', 's2')" 2>&1 || true)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	refused=$(run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname('ann', 'other', $(rows_of '{"Cake"}' '{"s2"}'), 's2')" 2>&1 || true)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	refused=$(run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname('ann', 'other', $(rows_of '{"Cake"}' '{"s2"}'), 's2')" 2>&1 || true)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if ! grep -q 'Review__pkey' <<<"$refused"; then
		printf 'pg19-qti: addReviewed'"'"'s second stratum was not refused by Review__pkey:\n%s\n' "$refused" >&2
		exit 1
	fi
	left=$(run "$d" -c "SELECT count(*) FROM \"Strata\".\"Product\" WHERE \"sku\" = 's2'")
	if [ "$left" != "0" ]; then
		printf 'pg19-qti: a refusal in the second stratum left the first stratum'"'"'s product stored\n' >&2
		exit 1
	fi
	echo "pg19-qti: a refusal in addReviewed's second stratum refuses the whole call: its first stratum's product is not stored"
fi

# Join elimination by a commit-checked inclusion (lane R4-SNAP, fixture owned-setwise.desc, QTI's firstVisible over
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
# LiveOwner_in_DocumentKey): EntryOwner is mutable, so its inclusion (identifier, kind) in Entry is set-wise, checked at
# commit by probes of Entry, whose rows only arrive. firstVisible states `Entry{kind} ⋉ EntryOwner{identifier, owner}`
# take 3; a read call is a READ ONLY transaction, where the inclusion holds, so its statement reads EntryOwner alone.
# The contract, on the generated statement under its generic plan: its rows are the semijoin's, its plan holds no join
# and no Entry node, and EntryOwner is read by one Index (Only) Scan of (kind, owner, identifier) with Index Searches: 1,
# at most 3 rows. The same read as a write's read-back after a call that wrote EntryOwner keeps the join (the call's own
# rows are no committed state). Flip to the stored LiveOwner once stored derived relations install (B1 step 4).
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# LiveOwner_in_DocumentKey): LiveOwner is QTI's shape, a stored derived relation (OwnerClaim ▷ OwnerReleased, stored
# because firstOwnedOfKind takes it in order), so its inclusion (identifier, kind) in Entry is set-wise, checked at commit
# by probes of Entry, whose rows only arrive. firstVisible states `Entry{kind} ⋉ LiveOwner{identifier, owner}` take 3; a
# read call is a READ ONLY transaction, where the inclusion holds, so its statement reads LiveOwner's table alone. The
# contract, on the generated statement under its generic plan: its rows are the semijoin's, its plan holds no join and no
# Entry node, and LiveOwner is read by one Index (Only) Scan of (kind, owner, identifier) with Index Searches: 1, at most
# 3 rows. The same read as a write's read-back after a call that wrote OwnerClaim keeps the join (the call's own rows are
# no committed state). The rows are inserted into OwnerClaim and LiveOwner alike (a direct insert runs no maintenance).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
g="$here/golden/owned-setwise"
if required "$g/owned.ddl.sql"; then
	install owned "$g/owned.ddl.sql"
	# 2,000 entries over 10 kinds; every fifth owned, by 20 owners, each at its entry's (identifier, kind)
	run "$d" -c "INSERT INTO \"Owned\".\"Entry\" SELECT i % 7 = 0, 'e' || lpad(i::text, 5, '0'), i % 10 FROM generate_series(1, 2000) i" \
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		-c "INSERT INTO \"Owned\".\"EntryOwner\" SELECT \"identifier\", \"kind\", 'o' || (substr(\"identifier\", 2)::int % 20) FROM \"Owned\".\"Entry\" WHERE substr(\"identifier\", 2)::int % 5 = 0" \
=======
		-c "INSERT INTO \"Owned\".\"OwnerClaim\" SELECT \"identifier\", \"kind\", 'o' || (substr(\"identifier\", 2)::int % 20) FROM \"Owned\".\"Entry\" WHERE substr(\"identifier\", 2)::int % 5 = 0" \
		-c "INSERT INTO \"Owned\".\"LiveOwner\" SELECT \"identifier\", \"kind\", \"owner\" FROM \"Owned\".\"OwnerClaim\"" \
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		-c "INSERT INTO \"Owned\".\"OwnerClaim\" SELECT \"identifier\", \"kind\", 'o' || (substr(\"identifier\", 2)::int % 20) FROM \"Owned\".\"Entry\" WHERE substr(\"identifier\", 2)::int % 5 = 0" \
		-c "INSERT INTO \"Owned\".\"LiveOwner\" SELECT \"identifier\", \"kind\", \"owner\" FROM \"Owned\".\"OwnerClaim\"" \
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		-c "INSERT INTO \"Owned\".\"OwnerClaim\" SELECT \"identifier\", \"kind\", 'o' || (substr(\"identifier\", 2)::int % 20) FROM \"Owned\".\"Entry\" WHERE substr(\"identifier\", 2)::int % 5 = 0" \
		-c "INSERT INTO \"Owned\".\"LiveOwner\" SELECT \"identifier\", \"kind\", \"owner\" FROM \"Owned\".\"OwnerClaim\"" \
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		-c "ANALYZE"
	# stmt_of <program>: the PREPARE line of the statement a generated read or write-back names
	stmt_of() {
		local n
		n=$(grep "^export const owned_reader_app_reader_$1:" "$g/owned.schema.g.ts" | grep -o 's__[a-z0-9]*' | tail -1)
		grep "PREPARE $n(" "$g/owned.statements.sql"
	}
	visible=$(stmt_of firstVisible)
	vname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$visible")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	want=$(run "$d" -c "SELECT e.\"identifier\" FROM \"Owned\".\"Entry\" e WHERE e.\"kind\" = 5 AND EXISTS (SELECT 1 FROM \"Owned\".\"EntryOwner\" o WHERE o.\"identifier\" = e.\"identifier\" AND o.\"owner\" = 'o5') ORDER BY 1 LIMIT 3")
=======
	want=$(run "$d" -c "SELECT e.\"identifier\" FROM \"Owned\".\"Entry\" e WHERE e.\"kind\" = 5 AND EXISTS (SELECT 1 FROM \"Owned\".\"LiveOwner\" o WHERE o.\"identifier\" = e.\"identifier\" AND o.\"owner\" = 'o5') ORDER BY 1 LIMIT 3")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	want=$(run "$d" -c "SELECT e.\"identifier\" FROM \"Owned\".\"Entry\" e WHERE e.\"kind\" = 5 AND EXISTS (SELECT 1 FROM \"Owned\".\"LiveOwner\" o WHERE o.\"identifier\" = e.\"identifier\" AND o.\"owner\" = 'o5') ORDER BY 1 LIMIT 3")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	want=$(run "$d" -c "SELECT e.\"identifier\" FROM \"Owned\".\"Entry\" e WHERE e.\"kind\" = 5 AND EXISTS (SELECT 1 FROM \"Owned\".\"LiveOwner\" o WHERE o.\"identifier\" = e.\"identifier\" AND o.\"owner\" = 'o5') ORDER BY 1 LIMIT 3")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	gen=(-c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$visible")
	got=$(run "$d" "${gen[@]}" -c "EXECUTE $vname(5, 'o5')")
	if [ -z "$want" ] || [ "$got" != "$want" ]; then
		printf 'pg19-qti: firstVisible answered:\n%s\nthe semijoin answers:\n%s\n' "$got" "$want" >&2
		exit 1
	fi
	plan=$(run "$d" "${gen[@]}" -c "EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF) EXECUTE $vname(5, 'o5')")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	scans=$(grep -cE 'Index (Only )?Scan using "?EntryOwner__kind__owner__identifier__idx"? on "?EntryOwner"?' <<<"$plan" || true)
	if grep -qE 'Join|Nested Loop|Hash|Merge|SubPlan|InitPlan|Seq Scan|on "?Entry"? ' <<<"$plan" || [ "$scans" != "1" ] \
		|| [ "$(grep -c 'Index Searches: 1$' <<<"$plan")" != "1" ] || grep -qE 'Index Searches: ([02-9]|[1-9][0-9])' <<<"$plan"; then
		printf 'pg19-qti: firstVisible is not one seek of EntryOwner (kind, owner, identifier):\n%s\n%s\n' "$visible" "$plan" >&2
		exit 1
	fi
	echo "pg19-qti: firstVisible reads EntryOwner alone, one index search, no join; its plan:"
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	scans=$(grep -cE 'Index (Only )?Scan using "?LiveOwner__kind__owner__identifier__idx"? on "?LiveOwner"?' <<<"$plan" || true)
	if grep -qE 'Join|Nested Loop|Hash|Merge|SubPlan|InitPlan|Seq Scan|on "?Entry"? ' <<<"$plan" || [ "$scans" != "1" ] \
		|| [ "$(grep -c 'Index Searches: 1$' <<<"$plan")" != "1" ] || grep -qE 'Index Searches: ([02-9]|[1-9][0-9])' <<<"$plan"; then
		printf 'pg19-qti: firstVisible is not one seek of LiveOwner (kind, owner, identifier):\n%s\n%s\n' "$visible" "$plan" >&2
		exit 1
	fi
	# read as its caller reads it: the reader role holds what it needs of the stored table
	byreader=$(run "$d" -c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Owned__owned_reader_app"' -c 'SET ROLE "r__Owned__owned_reader_app_reader"' -c "SET grizzle_r.claims = '{}'" -c "SET plan_cache_mode = force_generic_plan" -c "$visible" -c "EXECUTE $vname(5, 'o5')" 2>&1 || true)
	[ "$byreader" = "$want" ] || { printf 'pg19-qti: firstVisible as its reader role answered:\n%s\n' "$byreader" >&2; exit 1; }
	echo "pg19-qti: firstVisible reads LiveOwner's table alone, one index search, no join; its plan:"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	echo "$plan"
	# the read-back runs in the write's function, after its insert: its statement there
	call=$(stmt_of claimThenFirstVisible)
	fn=$(sed -n 's/.*"__grizzle__Owned"\.\(w__[a-z0-9]*\)(.*/\1/p' <<<"$call")
	back=$(grep "^CREATE FUNCTION \"__grizzle__Owned\".$fn(" "$g/owned.ddl.sql")
	if [ -z "$fn" ] || ! grep -q '"Owned"."Entry" AS ' <<<"$back"; then
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		printf 'pg19-qti: claimThenFirstVisible'"'"'s read-back read EntryOwner alone after its call wrote EntryOwner:\n%s\n' "$back" >&2
		exit 1
	fi
	echo "pg19-qti: claimThenFirstVisible's read-back, after its call wrote EntryOwner, keeps the semijoin"
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		printf 'pg19-qti: claimThenFirstVisible'"'"'s read-back read LiveOwner alone after its call wrote OwnerClaim:\n%s\n' "$back" >&2
		exit 1
	fi
	echo "pg19-qti: claimThenFirstVisible's read-back, after its call wrote OwnerClaim, keeps the semijoin"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	# Every statement parses as the runtime sends it, by the extended protocol's Parse with no parameter type
	# (packages/run): each `$n` it binds is one its text reads, cast to its type. claimThenFirstVisible's and
	# noteThenFirstVisible's read-backs bind only the call's parameters they read; bound to every one (the relation
	# arrays the call wrote), Parse failed 42P18 at the first array no term of theirs typed.
	while IFS= read -r line || [ -n "$line" ]; do
		name=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$line")
		text=$(perl -pe 's/^.*?PREPARE [^ (]+(\(.*?\))? AS //; s/;\s*$//' <<<"$line")
		if ! out=$(printf '%s \\parse %s\n' "$text" "$name" | run "$d" 2>&1); then
			printf 'pg19-qti: %s does not parse with no parameter type:\n%s\n%s\n' "$name" "$out" "$line" >&2
			exit 1
		fi
	done < "$g/owned.statements.sql"
	echo "pg19-qti: every owned statement parses with no parameter type, each \$n one its text reads"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 080817ee0e3bf3f1e1ca70d78158793a4d4a0ff3:.jjconflict-side-0/compiler/lower/test/pg19-qti.sh
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	# LiveOwner kept by the write: claimThenFirstVisible's call inserts OwnerClaim rows, and LiveOwner's maintenance
	# (OwnerClaim ▷ OwnerReleased, reached by the claimed identifiers) leaves it exactly its definition, every nested
	# statement a seek (LiveOwner by its key), none a Seq Scan
	cname=$(grep -o '"owned_reader_app_reader_claimThenFirstVisible"[^}]*calls: { owned_reader_app_reader: { statement: { name: "s__[a-z0-9]*"' "$g/owned.schema.g.ts" | sed -n 's/.*name: "\(s__[a-z0-9]*\)"$/\1/p')
	claim=$(grep "PREPARE $cname(" "$g/owned.statements.sql")
	[ -n "$claim" ] || { echo "pg19-qti: claimThenFirstVisible's call is missing from the goldens" >&2; exit 1; }
	run "$d" -c "INSERT INTO \"Owned\".\"OwnerReleased\" VALUES ('e00010')"
	run "$d" -c "DELETE FROM \"Owned\".\"LiveOwner\" WHERE identifier = 'e00010'"
	live_equal() { # live_equal <after what>: LiveOwner is exactly OwnerClaim ▷ OwnerReleased
		local diff
		diff=$(run "$d" -c "SELECT 'stored', * FROM (SELECT identifier, kind, owner FROM \"Owned\".\"LiveOwner\" EXCEPT SELECT identifier, kind, owner FROM \"Owned\".\"OwnerClaim\" c WHERE NOT EXISTS (SELECT 1 FROM \"Owned\".\"OwnerReleased\" r WHERE r.identifier = c.identifier)) x
		                    UNION ALL SELECT 'defined', * FROM (SELECT identifier, kind, owner FROM \"Owned\".\"OwnerClaim\" c WHERE NOT EXISTS (SELECT 1 FROM \"Owned\".\"OwnerReleased\" r WHERE r.identifier = c.identifier) EXCEPT SELECT identifier, kind, owner FROM \"Owned\".\"LiveOwner\") y")
		[ -z "$diff" ] || { printf 'pg19-qti: after %s LiveOwner differs from its definition:\n%s\n' "$1" "$diff" >&2; exit 1; }
	}
	live_equal "the fill"
	cn=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$claim")
	out=$(psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c "LOAD 'auto_explain'" \
		-c "SET auto_explain.log_min_duration = 0" -c "SET auto_explain.log_nested_statements = on" -c "SET client_min_messages = log" \
		-c 'SET ROLE "l__Owned__owned_reader_app"' -c 'SET ROLE "r__Owned__owned_reader_app_reader"' -c "SET grizzle_r.claims = '{}'" \
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		-c "$claim" -c "EXECUTE $cn(1, 'o9', $(rows_of '{"e00001","e00011"}' '{1,1}' '{"o9","o9"}'))" 2>&1)
=======
		-c "$claim" -c "EXECUTE $cn(1, 'o9', '{\"e00001\",\"e00011\"}', '{1,1}', '{\"o9\",\"o9\"}')" 2>&1)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		-c "$claim" -c "EXECUTE $cn(1, 'o9', $(rows_of '{"e00001","e00011"}' '{1,1}' '{"o9","o9"}'))" 2>&1)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		-c "$claim" -c "EXECUTE $cn(1, 'o9', $(rows_of '{"e00001","e00011"}' '{1,1}' '{"o9","o9"}'))" 2>&1)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if grep -q "ERROR" <<<"$out" || grep -q "Seq Scan" <<<"$out" \
		|| ! grep -q 'Index.*Scan using "\{0,1\}LiveOwner__pkey"\{0,1\} on "\{0,1\}LiveOwner"\{0,1\} ' <<<"$out"; then
		printf 'pg19-qti: claimThenFirstVisible did not keep LiveOwner by its key:\n%s\n' "$out" >&2
		exit 1
	fi
	live_equal "claimThenFirstVisible's claims of e00001 and e00011"
	[ "$(run "$d" -c "SELECT count(*) FROM \"Owned\".\"LiveOwner\" WHERE identifier IN ('e00001', 'e00011') AND owner = 'o9'")" = 2 ] \
		|| { echo "pg19-qti: LiveOwner lacks the claimed rows" >&2; exit 1; }
	echo "pg19-qti: LiveOwner, stored, equals OwnerClaim ▷ OwnerReleased after claimThenFirstVisible, its maintenance seeking every table"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 2704090b39281813e613957ec388bf65ccd99f35:compiler/lower/test/pg19-qti.sh
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fi

# The marks (golden/marks, lane MARK: QTI's putAdvanced heads `g.cond(r.semijoin(..), ..)`, here keyed by the outer
# row): a head stating a test as a value prints it in its select list as `EXISTS (SELECT 1 FROM t AS g_o WHERE .. OFFSET
# 0)`, its own SubPlan. The contract, on each generated statement under its generic plan: its rows are the reference
# query's; each mark is a SubPlan exists_k run once per output row, its inner relation one Index Scan by its key with an
# Index Cond, as many loops and index searches as rows; never a hashed SubPlan, an AlternativeSubPlan (the OFFSET 0
# fence: PostgreSQL's simplify_EXISTS_query declines it, so no exists_to_any alternative is planned) or a Seq Scan. The
# bound: one B-tree descent per output row per mark.
g="$here/golden/marks"
if required "$g/owned.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install marks "$g/owned.ddl.sql"
	# 2,000 entries over 10 kinds; every fifth owned, every third blocked, every seventh flagged
	run "$d" -c "INSERT INTO \"Owned\".\"Entry\" (\"flagged\", \"identifier\", \"kind\") SELECT i % 7 = 0, 'e' || lpad(i::text, 5, '0'), i % 10 FROM generate_series(1, 2000) i" \
		-c "INSERT INTO \"Owned\".\"EntryOwner\" (\"identifier\", \"owner\") SELECT \"identifier\", 'o' || (substr(\"identifier\", 2)::int % 20) FROM \"Owned\".\"Entry\" WHERE substr(\"identifier\", 2)::int % 5 = 0" \
		-c "INSERT INTO \"Owned\".\"Blocked\" (\"identifier\") SELECT \"identifier\" FROM \"Owned\".\"Entry\" WHERE substr(\"identifier\", 2)::int % 3 = 0" \
		-c "ANALYZE"
	marked() {
		local name=$1 marks=$2 reference=$3 n stmt sname want got plan rows k
		n=$(grep "^export const owned_reader_app_reader_$name:" "$g/owned.schema.g.ts" | grep -o 's__[a-z0-9]*' | tail -1)
		stmt=$(grep "PREPARE $n(" "$g/owned.statements.sql")
		sname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$stmt")
		want=$(run "$d" -c "$reference" | sort)
		gen=(-c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$stmt")
		got=$(run "$d" "${gen[@]}" -c "EXECUTE $sname(5)" | sort)
		if [ -z "$want" ] || [ "$got" != "$want" ]; then
			printf 'pg19-qti: %s answered:\n%s\nthe reference answers:\n%s\n' "$name" "$got" "$want" >&2
			exit 1
		fi
		rows=$(wc -l <<<"$want")
		plan=$(run "$d" "${gen[@]}" -c "EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF) EXECUTE $sname(5)")
		if grep -qiE 'hashed|Alternative|Seq Scan' <<<"$plan"; then
			printf 'pg19-qti: %s plans a mark as a hashed or whole read:\n%s\n%s\n' "$name" "$stmt" "$plan" >&2
			exit 1
		fi
		for k in $(seq "$marks"); do
			grep -qE "SubPlan exists_$k\b" <<<"$plan" || { printf 'pg19-qti: %s has no SubPlan exists_%s:\n%s\n' "$name" "$k" "$plan" >&2; exit 1; }
		done
		# each mark's probe: one Index Scan of its relation by its key with an Index Cond, one index search a loop, at most
		# one loop an output row (a CASE's later conjunct runs only where the earlier holds)
		probes=$(awk -v rows="$rows" '/Index (Only )?Scan using "?(EntryOwner|Blocked)__pkey"?/ {
			match($0, /loops=[0-9]+/); l = substr($0, RSTART + 6, RLENGTH - 6); getline; c = $0; getline; s = $0
			sub(/.*Index Searches: /, "", s); if (c ~ /Index Cond: / && s == l && l + 0 <= rows + 0) n++ } END { print n + 0 }' <<<"$plan")
		if [ "$probes" != "$marks" ]; then
			printf 'pg19-qti: %s does not probe each mark'"'"'s key at most once per row (%s rows):\n%s\n%s\n' "$name" "$rows" "$stmt" "$plan" >&2
			exit 1
		fi
		echo "pg19-qti: $name prints $marks mark(s), each at most one keyed probe per row ($rows rows); its plan:"
		echo "$plan"
	}
	marked ownedMark 1 "SELECT e.\"identifier\", EXISTS (SELECT 1 FROM \"Owned\".\"EntryOwner\" o WHERE o.\"identifier\" = e.\"identifier\") FROM \"Owned\".\"Entry\" e WHERE e.\"kind\" = 5"
	marked unblockedMark 1 "SELECT e.\"identifier\", e.\"flagged\" AND NOT EXISTS (SELECT 1 FROM \"Owned\".\"Blocked\" b WHERE b.\"identifier\" = e.\"identifier\") FROM \"Owned\".\"Entry\" e WHERE e.\"kind\" = 5"
	marked twoMarks 3 "SELECT e.\"identifier\", EXISTS (SELECT 1 FROM \"Owned\".\"EntryOwner\" o WHERE o.\"identifier\" = e.\"identifier\"), EXISTS (SELECT 1 FROM \"Owned\".\"EntryOwner\" o WHERE o.\"identifier\" = e.\"identifier\") AND NOT EXISTS (SELECT 1 FROM \"Owned\".\"Blocked\" b WHERE b.\"identifier\" = e.\"identifier\") FROM \"Owned\".\"Entry\" e WHERE e.\"kind\" = 5"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	# A closed mark (anyHeld: `held` is whether heldOf, a union of two rules of two relations each bound by the call's
	# parameters alone, holds a row; QTI's putAdvanced marks its PUT's facts so): its statement's shared test,
	# a one-row CTE over the union (UNION ALL), read once as the InitPlan exists_1, never per row. The contract: its rows
	# are the reference query's; InitPlan exists_1, run once (its node loops=1), and no SubPlan, no Seq Scan, no hashed or
	# alternative plan, no sort or aggregate over the union; and every advice item the statement carries matches its plan.
	# The bound: the
	# union's keyed reads once per statement, then one row per Entry row.
	n=$(grep "^export const owned_reader_app_reader_anyHeld:" "$g/owned.schema.g.ts" | grep -o 's__[a-z0-9]*' | tail -1)
	stmt=$(grep "PREPARE $n(" "$g/owned.statements.sql")
	sname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$stmt")
	want=$(run "$d" -c "SELECT EXISTS (SELECT 1 FROM \"Owned\".\"Entry\" x JOIN \"Owned\".\"Blocked\" b ON b.\"identifier\" = x.\"identifier\" WHERE x.\"kind\" = 5 UNION SELECT 1 FROM \"Owned\".\"EntryOwner\" o JOIN \"Owned\".\"Entry\" y ON y.\"identifier\" = o.\"identifier\" WHERE o.\"owner\" = 'o5' AND y.\"flagged\"), e.\"identifier\" FROM \"Owned\".\"Entry\" e WHERE e.\"kind\" = 5" | sort)
	gen=(-c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$stmt")
	got=$(run "$d" "${gen[@]}" -c "EXECUTE $sname(5, 'o5')" | sort)
	if [ -z "$want" ] || [ "$got" != "$want" ]; then
		printf 'pg19-qti: anyHeld answered:\n%s\nthe reference answers:\n%s\n' "$got" "$want" >&2
		exit 1
	fi
	plan=$(run "$d" "${gen[@]}" -c "EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF) EXECUTE $sname(5, 'o5')")
	if ! grep -qE 'InitPlan exists_1\b' <<<"$plan" || grep -qiE 'SubPlan|hashed|Alternative|Seq Scan|Sort|HashAggregate|Unique' <<<"$plan" \
		|| [ "$(awk '/InitPlan exists_1/ { getline; print ($0 ~ /loops=1\)/) ? "once" : "again" }' <<<"$plan")" != "once" ]; then
		printf 'pg19-qti: anyHeld does not read its closed side once, as an InitPlan, unsorted:\n%s\n%s\n' "$stmt" "$plan" >&2
		exit 1
	fi
	advice=$(sed -n "s/^SET pg_plan_advice.advice = \(.*\); PREPARE .*/SET pg_plan_advice.advice = \1/p" <<<"$stmt")
	query=$(sed -n 's/.*PREPARE [^ ]*([^)]*) AS \(.*\);$/\1/p' <<<"$stmt" | sed -e 's/\$1::int8/5::int8/g' -e "s/\\\$2::text/'o5'::text/g")
	feedback=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "$advice" -c "EXPLAIN (COSTS OFF, PLAN_ADVICE) $query")
	if ! grep -q '/\* matched \*/' <<<"$feedback" || grep -qE 'not matched|failed|inapplicable|partially' <<<"$feedback"; then
		printf 'pg19-qti: anyHeld'"'"'s advice is not every item matched:\n%s\n' "$feedback" >&2
		exit 1
	fi
	echo "pg19-qti: anyHeld reads its closed union once, InitPlan exists_1, every advice item matched; its plan:"
	echo "$plan"
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fi

# A key over selected rows (golden/partial-key, lane R4-SCAN, E3: QTI's ChoiceRename shape): Product's featuredName is
# its name unique among its featured rows alone. Its DDL is a partial unique index, CREATE UNIQUE INDEX ... WHERE its
# selection; two featured products of one name are refused 23505 under the index's name, and products of one name of
# which at most one is featured are each stored.
g="$here/golden/partial-key"
if required "$g/shop.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install partial_key "$g/shop.ddl.sql"
	def=$(run "$d" -c "SELECT pg_catalog.pg_get_indexdef(i.indexrelid) FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid WHERE c.relname = 'Product__featuredName__key'")
	if ! grep -q 'CREATE UNIQUE INDEX "Product__featuredName__key" ON "Shop"."Product" USING btree (name) WHERE (featured = true)' <<<"$def"; then
		printf 'pg19-qti: featuredName is not a partial unique index on Product (name) WHERE featured:\n%s\n' "$def" >&2
		exit 1
	fi
	run "$d" -c "INSERT INTO \"Shop\".\"Product\" (featured, name, sku) VALUES (true, 'Tea', 's1'), (false, 'Tea', 's2'), (false, 'Tea', 's3'), (true, 'Cake', 's4')"
	dup=$(run "$d" -c "INSERT INTO \"Shop\".\"Product\" (featured, name, sku) VALUES (true, 'Tea', 's5')" 2>&1 || true)
	if ! grep -q 'Product__featuredName__key' <<<"$dup" || ! grep -q 'duplicate key' <<<"$dup"; then
		printf 'pg19-qti: a second featured Tea was not refused under Product__featuredName__key:\n%s\n' "$dup" >&2
		exit 1
	fi
	[ "$(run "$d" -c "SELECT count(*) FROM \"Shop\".\"Product\" WHERE name = 'Tea'")" = "3" ] \
		|| { echo "pg19-qti: products of one name, at most one featured, were not each stored" >&2; exit 1; }
	echo "pg19-qti: featuredName is a partial unique index: a second featured Tea is refused under its name, unfeatured Teas are stored"
fi

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
# den's Due (golden/den-due, lane R4-WIDTH2: den's sweeps flow carved to its one Due read): a limited union of two
# ordered arms, each its tests' keyed probes stacked above the relation they seek by (Plan.Node paramsReachable), each
# arm walked in due order by its kind's (kind, due) index (Task's for ReadyFirst, Requeue's for ReadyAgain) under its
# LIMIT. Under its advice, over 200k tasks, 20k requeues and 50k pausings, no table is read by a Seq Scan, every
# Requeue, Claim, Result, Root and Resumption read is a seek (an Index Cond on its key per row), never the whole
# relation per task, and nothing is sorted whole: an arm's only sort is an Incremental Sort of its rows of one due.
# Open, owned by DEN-LIVE-CLAIMS, so this tightens when it lands: Pausing is walked over every pausing of the flow's one
# pause target (Paused = Pausing ▷ Resumption reads the target's whole history until the paused fact is stored or
# keyed by its tip).
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# den's Due (golden/den-due, lane R4-WIDTH2: den's sweeps flow carved to its Due read and the writes keeping its stored
# ReadyFirst and ReadyAgain): a limited union of two ordered arms, each walked in due order by its stored relation's
# (kind, due) index under its LIMIT, each walked row's pause test one probe of Root's key and one of Paused's (the
# paused target as a row, keyed by it). Under its advice, over 200k tasks and 20k requeues, no table is read by a Seq
# Scan, every Ready, Root and Paused read is a seek, nothing is sorted whole (an arm's only sort is an Incremental Sort
# of its rows of one due), and the read is held to its bound, run under a statement_timeout so a regression fails
# fast: each arm reads at most its limit plus the rows of the due it stops in (the ties its Incremental Sort orders),
# and every index search is that walk's or one of its two probes per row read.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
g="$here/golden/den-due"
if required "$g/jobs.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install den_due "$g/jobs.ddl.sql"
	run "$d" -c "INSERT INTO \"Jobs\".\"SweepsRoot\" SELECT now(), 0, sha256(int8send(i)) FROM generate_series(1, 1000) i" \
		-c "INSERT INTO \"Jobs\".\"SweepsTask\" SELECT now() - (i % 1000) * interval '1 second' + (i % 7) * interval '1 hour', 0, sha256(int8send(i % 1000 + 1)), sha256(int8send(-i)) FROM generate_series(1, 200000) i" \
		-c "INSERT INTO \"Jobs\".\"SweepsRequeue\" (attempt, due, kind, root, task) SELECT sha256(int8send(i * 3)), now() - (i % 500) * interval '1 second', 0, sha256(int8send(i % 1000 + 1)), sha256(int8send(-i)) FROM generate_series(1, 200000, 10) i" \
		-c "INSERT INTO \"Jobs\".\"SweepsPausing\" SELECT now(), 0, t FROM generate_series(0, 50000) t" \
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		-c "INSERT INTO \"Jobs\".\"SweepsResumption\" SELECT now(), t + 1, 0, t FROM generate_series(0, 49999) t" \
		-c "ANALYZE"
	prepare=$(sed -n 1p "$g/jobs.statements.sql")
	name=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$prepare")
	plan=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$prepare" -c "EXPLAIN (COSTS OFF) EXECUTE $name(10)")
	if grep -q "Seq Scan" <<<"$plan"; then
		printf 'pg19-qti: Due reads a table by a Seq Scan:\n%s\n' "$plan" >&2
		exit 1
	fi
	if grep -qE '^[[:space:]]*(->[[:space:]]+)?Sort$' <<<"$plan" \
		|| { grep -q 'Incremental Sort' <<<"$plan" && grep 'Presorted Key:' <<<"$plan" | grep -qv '\.due$'; }; then
		printf 'pg19-qti: Due sorts more than one due'"'"'s rows:\n%s\n' "$plan" >&2
		exit 1
	fi
	for rel in SweepsRequeue SweepsClaim SweepsResult SweepsRoot SweepsResumption; do
		unsought=$(awk -v rel="$rel" '/Scan .* on "'"$rel"'"/ { scan = 1; next } scan && /Index Cond:/ { scan = 0; next } scan { print "unsought"; scan = 0 } END { if (scan) print "unsought" }' <<<"$plan")
		if [ -n "$unsought" ] || ! grep -q "on \"$rel\"" <<<"$plan"; then
			printf 'pg19-qti: Due reads %s without a seek on its key:\n%s\n' "$rel" "$plan" >&2
			exit 1
		fi
<<<<<<< 080817ee0e3bf3f1e1ca70d78158793a4d4a0ff3:.jjconflict-side-0/compiler/lower/test/pg19-qti.sh
=======
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		-c "INSERT INTO \"Jobs\".\"SweepsResumption\" SELECT now(), t + 1, 0, t FROM generate_series(0, 50000) t"
	# the stored ReadyFirst and ReadyAgain filled from their definitions, as their migration fills them (a direct load
	# runs no maintenance)
	ready_first=$(grep '^INSERT INTO "Jobs"."SweepsReadyFirst"' "$g/jobs.ddl.sql"); ready_again=$(grep '^INSERT INTO "Jobs"."SweepsReadyAgain"' "$g/jobs.ddl.sql")
	[ -n "$ready_first" ] && [ -n "$ready_again" ] || { echo "pg19-qti: den-due's stored relations are not filled by its DDL" >&2; exit 1; }
	run "$d" -c "$ready_first" -c "$ready_again" -c "ANALYZE"
	prepare=$(sed -n 1p "$g/jobs.statements.sql")
	name=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$prepare")
	limit=10
	# due_bound <what>: Due under its advice and a statement_timeout, its EXPLAIN (ANALYZE, BUFFERS) held to the bound
	due_bound() {
		local plan arm ties walked searches bound
		plan=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "SET statement_timeout = '5s'" -c "$prepare" \
			-c "EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF) EXECUTE $name($limit)" 2>&1 || true)
		if grep -q 'canceling statement due to statement timeout' <<<"$plan"; then
			printf 'pg19-qti: Due %s ran past its 5 s statement_timeout%s\n' "$1" "$2" >&2
			exit 1
		fi
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		if grep -q "Seq Scan" <<<"$plan"; then
			printf 'pg19-qti: Due %s reads a table by a Seq Scan:\n%s\n' "$1" "$plan" >&2
			exit 1
		fi
		if grep -qE '^[[:space:]]*(->[[:space:]]+)?Sort \(actual' <<<"$plan" \
			|| { grep -q 'Incremental Sort' <<<"$plan" && grep 'Presorted Key:' <<<"$plan" | grep -qv '\.due$'; }; then
			printf 'pg19-qti: Due %s sorts more than one due'"'"'s rows:\n%s\n' "$1" "$plan" >&2
			exit 1
		fi
		searches=0
		for arm in SweepsReadyAgain SweepsReadyFirst; do
			# the most rows one due holds among the ready rows: the ties an arm reads past its limit
			ties=$(run "$d" -c "SELECT coalesce(max(n), 0) FROM (SELECT count(*) AS n FROM \"Jobs\".\"$arm\" WHERE due <= now() GROUP BY due) x")
			walked=$(awk '/Index Scan using "'"$arm"'__kind__due__idx"/ { match($0, /actual rows=[0-9.]+/); print substr($0, RSTART + 12, RLENGTH - 12); exit }' <<<"$plan")
			bound=$((limit + ties))
			if [ -z "$walked" ] || [ "${walked%.*}" -gt "$bound" ]; then
				printf 'pg19-qti: Due %s walks %s rows of %s, over its limit %d plus one due'"'"'s %d rows%s:\n%s\n' "$1" "${walked:-no}" "$arm" "$limit" "$ties" "$2" "$plan" >&2
				exit 1
			fi
			searches=$((searches + 1 + 2 * bound))
		done
		total=$(grep -o 'Index Searches: [0-9]*' <<<"$plan" | awk '{ s += $3 } END { print s + 0 }')
		if [ "$total" -gt "$searches" ]; then
			printf 'pg19-qti: Due %s makes %d index searches, over its %d (a walk and two probes per row read, per arm)%s:\n%s\n' "$1" "$total" "$searches" "$2" "$plan" >&2
			exit 1
		fi
	}
	due_bound "over unpaused roots" ""
	byreader=$(run "$d" -c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Jobs__worker"' -c 'SET ROLE "r__Jobs__app"' -c "SET grizzle_r.claims = '{}'" -c "$prepare" -c "EXECUTE $name($limit)" 2>&1 || true)
	asowner=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "$prepare" -c "EXECUTE $name($limit)")
	if grep -q ERROR <<<"$byreader" || [ "$byreader" != "$asowner" ]; then printf 'pg19-qti: Due as its reader role answered:\n%s\nnot, as the owner reads it:\n%s\n' "$byreader" "$asowner" >&2; exit 1; fi
	[ "$(wc -l <<<"$asowner")" = "$limit" ] || { printf 'pg19-qti: Due over unpaused roots answered not its %d rows:\n%s\n' "$limit" "$asowner" >&2; exit 1; }
	echo "pg19-qti: den's Due walks each stored Ready relation for its limit's rows, two key probes a row, scanning no table and sorting nothing whole"
	# den's writes keep the stored ReadyFirst (Task ▷ Claim ▷ Result) and ReadyAgain (Requeue ▷ Claim on the requeue's
	# next ▷ Result) equal to their definitions: a task arrives in ReadyFirst; its first claim takes it out; a lapsed
	# attempt's requeue arrives in ReadyAgain at the requeue's next (a column the database computes); that attempt's
	# claim takes it out; and a result, naming the task alone, reaches every ready attempt of the task (sought in
	# ReadyAgain by its key's prefix). Every nested statement of each call is a seek, none a Seq Scan.
	jobs_name() { grep -o "\"$1\"[^}]*calls: { app: { statement: { name: \"s__[a-z0-9]*\"" "$g/jobs.schema.g.ts" | sed -n 's/.*name: "\(s__[a-z0-9]*\)"$/\1/p'; }
	jobs_prepare() { grep "PREPARE $(jobs_name "$1")(" "$g/jobs.statements.sql"; }
	tasks=$(jobs_prepare SweepsAddTasks); claims=$(jobs_prepare SweepsAddClaims); requeues=$(jobs_prepare SweepsAddRequeues); results=$(jobs_prepare SweepsAddResults)
	[ -n "$tasks" ] && [ -n "$claims" ] && [ -n "$requeues" ] && [ -n "$results" ] || { echo "pg19-qti: den-due's writes are missing from the goldens" >&2; exit 1; }
	def_of() { sed -n 's/^INSERT INTO "Jobs"."[A-Za-z]*" ([^)]*) \(SELECT .*\);$/\1/p' <<<"$1"; }
	ready_equal() { # ready_equal <after what>: each stored relation is exactly its definition
		local rel fill def diff
		for rel in SweepsReadyFirst SweepsReadyAgain; do
			fill=$(grep "^INSERT INTO \"Jobs\".\"$rel\"" "$g/jobs.ddl.sql"); def=$(def_of "$fill")
			cols=$(sed -n 's/^INSERT INTO "Jobs"."[A-Za-z]*" (\([^)]*\)).*/\1/p' <<<"$fill")
			diff=$(run "$d" -c "SELECT count(*) FROM ((SELECT $cols FROM \"Jobs\".\"$rel\" EXCEPT $def) UNION ALL ($def EXCEPT SELECT $cols FROM \"Jobs\".\"$rel\")) x")
			[ "$diff" = 0 ] || { printf 'pg19-qti: after %s %s differs from its definition in %s rows\n' "$1" "$rel" "$diff" >&2; exit 1; }
		done
	}
	jobs_call() { # jobs_call <what> <write PREPARE line> <args>: the call succeeds, seeks every table, and both stored relations equal their definitions
		local name out
		name=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$2")
		out=$(psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c "LOAD 'auto_explain'" \
			-c "SET auto_explain.log_min_duration = 0" -c "SET auto_explain.log_nested_statements = on" -c "SET client_min_messages = log" \
			-c 'SET ROLE "l__Jobs__worker"' -c 'SET ROLE "r__Jobs__app"' -c "SET grizzle_r.claims = '{}'" -c "$2" -c "EXECUTE $name($3)" 2>&1 || true)
		if grep -q "ERROR" <<<"$out" || grep -q "Seq Scan" <<<"$out"; then
			printf 'pg19-qti: %s failed or scanned a table:\n%s\n' "$1" "$out" >&2
			exit 1
		fi
		ready_equal "$1"
		seen=$seen$out
	}
	framed() { echo "sha256(int8send(octet_length($1)::int8) || $1 || (int8send(octet_length($2)::int8) || $2))"; }
	r="sha256(int8send(1::int8))"
	ids=$(run "$d" -c "SELECT encode(sha256('b1-task-a'), 'hex'), encode(sha256('b1-task-b'), 'hex'), encode($r, 'hex'), encode(sha256('holder'), 'hex')")
	IFS='|' read -r ta tb rh hh <<<"$ids"
	hex() { echo "decode('$1', 'hex')"; }
	a1=$(run "$d" -c "SELECT encode($(framed "$(hex "$rh")" "$(hex "$ta")"), 'hex')"); b1=$(run "$d" -c "SELECT encode($(framed "$(hex "$rh")" "$(hex "$tb")"), 'hex')")
	a2=$(run "$d" -c "SELECT encode(sha256(int8send(octet_length($(hex "$a1"))::int8) || $(hex "$a1")), 'hex')"); b2=$(run "$d" -c "SELECT encode(sha256(int8send(octet_length($(hex "$b1"))::int8) || $(hex "$b1")), 'hex')")
	arr() { echo "ARRAY[$(hex "$1")]"; }
	seen=
	ready_equal "the fill"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	jobs_call "two tasks arriving" "$tasks" "$(rows_sql "ARRAY[now() - interval '1 hour', now() - interval '1 hour']" "'{0,0}'::int8[]" "ARRAY[$(hex "$rh"), $(hex "$rh")]" "ARRAY[$(hex "$ta"), $(hex "$tb")]")"
	[ "$(run "$d" -c "SELECT count(*) FROM \"Jobs\".\"SweepsReadyFirst\" WHERE task IN ($(hex "$ta"), $(hex "$tb"))")" = 2 ] || { echo "pg19-qti: the new tasks are not ready" >&2; exit 1; }
	jobs_call "their first claims" "$claims" "$(rows_sql "ARRAY[$(hex "$a1"), $(hex "$b1")]" "ARRAY[$(hex "$hh"), $(hex "$hh")]" "ARRAY[$(hex "$rh"), $(hex "$rh")]" "ARRAY[$(hex "$ta"), $(hex "$tb")]" "ARRAY[now() + interval '1 minute', now() + interval '1 minute']")"
	run "$d" -c "INSERT INTO \"Jobs\".\"SweepsAttemptEnd\" VALUES (now(), $(hex "$a1"), 3, $(hex "$rh"), $(hex "$ta")), (now(), $(hex "$b1"), 3, $(hex "$rh"), $(hex "$tb"))"
	jobs_call "both lapsed attempts requeued" "$requeues" "$(rows_sql "ARRAY[$(hex "$a1"), $(hex "$b1")]" "ARRAY[now() - interval '1 hour', now() - interval '1 hour']" "'{0,0}'::int8[]" "ARRAY[$(hex "$rh"), $(hex "$rh")]" "ARRAY[$(hex "$ta"), $(hex "$tb")]")"
	[ "$(run "$d" -c "SELECT count(*) FROM \"Jobs\".\"SweepsReadyAgain\" WHERE attempt IN ($(hex "$a2"), $(hex "$b2"))")" = 2 ] || { echo "pg19-qti: the requeues are not ready at their next attempts" >&2; exit 1; }
	jobs_call "a's requeued attempt claimed" "$claims" "$(rows_sql "$(arr "$a2")" "$(arr "$hh")" "$(arr "$rh")" "$(arr "$ta")" "ARRAY[now() + interval '1 minute']")"
	jobs_call "b's requeued attempt claimed" "$claims" "$(rows_sql "$(arr "$b2")" "$(arr "$hh")" "$(arr "$rh")" "$(arr "$tb")" "ARRAY[now() + interval '1 minute']")"
	run "$d" -c "INSERT INTO \"Jobs\".\"SweepsAttemptEnd\" VALUES (now(), $(hex "$b2"), 0, $(hex "$rh"), $(hex "$tb"))"
	jobs_call "b's result, naming its task alone" "$results" "$(rows_sql "$(arr "$b2")" "'{0}'::int8[]" "'{0}'::int8[]" "$(arr "$rh")" "$(arr "$tb")")"
	[ -z "$(run "$d" -c "SELECT 1 FROM \"Jobs\".\"SweepsReadyAgain\" WHERE task IN ($(hex "$ta"), $(hex "$tb"))")" ] || { echo "pg19-qti: a claimed or finished attempt is still ready" >&2; exit 1; }
	for rel in SweepsReadyFirst SweepsReadyAgain; do
		grep -q "Index.*Scan using \"\{0,1\}${rel}__pkey\"\{0,1\} on \"\{0,1\}$rel\"\{0,1\} " <<<"$seen" || { printf 'pg19-qti: no maintenance statement sought %s by its key:\n%s\n' "$rel" "$seen" >&2; exit 1; }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> 2704090b39281813e613957ec388bf65ccd99f35:compiler/lower/test/pg19-qti.sh
	done
<<<<<<< 7cb701c3faa8e79cca27cd4e9700e1a15cb5646e:.jjconflict-side-0/compiler/lower/test/pg19-qti.sh
	echo "pg19-qti: den's Due seeks Requeue, Claim, Result, Root and Resumption by their keys, scanning no table and sorting nothing whole"
=======
	echo "pg19-qti: den's writes keep the stored ReadyFirst and ReadyAgain equal to their definitions, every maintenance statement a seek"
	# every root paused (the flow's one pause target, Paused its row): the same bound holds only once ReadyFirst and
	# ReadyAgain exclude a paused root's tasks by their definitions (R6c4: maintenance removes them on a pause); until
	# then each arm walks every ready row of the kind, each rejected by its pause probe, O(n) a poll
	run "$d" -c "INSERT INTO \"Jobs\".\"SweepsPausing\" VALUES (now(), 0, 50001)" -c "INSERT INTO \"Jobs\".\"SweepsPaused\" VALUES (0, 50001)" -c "ANALYZE"
	due_bound "over paused roots" " (open: R6c4, ReadyFirst and ReadyAgain still hold a paused root's tasks)"
	[ -z "$(run "$d" -c "LOAD 'pg_plan_advice'" -c "$prepare" -c "EXECUTE $name($limit)")" ] || { echo "pg19-qti: Due answered a task of a paused root" >&2; exit 1; }
	echo "pg19-qti: den's Due over paused roots walks no more than its limit's rows"
>>>>>>> cae1cb6d72ad1ed95a62fb9be2845f093e6e0295:compiler/lower/test/pg19-qti.sh
=======
	jobs_call "two tasks arriving" "$tasks" "ARRAY[now() - interval '1 hour', now() - interval '1 hour'], '{0,0}', ARRAY[$(hex "$rh"), $(hex "$rh")], ARRAY[$(hex "$ta"), $(hex "$tb")]"
	[ "$(run "$d" -c "SELECT count(*) FROM \"Jobs\".\"SweepsReadyFirst\" WHERE task IN ($(hex "$ta"), $(hex "$tb"))")" = 2 ] || { echo "pg19-qti: the new tasks are not ready" >&2; exit 1; }
	jobs_call "their first claims" "$claims" "ARRAY[$(hex "$a1"), $(hex "$b1")], ARRAY[$(hex "$hh"), $(hex "$hh")], ARRAY[$(hex "$rh"), $(hex "$rh")], ARRAY[$(hex "$ta"), $(hex "$tb")], ARRAY[now() + interval '1 minute', now() + interval '1 minute']"
	run "$d" -c "INSERT INTO \"Jobs\".\"SweepsAttemptEnd\" VALUES (now(), $(hex "$a1"), 3, $(hex "$rh"), $(hex "$ta")), (now(), $(hex "$b1"), 3, $(hex "$rh"), $(hex "$tb"))"
	jobs_call "both lapsed attempts requeued" "$requeues" "ARRAY[$(hex "$a1"), $(hex "$b1")], ARRAY[now() - interval '1 hour', now() - interval '1 hour'], '{0,0}', ARRAY[$(hex "$rh"), $(hex "$rh")], ARRAY[$(hex "$ta"), $(hex "$tb")]"
	[ "$(run "$d" -c "SELECT count(*) FROM \"Jobs\".\"SweepsReadyAgain\" WHERE attempt IN ($(hex "$a2"), $(hex "$b2"))")" = 2 ] || { echo "pg19-qti: the requeues are not ready at their next attempts" >&2; exit 1; }
	jobs_call "a's requeued attempt claimed" "$claims" "$(arr "$a2"), $(arr "$hh"), $(arr "$rh"), $(arr "$ta"), ARRAY[now() + interval '1 minute']"
	jobs_call "b's requeued attempt claimed" "$claims" "$(arr "$b2"), $(arr "$hh"), $(arr "$rh"), $(arr "$tb"), ARRAY[now() + interval '1 minute']"
	run "$d" -c "INSERT INTO \"Jobs\".\"SweepsAttemptEnd\" VALUES (now(), $(hex "$b2"), 0, $(hex "$rh"), $(hex "$tb"))"
	jobs_call "b's result, naming its task alone" "$results" "$(arr "$b2"), '{0}', '{0}', $(arr "$rh"), $(arr "$tb")"
	[ -z "$(run "$d" -c "SELECT 1 FROM \"Jobs\".\"SweepsReadyAgain\" WHERE task IN ($(hex "$ta"), $(hex "$tb"))")" ] || { echo "pg19-qti: a claimed or finished attempt is still ready" >&2; exit 1; }
	for rel in SweepsReadyFirst SweepsReadyAgain; do
		grep -q "Index.*Scan using \"\{0,1\}${rel}__pkey\"\{0,1\} on \"\{0,1\}$rel\"\{0,1\} " <<<"$seen" || { printf 'pg19-qti: no maintenance statement sought %s by its key:\n%s\n' "$rel" "$seen" >&2; exit 1; }
	done
	echo "pg19-qti: den's writes keep the stored ReadyFirst and ReadyAgain equal to their definitions, every maintenance statement a seek"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	done
	echo "pg19-qti: den's writes keep the stored ReadyFirst and ReadyAgain equal to their definitions, every maintenance statement a seek"
	# R6c4's pause, kept by maintenance by restriction (lane B1-HALFB): ReadyFirst's and ReadyAgain's arms each test
	# Paused at a constant target (their root kind's), so SweepsPause, inserting the target's Paused row, reaches the
	# stored rows those arms hold constant (their kind), sought by each relation's (kind, due) index, and deletes them:
	# every root paused, Due answers nothing and walks no more than its bound. SweepsResume, deleting the row, reaches
	# each arm read again under the target, which refills exactly its definition's rows. Each call keeps both relations
	# equal to their definitions and scans no table.
	pause=$(jobs_prepare SweepsPause); resume=$(jobs_prepare SweepsResume)
	[ -n "$pause" ] && [ -n "$resume" ] || { echo "pg19-qti: den-due's pause and resume are missing from the goldens" >&2; exit 1; }
	before=$(run "$d" -c "SELECT (SELECT count(*) FROM \"Jobs\".\"SweepsReadyFirst\") || '|' || (SELECT count(*) FROM \"Jobs\".\"SweepsReadyAgain\")")
	[ "$before" != "0|0" ] || { echo "pg19-qti: den-due holds no ready rows to pause" >&2; exit 1; }
	# the pause's advisory locks, counted inside its transaction and rolled back: each Ready relation's arm group,
	# exclusive, and its own write's, never one a reached key
	pname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$pause")
	pause_locks() {
		psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Jobs__worker"' -c 'SET ROLE "r__Jobs__app"' -c "SET grizzle_r.claims = '{}'" \
			-c "BEGIN" -c "$pause" -c "SET LOCAL statement_timeout = '10s'" -c "EXECUTE $pname(0)" \
			-c "SELECT count(*) || ' ' || count(*) FILTER (WHERE mode = 'ExclusiveLock') FROM pg_catalog.pg_locks WHERE locktype = 'advisory' AND pid = pg_catalog.pg_backend_pid()" -c "ROLLBACK" 2>&1 | tail -1
	}
	held=$(pause_locks)
	jobs_call "the flow's target paused" "$pause" "0"
	[ "$(run "$d" -c "SELECT (SELECT count(*) FROM \"Jobs\".\"SweepsReadyFirst\") + (SELECT count(*) FROM \"Jobs\".\"SweepsReadyAgain\")")" = 0 ] \
		|| { echo "pg19-qti: a paused root's tasks are still ready" >&2; exit 1; }
	held_none=$(pause_locks)
	due_bound "over paused roots" ""
	[ -z "$(run "$d" -c "LOAD 'pg_plan_advice'" -c "$prepare" -c "EXECUTE $name($limit)")" ] || { echo "pg19-qti: Due answered a task of a paused root" >&2; exit 1; }
	jobs_call "the flow's target resumed" "$resume" "0"
	[ "$(run "$d" -c "SELECT (SELECT count(*) FROM \"Jobs\".\"SweepsReadyFirst\") || '|' || (SELECT count(*) FROM \"Jobs\".\"SweepsReadyAgain\")")" = "$before" ] \
		|| { echo "pg19-qti: resuming did not restore every ready row" >&2; exit 1; }
	for rel in SweepsReadyFirst SweepsReadyAgain; do
		grep -q "Index.*Scan using \"\{0,1\}${rel}__kind__due__idx\"\{0,1\} on \"\{0,1\}$rel\"\{0,1\} " <<<"$seen" || { printf 'pg19-qti: the pause did not seek %s by its (kind, due) index:\n%s\n' "$rel" "$seen" >&2; exit 1; }
	done
	echo "pg19-qti: den's pause deletes every ready row of the paused root kind by Ready's (kind, due) index and its resume refills exactly the definition, Due walking within its bound while paused"
	# the pause's locks are its groups', never its rows': over 200k ready rows of the kind it holds exactly the locks it
	# holds over none (each Ready relation's group exclusive, its own write's), O(groups)
	read -r locks exclusive <<<"$held"
	[ "$held" = "$held_none" ] && [ "$exclusive" -ge 2 ] \
		|| { printf 'pg19-qti: the pause held %s advisory locks (all, exclusive) over 200k ready rows, %s over none\n' "$held" "$held_none" >&2; exit 1; }
	# a pause racing a claim of a task of the paused kind: the claim's maintenance holds each Ready group shared (and its
	# keys), the pause's holds them exclusive; whichever locks first, the other waits for its commit, and after both each
	# Ready relation is exactly its definition: no row lost, none doubled
	cname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$claims"); rname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$resume")
	as_app=(-c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Jobs__worker"' -c 'SET ROLE "r__Jobs__app"' -c "SET grizzle_r.claims = '{}'")
	race() { # race <what> <first prepare> <first call> <second prepare> <second call>: the second waits on an advisory lock until the first commits
		local waited
		psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 "${as_app[@]}" -c "BEGIN" -c "$2" -c "$3" -c "SELECT pg_catalog.pg_sleep(2)" -c "COMMIT" >/dev/null 2>"$race_err.1" &
		local first=$!
		sleep 0.5
		psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 "${as_app[@]}" -c "BEGIN" -c "$4" -c "$5" -c "COMMIT" >/dev/null 2>"$race_err.2" &
		local second=$!
		sleep 0.7
		waited=$(run "$d" -c "SELECT count(*) FROM pg_catalog.pg_locks WHERE locktype = 'advisory' AND NOT granted")
		wait "$first" && wait "$second" || { printf 'pg19-qti: %s failed:\n%s\n%s\n' "$1" "$(cat "$race_err.1")" "$(cat "$race_err.2")" >&2; exit 1; }
		[ "$waited" -ge 1 ] || { printf 'pg19-qti: in %s the second write did not wait on the first'"'"'s lock\n' "$1" >&2; exit 1; }
		ready_equal "$1"
	}
	race_err=$(mktemp)
	rt=$(run "$d" -c "SELECT encode(sha256('b1-race-a'), 'hex'), encode(sha256('b1-race-b'), 'hex')")
	IFS='|' read -r ra rb <<<"$rt"
	jobs_call "two racing tasks arriving" "$tasks" "ARRAY[now() - interval '2 hours', now() - interval '2 hours'], '{0,0}', ARRAY[$(hex "$rh"), $(hex "$rh")], ARRAY[$(hex "$ra"), $(hex "$rb")]"
	ca=$(run "$d" -c "SELECT encode($(framed "$(hex "$rh")" "$(hex "$ra")"), 'hex')"); cb=$(run "$d" -c "SELECT encode($(framed "$(hex "$rh")" "$(hex "$rb")"), 'hex')")
	race "a claim, then a pause" "$claims" "EXECUTE $cname($(arr "$ca"), $(arr "$hh"), $(arr "$rh"), $(arr "$ra"), ARRAY[now() + interval '1 minute'])" "$pause" "EXECUTE $pname(0)"
	jobs_call "the target resumed after the race" "$resume" "0"
	race "a pause, then a claim" "$pause" "EXECUTE $pname(0)" "$claims" "EXECUTE $cname($(arr "$cb"), $(arr "$hh"), $(arr "$rh"), $(arr "$rb"), ARRAY[now() + interval '1 minute'])"
	jobs_call "the target resumed after the second race" "$resume" "0"
	[ -z "$(run "$d" -c "SELECT 1 FROM \"Jobs\".\"SweepsReadyFirst\" WHERE task IN ($(hex "$ra"), $(hex "$rb"))")" ] || { echo "pg19-qti: a task claimed in a race is still ready" >&2; exit 1; }
	rm -f "$race_err" "$race_err.1" "$race_err.2"
	echo "pg19-qti: den's pause holds its groups' locks alone ($locks advisory locks over 200k ready rows as over none), and a pause racing a claim of the kind waits for it, or makes it wait, either order leaving Ready exactly its definition"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	done
	echo "pg19-qti: den's writes keep the stored ReadyFirst and ReadyAgain equal to their definitions, every maintenance statement a seek"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fi

# A stored derived relation and its fill (fixture stored-fill.desc, B1 Half A): Listed, the products not named 'hidden',
# is stored (listedPage pages it), so its table is created with its definition's rows: CREATE TABLE then INSERT INTO it
# SELECT its planned definition. Installed over a populated Product (the DDL before Listed's table, Product's rows, then
# the table, its fill and the rest), Listed's rows are its definition's, EXCEPT both ways empty. A control installs the
# same DDL with the fill removed: Listed is then empty and the check sees it (the fill is what makes it hold).
g="$here/golden/stored-fill"
if required "$g/shop.ddl.sql"; then
	cleanup; dbs=(); roles=()
	at=$(grep -n '^CREATE TABLE "Shop"."Listed"' "$g/shop.ddl.sql" | cut -d: -f1)
	[ -n "$at" ] || { echo "pg19-qti: stored-fill's DDL creates no Listed table" >&2; exit 1; }
	grep -q '^INSERT INTO "Shop"."Listed"' "$g/shop.ddl.sql" || { echo "pg19-qti: stored-fill's DDL fills no Listed table" >&2; exit 1; }
	split=$(mktemp -d)
	head -n $((at - 1)) "$g/shop.ddl.sql" > "$split/before.sql"
	tail -n +"$at" "$g/shop.ddl.sql" > "$split/after.sql"
	grep -v '^INSERT INTO "Shop"."Listed"' "$split/after.sql" > "$split/unfilled.sql"
	products="INSERT INTO \"Shop\".\"Product\" (\"name\", \"sku\") VALUES ('Tea', 's1'), ('hidden', 's2'), ('Cake', 's3'), ('hidden', 's4')"
	differs="SELECT count(*) FROM ((SELECT \"name\", \"sku\" FROM \"Shop\".\"Listed\" EXCEPT SELECT \"name\", \"sku\" FROM \"Shop\".\"Product\" WHERE \"name\" <> 'hidden') UNION ALL (SELECT \"name\", \"sku\" FROM \"Shop\".\"Product\" WHERE \"name\" <> 'hidden' EXCEPT SELECT \"name\", \"sku\" FROM \"Shop\".\"Listed\")) AS d"
	install stored_fill "$split/before.sql"
	run "$d" -c "$products" >/dev/null
	run "$d" -f "$split/after.sql" >/dev/null
	got=$(run "$d" -c "SELECT \"sku\", \"name\" FROM \"Shop\".\"Listed\" ORDER BY \"sku\"")
	[ "$got" = "$(printf '%s\n' 's1|Tea' 's3|Cake')" ] || { printf 'pg19-qti: Listed was filled with:\n%s\n' "$got" >&2; exit 1; }
	[ "$(run "$d" -c "$differs")" = "0" ] || { echo "pg19-qti: Listed's rows are not its definition's" >&2; exit 1; }
	cleanup; dbs=(); roles=()
	install stored_unfilled "$split/before.sql"
	run "$d" -c "$products" >/dev/null
	run "$d" -f "$split/unfilled.sql" >/dev/null
	[ "$(run "$d" -c "$differs")" = "2" ] || { echo "pg19-qti: the control without the fill was not caught" >&2; exit 1; }
	rm -rf "$split"
	cleanup; dbs=(); roles=()
	echo "pg19-qti: a stored derived relation created over populated relations holds its definition's rows (its fill); without the fill the check sees two rows missing"
fi

# A shaped query read as an atom (fixtures/greatest.desc, QTI's putGreatestVersion under putAdvanced): nextVersion
# inserts, for its identifier, one version above the greatest, read through advanced, whose atom binds greatest (number
# descending, take 1) by advanced's parameter alone, so greatest's rows are bound once, a set before advanced's region.
# a's versions 0 and 5, b's 2: nextVersion(a) twice adds 6 and 7, never 1 (greatest unordered or untaken adds a version
# above each stored one, which the key then refuses); nextVersion(b) adds 3; nextVersion(c), of no version, adds
# nothing; advanced(a) reads a|8 and greatest(a) 7, each seeking Version__pkey (advanced through its fence).
g="$here/golden/greatest"
if required "$g/shop.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install greatest "$g/shop.ddl.sql"
	run "$d" -c "INSERT INTO \"Shop\".\"Version\" (\"identifier\", \"number\") VALUES ('a', 0), ('a', 5), ('b', 2)"
	# its statements in program order: advanced, greatest, then nextVersion's call
	read=$(sed -n 2p "$g/shop.statements.sql")
	call=$(sed -n 3p "$g/shop.statements.sql")
	cname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$call")
	as=(-c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Shop__till"' -c 'SET ROLE "r__Shop__clerk"' -c "SET plan_cache_mode = force_generic_plan"
		-c "SET grizzle_r.claims = '{}'")
	for k in a a b c; do run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname('$k')" >/dev/null; done
	got=$(run "$d" -c "SELECT \"identifier\" || '|' || \"number\" FROM \"Shop\".\"Version\" ORDER BY 1")
	want=$(printf '%s\n' "a|0" "a|5" "a|6" "a|7" "b|2" "b|3")
	if [ "$got" != "$want" ]; then
		printf 'pg19-qti: nextVersion left the versions:\n%s\nexpected:\n%s\n' "$got" "$want" >&2
		exit 1
	fi
	echo "pg19-qti: nextVersion adds one version above the greatest, read through a bound ordered take"
	expect "advanced" "$d" "$(sed -n 1p "$g/shop.statements.sql")" "'a'" "a|8" "Version__pkey"
	expect "greatest" "$d" "$read" "'a'" "7" "Version__pkey"
fi

# A correlated shaped query read as an atom (fixtures/greatest-correlated.desc): advanced binds greatest (number
# descending, take 1) by an attribute of its own Version atom, so greatest is a correlated set, a lateral statement
# fence re-run per Version row: `JOIN LATERAL (... ORDER BY number DESC LIMIT 1 OFFSET 0) AS q_k`. a's versions 0 and
# 5, b's 2: nextVersion(a) twice adds 6 and 7, nextVersion(b) adds 3, nextVersion(c) nothing; advanced(a) reads a|8.
# Its generic plan seeks Version__pkey for the outer rows, then once per outer row an Index Scan Backward of
# Version__pkey under a Limit (Index Searches = loops, one row each), never a Seq Scan or a Sort under the Limit; EXPLAIN
# (GENERIC_PLAN, PLAN_ADVICE) of its statement under its own advice reports every supplied item matched.
g="$here/golden/greatest-correlated"
if required "$g/shop.ddl.sql"; then
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 080817ee0e3bf3f1e1ca70d78158793a4d4a0ff3:.jjconflict-side-0/compiler/lower/test/pg19-qti.sh
=======
	# The greatest case holds the same installation's roles (cluster-wide): it is retired first.
>>>>>>> 2704090b39281813e613957ec388bf65ccd99f35:compiler/lower/test/pg19-qti.sh
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	cleanup; dbs=(); roles=()
	install greatestcorr "$g/shop.ddl.sql"
	run "$d" -c "INSERT INTO \"Shop\".\"Version\" (\"identifier\", \"number\") VALUES ('a', 0), ('a', 5), ('b', 2)"
	call=$(sed -n 3p "$g/shop.statements.sql")
	cname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$call")
	as=(-c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Shop__till"' -c 'SET ROLE "r__Shop__clerk"' -c "SET plan_cache_mode = force_generic_plan"
		-c "SET grizzle_r.claims = '{}'")
	for k in a a b c; do run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname('$k')" >/dev/null; done
	got=$(run "$d" -c "SELECT \"identifier\" || '|' || \"number\" FROM \"Shop\".\"Version\" ORDER BY 1")
	want=$(printf '%s\n' "a|0" "a|5" "a|6" "a|7" "b|2" "b|3")
	if [ "$got" != "$want" ]; then
		printf 'pg19-qti: nextVersion (correlated) left the versions:\n%s\nexpected:\n%s\n' "$got" "$want" >&2
		exit 1
	fi
	adv=$(sed -n 1p "$g/shop.statements.sql")
	expect "advanced (correlated)" "$d" "$adv" "'a'" "a|8" "Version__pkey"
	name=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$adv")
	plan=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$adv" \
		-c "EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF) EXECUTE $name('a')")
	lateral=$(sed -n '/->  Limit (actual rows=1.00 loops=4)/,$p' <<<"$plan")
	if grep -q "Seq Scan" <<<"$plan" || ! grep -q 'Index Scan Backward using "Version__pkey" on "Version" g__0 (actual rows=1.00 loops=4)' <<<"$lateral" \
		|| ! grep -q 'Index Searches: 4' <<<"$lateral" || grep -q 'Sort' <<<"$lateral"; then
		printf 'pg19-qti: advanced (correlated) does not seek greatest once per row:\n%s\n' "$plan" >&2
		exit 1
	fi
	advice=$(sed "s/^SET pg_plan_advice.advice = E'\(.*\)'; PREPARE.*/\1/" <<<"$adv")
	body=$(sed 's/.*PREPARE [^ ]* AS //; s/;$//' <<<"$adv")
	report=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET pg_plan_advice.advice = E'$advice'" -c "EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE) $body")
	supplied=$(sed -n '/^Supplied Plan Advice:/,/^Generated Plan Advice:/p' <<<"$report" | grep '^  ')
	if [ -z "$supplied" ] || grep -v '/\* matched \*/$' <<<"$supplied" | grep -q .; then
		printf 'pg19-qti: advanced (correlated) advice is not every item matched:\n%s\n' "$report" >&2
		exit 1
	fi
	echo "pg19-qti: a correlated ordered take is a lateral fence, sought once per row; every advice item matched"
	echo "$plan"
fi

# A stored derived relation kept equal to its definition by every write (lane B1-HALFB; fixture stored-derived.desc:
# Listed = the Product rows not named 'hidden', keyed by sku, stored, maintained by an internals-owned function each
# write calls over the keys its rows reach). After each write of a sequence (inserts, renames that change a row, remove
# its last support, bring a hidden row back, change nothing, and deletes, one of a row Listed never held), Listed holds
# exactly its definition's rows (both differences empty), and every statement each call runs, the maintenance
# function's among them, reaches each table by an index (auto_explain of the nested statements: no Seq Scan; Listed by
# Listed__pkey). A writer whose privileges do not reach the column the definition selects by still keeps Listed: the
# maintenance runs as the internals role, not the writer. Called directly, the function is no caller's to run but a writer's (EXECUTE
# to the writer role alone), returns nothing, and, given keys its caller cannot see, leaves Listed equal to its
# definition (it recomputes exactly those keys). A failing maintenance aborts its write under its own SQLSTATE with a
# fixed message, leaving nothing behind.
g="$here/golden/stored-derived"
if required "$g/shop.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install stored_derived "$g/shop.ddl.sql"
	write_by() { # write_by <statement the write function runs>: the write's PREPARE line
		local fn
		fn=$(grep "^CREATE FUNCTION \"__grizzle__Shop\".w__.*$1" "$g/shop.ddl.sql" | grep -v "\"Shop\".\"Listed\"" | sed -n 's/^CREATE FUNCTION "__grizzle__Shop".\(w__[a-z0-9]*\)(.*/\1/p')
		grep "$fn(" "$g/shop.statements.sql"
	}
	add=$(write_by 'INSERT INTO "Shop"."Product"'); rename=$(write_by 'UPDATE "Shop"."Product"'); drop=$(write_by 'DELETE FROM "Shop"."Product"')
	maint=$(grep '^CREATE FUNCTION "__grizzle__Shop".w__.*DELETE FROM "Shop"."Listed"' "$g/shop.ddl.sql" | sed -n 's/^CREATE FUNCTION "__grizzle__Shop".\(w__[a-z0-9]*\)(.*/\1/p')
	[ -n "$add" ] && [ -n "$rename" ] && [ -n "$drop" ] && [ -n "$maint" ] || { echo "pg19-qti: stored-derived's writes or its maintenance function are missing from the goldens" >&2; exit 1; }
	listed_equal() { # listed_equal <after what>: Listed is exactly its definition's rows
		local diff
		diff=$(run "$d" -c "SELECT 'stored', name, sku FROM (SELECT name, sku FROM \"Shop\".\"Listed\" EXCEPT SELECT name, sku FROM \"Shop\".\"Product\" WHERE name <> 'hidden') x
		                    UNION ALL SELECT 'defined', name, sku FROM (SELECT name, sku FROM \"Shop\".\"Product\" WHERE name <> 'hidden' EXCEPT SELECT name, sku FROM \"Shop\".\"Listed\") y")
		[ -z "$diff" ] || { printf 'pg19-qti: after %s Listed differs from its definition:\n%s\n' "$1" "$diff" >&2; exit 1; }
	}
	stored_call() { # stored_call <what> <write PREPARE line> <args>: the call succeeds, seeks every table, and Listed equals its definition
		local out
		out=$(derived_call "$2" "$3")
		grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: %s failed:\n%s\n' "$1" "$out" >&2; exit 1; }
		grep -q "Seq Scan" <<<"$out" && { printf 'pg19-qti: %s scans a table:\n%s\n' "$1" "$out" >&2; exit 1; }
		listed_equal "$1"
		seen=$seen$out
	}
	seen=
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	stored_call "adding Tea, a hidden row and Cake" "$add" "$(rows_of '{"Tea","hidden","Cake"}' '{"s1","s2","s3"}')"
	stored_call "adding Mug" "$add" "$(rows_of '{"Mug"}' '{"s4"}')"
	stored_call "renaming Tea (a row changed)" "$rename" "$(rows_of '{"Teapot"}' '{"s1"}')"
	stored_call "hiding Cake (its last support removed)" "$rename" "$(rows_of '{"hidden"}' '{"s3"}')"
	stored_call "naming the hidden s2 (a row added by an update)" "$rename" "$(rows_of '{"Vase"}' '{"s2"}')"
	stored_call "renaming Vase to itself (nothing changed)" "$rename" "$(rows_of '{"Vase"}' '{"s2"}')"
	stored_call "renaming the hidden s3 hidden again (nothing Listed reads changed)" "$rename" "$(rows_of '{"hidden"}' '{"s3"}')"
	stored_call "dropping Teapot" "$drop" "$(rows_of '{"s1"}')"
	stored_call "dropping the hidden s3 (a row Listed never held)" "$drop" "$(rows_of '{"s3"}')"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	stored_call "adding Tea, a hidden row and Cake" "$add" "'{\"Tea\",\"hidden\",\"Cake\"}', '{\"s1\",\"s2\",\"s3\"}'"
	stored_call "adding Mug" "$add" "'{\"Mug\"}', '{\"s4\"}'"
	stored_call "renaming Tea (a row changed)" "$rename" "'{\"Teapot\"}', '{\"s1\"}'"
	stored_call "hiding Cake (its last support removed)" "$rename" "'{\"hidden\"}', '{\"s3\"}'"
	stored_call "naming the hidden s2 (a row added by an update)" "$rename" "'{\"Vase\"}', '{\"s2\"}'"
	stored_call "renaming Vase to itself (nothing changed)" "$rename" "'{\"Vase\"}', '{\"s2\"}'"
	stored_call "renaming the hidden s3 hidden again (nothing Listed reads changed)" "$rename" "'{\"hidden\"}', '{\"s3\"}'"
	stored_call "dropping Teapot" "$drop" "'{\"s1\"}'"
	stored_call "dropping the hidden s3 (a row Listed never held)" "$drop" "'{\"s3\"}'"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	[ "$(run "$d" -c "SELECT name || ':' || sku FROM \"Shop\".\"Listed\" ORDER BY sku" | tr '\n' ' ')" = "Vase:s2 Mug:s4 " ] \
		|| { echo "pg19-qti: Listed holds $(run "$d" -c "SELECT name || ':' || sku FROM \"Shop\".\"Listed\" ORDER BY sku" | tr '\n' ' ')" >&2; exit 1; }
	grep -q "Index.*Scan using \"\{0,1\}Listed__pkey\"\{0,1\} on \"\{0,1\}Listed\"\{0,1\} " <<<"$seen" \
		|| { printf 'pg19-qti: no maintenance statement sought Listed by its key:\n%s\n' "$seen" >&2; exit 1; }
	echo "pg19-qti: Listed equals its definition after each of nine writes, every maintenance statement an index seek"
	# a writer that cannot read what the definition reads (Product's name, its column privilege revoked): its rename runs
	# (it reads only the key it writes by), and its maintenance, the internals role's, still reads the name it selects by
	run "$d" -c "REVOKE SELECT (\"name\") ON \"Shop\".\"Product\" FROM \"w__Shop__clerk\""
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	stored_call "renaming Mug by a writer that cannot read names" "$rename" "$(rows_of '{"Lamp"}' '{"s4"}')"
	stored_call "hiding Lamp by a writer that cannot read names" "$rename" "$(rows_of '{"hidden"}' '{"s4"}')"
=======
	stored_call "renaming Mug by a writer that cannot read names" "$rename" "'{\"Lamp\"}', '{\"s4\"}'"
	stored_call "hiding Lamp by a writer that cannot read names" "$rename" "'{\"hidden\"}', '{\"s4\"}'"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	stored_call "renaming Mug by a writer that cannot read names" "$rename" "$(rows_of '{"Lamp"}' '{"s4"}')"
	stored_call "hiding Lamp by a writer that cannot read names" "$rename" "$(rows_of '{"hidden"}' '{"s4"}')"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	[ -z "$(run "$d" -c "SELECT sku FROM \"Shop\".\"Listed\" WHERE sku = 's4'")" ] || { echo "pg19-qti: maintenance read the writer's view, not the definition's rows" >&2; exit 1; }
	echo "pg19-qti: a writer that cannot read the names Listed selects by still keeps Listed (its maintenance is the internals role's)"
	# the function called directly: no reader may; a writer may, gets nothing back, and can make Listed state nothing but its definition
	out=$(run "$d" -c 'SET ROLE "r__Shop__clerk"' -c "SELECT \"__grizzle__Shop\".$maint(ARRAY['s4']::\"Shop\".\"Sku\"[])" 2>&1 || true)
	grep -q "permission denied for function $maint" <<<"$out" || { printf 'pg19-qti: a read role called the maintenance function:\n%s\n' "$out" >&2; exit 1; }
	run "$d" -c "DELETE FROM \"Shop\".\"Listed\" WHERE sku = 's2'"
	out=$(run "$d" -c 'SET ROLE "w__Shop__clerk"' -c "SELECT \"__grizzle__Shop\".$maint(ARRAY['s4', 's2', 's404']::\"Shop\".\"Sku\"[])" 2>&1)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
	stored_call "renaming Mug by a writer that cannot read names" "$rename" "$(rows_of '{"Lamp"}' '{"s4"}')"
	stored_call "hiding Lamp by a writer that cannot read names" "$rename" "$(rows_of '{"hidden"}' '{"s4"}')"
	[ -z "$(run "$d" -c "SELECT sku FROM \"Shop\".\"Listed\" WHERE sku = 's4'")" ] || { echo "pg19-qti: maintenance read the writer's view, not the definition's rows" >&2; exit 1; }
	echo "pg19-qti: a writer that cannot read the names Listed selects by still keeps Listed (its maintenance is the internals role's)"
	# the function called directly: no reader may; a writer may, gets nothing back, and can make Listed state nothing but its definition
	out=$(run "$d" -c 'SET ROLE "r__Shop__clerk"' -c "SELECT \"__grizzle__Shop\".$maint(ARRAY['s4']::\"Shop\".\"Sku\"[], '{}'::int4[])" 2>&1 || true)
	grep -q "permission denied for function $maint" <<<"$out" || { printf 'pg19-qti: a read role called the maintenance function:\n%s\n' "$out" >&2; exit 1; }
	run "$d" -c "DELETE FROM \"Shop\".\"Listed\" WHERE sku = 's2'"
	out=$(run "$d" -c 'SET ROLE "w__Shop__clerk"' -c "SELECT \"__grizzle__Shop\".$maint(ARRAY['s4', 's2', 's404']::\"Shop\".\"Sku\"[], '{}'::int4[])" 2>&1)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	[ -z "$out" ] || { printf 'pg19-qti: a direct call answered:\n%s\n' "$out" >&2; exit 1; }
	listed_equal "a direct call over keys the writer cannot see"
	echo "pg19-qti: a direct call returns nothing and sets only what the definition says at its keys"
	# a failing maintenance statement aborts its write: the failure's own SQLSTATE, a fixed message carrying no row, nothing left
	run "$d" -c "REVOKE INSERT ON \"Shop\".\"Listed\" FROM \"Shop__internals\""
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	out=$(derived_call "$add" "$(rows_of '{"Lamp"}' '{"s7"}')" || true)
=======
	out=$(derived_call "$add" "'{\"Lamp\"}', '{\"s7\"}'" || true)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	out=$(derived_call "$add" "$(rows_of '{"Lamp"}' '{"s7"}')" || true)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	out=$(derived_call "$add" "$(rows_of '{"Lamp"}' '{"s7"}')" || true)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	grep -q "ERROR:  42501: grizzle: a stored relation's maintenance failed" <<<"$out" \
		|| { printf 'pg19-qti: a failing maintenance did not abort its write with its SQLSTATE:\n%s\n' "$out" >&2; exit 1; }
	[ -z "$(run "$d" -c "SELECT sku FROM \"Shop\".\"Product\" WHERE sku = 's7'")" ] || { echo "pg19-qti: a write whose maintenance failed left its row" >&2; exit 1; }
	listed_equal "a write whose maintenance failed"
	echo "pg19-qti: a failing maintenance aborts its write, its SQLSTATE kept, no row in its message"
fi
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< ff5d2f6e06288462876df37bfc4abb804bf602b8:.jjconflict-side-0/compiler/lower/test/pg19-qti.sh
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

# A stored relation's rank index kept by its row hook (lanes B1-HALFB and R4-POS; golden/stored-positioned:
# stored-derived.desc with its page over Listed positioned): Listed's maintenance appends each kernel's RETURNING to the
# hooked columns' arrays (the DELETE's rows removed, the INSERT's added, an UPDATE's before as removed and after as
# added) and performs the rank index's Apply once, after the kernels. After each write Listed equals its definition, every
# node of the rank index counts exactly the rows of its range, and the page at every position answers OFFSET's rows.
g="$here/golden/stored-positioned"
if required "$g/shop.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install stored_positioned "$g/shop.ddl.sql"
	nodes=$(sed -n 's/^CREATE TABLE \("__grizzle__Shop"\.rk__[a-z0-9]*\) .*/\1/p' "$g/shop.ddl.sql")
	[ -n "$nodes" ] || { echo "pg19-qti: stored-positioned holds no rank index" >&2; exit 1; }
	grep '^CREATE FUNCTION "__grizzle__Shop".w__.*DELETE FROM "Shop"."Listed"' "$g/shop.ddl.sql" | grep -q 'PERFORM "__grizzle__Shop".rf__' \
		|| { echo "pg19-qti: Listed's maintenance performs no rank Apply" >&2; exit 1; }
	text=$(grep -o 'text: "SELECT [^"]*\(\\"[^"]*\)*__grizzle__Shop\\"\.rf__[^"]*\(\\"[^"]*\)*"' "$g/shop.schema.g.ts" | head -1 | sed 's/^text: "//; s/"$//; s/\\"/"/g')
	[ -n "$text" ] || { echo "pg19-qti: stored-positioned's page statement is missing from its module" >&2; exit 1; }
	pname=positioned_page
	page="PREPARE $pname AS $text"
	rank_write() { # rank_write <what> <statement> <args>: the write, then Listed its definition, its rank exact, each page OFFSET's
		local name out n p got want
		name=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$2")
		out=$(psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -c 'SET ROLE "l__Shop__till"' -c 'SET ROLE "r__Shop__clerk"' -c "SET grizzle_r.claims = '{}'" -c "$2" -c "EXECUTE $name($3)" 2>&1 || true)
		grep -q ERROR <<<"$out" && { printf 'pg19-qti: %s failed:\n%s\n' "$1" "$out" >&2; exit 1; }
		[ "$(run "$d" -c "SELECT count(*) FROM ((SELECT name, sku FROM \"Shop\".\"Listed\" EXCEPT SELECT name, sku FROM \"Shop\".\"Product\" WHERE name <> 'hidden') UNION ALL (SELECT name, sku FROM \"Shop\".\"Product\" WHERE name <> 'hidden' EXCEPT SELECT name, sku FROM \"Shop\".\"Listed\")) x")" = 0 ] \
			|| { echo "pg19-qti: after $1 Listed differs from its definition" >&2; exit 1; }
		n=$(run "$d" -c "SELECT count(*) FROM \"Shop\".\"Listed\"")
		[ "$(run "$d" -c "SELECT coalesce(sum(__count), 0) FROM $nodes WHERE __level = 0")" = "$n" ] \
			|| { echo "pg19-qti: after $1 the rank index's leaves do not count Listed's $n rows" >&2; exit 1; }
		for p in $(seq 0 "$n"); do
			got=$(run "$d" -c "SET plan_cache_mode = force_generic_plan" -c "$page" -c "EXECUTE $pname($p, 2)")
			want=$(run "$d" -c "SELECT name, sku FROM \"Shop\".\"Listed\" ORDER BY name, sku OFFSET $p LIMIT 2" | tr '\t' '|')
			[ "$got" = "$want" ] || { printf 'pg19-qti: after %s the page at %s answered:\n%s\nnot:\n%s\n' "$1" "$p" "$got" "$want" >&2; exit 1; }
		done
	}
	rwrite_by() {
		local fn
		fn=$(grep "^CREATE FUNCTION \"__grizzle__Shop\".w__.*$1" "$g/shop.ddl.sql" | grep -v "\"Shop\".\"Listed\"" | sed -n 's/^CREATE FUNCTION "__grizzle__Shop".\(w__[a-z0-9]*\)(.*/\1/p')
		grep "$fn(" "$g/shop.statements.sql"
	}
	radd=$(rwrite_by 'INSERT INTO "Shop"."Product"'); rrename=$(rwrite_by 'UPDATE "Shop"."Product"'); rdrop=$(rwrite_by 'DELETE FROM "Shop"."Product"')
	[ -n "$radd" ] && [ -n "$rrename" ] && [ -n "$rdrop" ] || { echo "pg19-qti: stored-positioned's writes are missing from the goldens" >&2; exit 1; }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	rank_write "adding Tea, a hidden row and Cake" "$radd" "$(rows_of '{"Tea","hidden","Cake"}' '{"s1","s2","s3"}')"
	rank_write "renaming Tea (a row moved in the order)" "$rrename" "$(rows_of '{"Teapot"}' '{"s1"}')"
	rank_write "hiding Cake (a row removed)" "$rrename" "$(rows_of '{"hidden"}' '{"s3"}')"
	rank_write "naming the hidden s2 (a row added by an update)" "$rrename" "$(rows_of '{"Vase"}' '{"s2"}')"
	rank_write "renaming Vase to itself (nothing changed)" "$rrename" "$(rows_of '{"Vase"}' '{"s2"}')"
	rank_write "dropping Teapot" "$rdrop" "$(rows_of '{"s1"}')"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
	rank_write "adding Tea, a hidden row and Cake" "$radd" "'{\"Tea\",\"hidden\",\"Cake\"}', '{\"s1\",\"s2\",\"s3\"}'"
	rank_write "renaming Tea (a row moved in the order)" "$rrename" "'{\"Teapot\"}', '{\"s1\"}'"
	rank_write "hiding Cake (a row removed)" "$rrename" "'{\"hidden\"}', '{\"s3\"}'"
	rank_write "naming the hidden s2 (a row added by an update)" "$rrename" "'{\"Vase\"}', '{\"s2\"}'"
	rank_write "renaming Vase to itself (nothing changed)" "$rrename" "'{\"Vase\"}', '{\"s2\"}'"
	rank_write "dropping Teapot" "$rdrop" "'{\"s1\"}'"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	echo "pg19-qti: Listed's rank index is kept by its maintenance's row hook: every write leaves each page at each position OFFSET's rows"
fi

# QTI's LiveEntry, stored (lane B1-HALFB, R4-POS's paging over it; golden/live-entry: LiveEntry = DocumentChange
# standing 'live' ⋈ DocumentKey ⋈ VersionListing at the change's version ▷ a later change of the document, keyed by
# (identifier, kind), read by a keyset page pinned by kind): each write (keys, versions, changes: a first change, a
# document's next version, a withdrawal) keeps LiveEntry exactly its definition, every maintenance statement a seek, and
# the page walks LiveEntry's (kind, createdAt, identifier) index, never sorting. LiveFacetSubject (QTI's LiveFacet arm,
# stored over LiveEntry's table ⋈ MetadataFacet, valueDigest = sha256(value)) is kept by LiveEntry's own maintenance,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
# its cascade over the rows LiveEntry's kernels removed and added, so a change of a document keeps both.
=======
# its cascade over the rows LiveEntry's kernels removed and added, so a change of a document keeps both. Every write runs
# under pg_plan_advice's feedback warnings: no item of the advice LiveEntry's capturing kernels, its cascade call and
# LiveFacetSubject's maintenance run under is left unmatched or failed, and no statement scans a table.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
# its cascade over the rows LiveEntry's kernels removed and added, so a change of a document keeps both. Every write runs
# under pg_plan_advice's feedback warnings: no item of the advice LiveEntry's capturing kernels, its cascade call,
# LiveFacetSubject's maintenance and VersionDigest's run under is left unmatched or failed, and no statement scans a
# table.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
# its cascade over the rows LiveEntry's kernels removed and added, so a change of a document keeps both. Every write runs
# under pg_plan_advice's feedback warnings: no item of the advice LiveEntry's capturing kernels, its cascade call and
# LiveFacetSubject's maintenance run under is left unmatched or failed, and no statement scans a table.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
g="$here/golden/live-entry"
if required "$g/shop.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install live_entry "$g/shop.ddl.sql"
	le_prepare() { grep "PREPARE $(grep -o "\"$1\"[^}]*calls: { clerk: { statement: { name: \"s__[a-z0-9]*\"" "$g/shop.schema.g.ts" | sed -n 's/.*name: "\(s__[a-z0-9]*\)"$/\1/p')(" "$g/shop.statements.sql"; }
	keys=$(le_prepare addKeys); versions=$(le_prepare addVersions); changes=$(le_prepare addChanges); facets=$(le_prepare addFacets)
	[ -n "$keys" ] && [ -n "$versions" ] && [ -n "$changes" ] && [ -n "$facets" ] || { echo "pg19-qti: live-entry's writes are missing from the goldens" >&2; exit 1; }
	defined="SELECT c.\"createdAt\", c.identifier, c.kind, v.title, c.version FROM \"Shop\".\"DocumentChange\" c JOIN \"Shop\".\"DocumentKey\" k ON k.identifier = c.identifier AND k.kind = c.kind JOIN \"Shop\".\"VersionListing\" v ON v.identifier = c.identifier AND v.kind = c.kind AND v.number = c.version WHERE c.standing = 'live' AND NOT EXISTS (SELECT 1 FROM \"Shop\".\"DocumentChange\" n WHERE n.identifier = c.identifier AND n.kind = c.kind AND n.prior = c.seq)"
	stored="SELECT \"createdAt\", identifier, kind, title, version FROM \"Shop\".\"LiveEntry\""
	# VersionDigest (a computed head: titleDigest = sha256(title), QTI's valueDigest/ownerDigest) and LiveFacetSubject (over
	# LiveEntry's table), each its definition as the DDL's own fill query states it
	le_fill() { # le_fill <relation>: its stored rows differ from its fill query's in no row
		local fill cols def
		fill=$(grep "^INSERT INTO \"Shop\".\"$1\"" "$g/shop.ddl.sql")
		cols=$(sed -n 's/^INSERT INTO "Shop"."[A-Za-z]*" (\([^)]*\)).*/\1/p' <<<"$fill")
		def=$(sed -n 's/^INSERT INTO "Shop"."[A-Za-z]*" ([^)]*) \(SELECT .*\);$/\1/p' <<<"$fill")
		[ -n "$cols" ] && [ -n "$def" ] || { echo "pg19-qti: live-entry's DDL fills no $1" >&2; exit 1; }
		echo "SELECT count(*) FROM ((SELECT $cols FROM \"Shop\".\"$1\" EXCEPT $def) UNION ALL ($def EXCEPT SELECT $cols FROM \"Shop\".\"$1\")) x"
	}
	vd_same=$(le_fill VersionDigest); lf_same=$(le_fill LiveFacetSubject)
	le_call() { # le_call <what> <statement> <args>: succeeds, seeks every table, LiveEntry its definition
		local name out
		name=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$2")
		out=$(psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c "LOAD 'auto_explain'" \
			-c "SET auto_explain.log_min_duration = 0" -c "SET auto_explain.log_nested_statements = on" -c "SET client_min_messages = log" \
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			-c 'SET ROLE "l__Shop__till"' -c 'SET ROLE "r__Shop__clerk"' -c "SET grizzle_r.claims = '{}'" -c "$2" -c "EXECUTE $name($3)" 2>&1 || true)
		if grep -q "ERROR" <<<"$out" || grep -q "Seq Scan" <<<"$out"; then printf 'pg19-qti: %s failed or scanned a table:\n%s\n' "$1" "$out" >&2; exit 1; fi
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			-c "SET pg_plan_advice.feedback_warnings = on" -c 'SET ROLE "l__Shop__till"' -c 'SET ROLE "r__Shop__clerk"' -c "SET grizzle_r.claims = '{}'" -c "$2" -c "EXECUTE $name($3)" 2>&1 || true)
		# the advice the cascade's statements run under (LiveEntry's capturing kernels and its call of LiveFacetSubject's
		# maintenance, LiveFacetSubject's own) matched item for item: no feedback warning names them
		unmatched=$(awk '/^WARNING:  01000: supplied plan advice was not enforced/{w=1; next} w && /^(DETAIL|advice) /{print; next} {w=0}' <<<"$out" | grep 'LiveEntry\|LiveFacetSubject\|@__c' || true)
		if grep -q "ERROR" <<<"$out" || grep -q "Seq Scan" <<<"$out" || [ -n "$unmatched" ]; then printf 'pg19-qti: %s failed, scanned a table or left an advice item of the cascade unmatched:\n%s\n%s\n' "$1" "$unmatched" "$out" >&2; exit 1; fi
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			-c "SET pg_plan_advice.feedback_warnings = on" -c 'SET ROLE "l__Shop__till"' -c 'SET ROLE "r__Shop__clerk"' -c "SET grizzle_r.claims = '{}'" -c "$2" -c "EXECUTE $name($3)" 2>&1 || true)
		# the advice the maintenance statements run under (LiveEntry's capturing kernels and its call of LiveFacetSubject's
		# maintenance, LiveFacetSubject's own, VersionDigest's, whose digest reads its text by convert_to in the statement,
		# never a helper query planned under the statement's advice) matched item for item: no feedback warning names them
		unmatched=$(awk '/^WARNING:  01000: supplied plan advice was not enforced/{w=1; next} w && /^(DETAIL|advice) /{print; next} {w=0}' <<<"$out" | grep 'LiveEntry\|LiveFacetSubject\|VersionDigest\|VersionListing\|@__c' || true)
		if grep -q "ERROR" <<<"$out" || grep -q "Seq Scan" <<<"$out" || [ -n "$unmatched" ]; then printf 'pg19-qti: %s failed, scanned a table or left an advice item of the cascade unmatched:\n%s\n%s\n' "$1" "$unmatched" "$out" >&2; exit 1; fi
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		[ "$(run "$d" -c "SELECT count(*) FROM (($stored EXCEPT $defined) UNION ALL ($defined EXCEPT $stored)) x")" = 0 ] \
			|| { printf 'pg19-qti: after %s LiveEntry differs from its definition:\n%s\n' "$1" "$(run "$d" -c "$stored")" >&2; exit 1; }
		[ "$(run "$d" -c "$vd_same")" = 0 ] || { printf 'pg19-qti: after %s VersionDigest (a computed head) differs from its definition\n' "$1" >&2; exit 1; }
		[ "$(run "$d" -c "$lf_same")" = 0 ] \
			|| { printf 'pg19-qti: after %s LiveFacetSubject (over LiveEntry) differs from its definition:\n%s\n' "$1" "$(run "$d" -c 'SELECT * FROM "Shop"."LiveFacetSubject"')" >&2; exit 1; }
		seen=$seen$out
	}
	seen=
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 080817ee0e3bf3f1e1ca70d78158793a4d4a0ff3:.jjconflict-side-0/compiler/lower/test/pg19-qti.sh
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
	le_call "two documents' keys" "$keys" "'{d1,d2}', '{item,item}'"
	le_call "their first versions" "$versions" "'{d1,d2}', '{item,item}', '{1,1}', '{T1,T2}'"
	le_call "their subjects" "$facets" "'{subject,subject}', '{d1,d2}', '{item,item}', '{math,art}'"
	[ -z "$(run "$d" -c "SELECT 1 FROM \"Shop\".\"LiveFacetSubject\"")" ] || { echo "pg19-qti: LiveFacetSubject holds a document no live change states" >&2; exit 1; }
	le_call "their first live changes" "$changes" "'{10,20}', '{d1,d2}', '{item,item}', '{0,0}', '{1,1}', '{live,live}', '{1,1}'"
	[ "$(run "$d" -c "SELECT count(*) FROM \"Shop\".\"LiveEntry\"")" = 2 ] || { echo "pg19-qti: LiveEntry lacks the live documents" >&2; exit 1; }
	[ "$(run "$d" -c "SELECT count(*) FROM \"Shop\".\"LiveFacetSubject\"")" = 2 ] || { echo "pg19-qti: LiveFacetSubject lacks the documents LiveEntry gained" >&2; exit 1; }
	le_call "d1's second version" "$versions" "'{d1}', '{item}', '{2}', '{T1b}'"
	le_call "d1's change to it (the earlier change superseded)" "$changes" "'{15}', '{d1}', '{item}', '{1}', '{2}', '{live}', '{2}'"
	[ "$(run "$d" -c "SELECT \"createdAt\" FROM \"Shop\".\"LiveFacetSubject\" WHERE identifier = 'd1'")" = 15 ] || { echo "pg19-qti: LiveFacetSubject kept d1's superseded change" >&2; exit 1; }
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
	le_call "two documents' keys" "$keys" "$(rows_of '{d1,d2}' '{item,item}')"
	le_call "their first versions" "$versions" "$(rows_of '{d1,d2}' '{item,item}' '{1,1}' '{T1,T2}')"
	le_call "their first live changes" "$changes" "$(rows_of '{10,20}' '{d1,d2}' '{item,item}' '{0,0}' '{1,1}' '{live,live}' '{1,1}')"
	[ "$(run "$d" -c "SELECT count(*) FROM \"Shop\".\"LiveEntry\"")" = 2 ] || { echo "pg19-qti: LiveEntry lacks the live documents" >&2; exit 1; }
	le_call "d1's second version" "$versions" "$(rows_of '{d1}' '{item}' '{2}' '{T1b}')"
	le_call "d1's change to it (the earlier change superseded)" "$changes" "$(rows_of '{10}' '{d1}' '{item}' '{1}' '{2}' '{live}' '{2}')"
>>>>>>> 2704090b39281813e613957ec388bf65ccd99f35:compiler/lower/test/pg19-qti.sh
	[ "$(run "$d" -c "SELECT title || ':' || version FROM \"Shop\".\"LiveEntry\" WHERE identifier = 'd1'")" = "T1b:2" ] || { echo "pg19-qti: LiveEntry kept d1's superseded version" >&2; exit 1; }
	le_call "d2 withdrawn" "$changes" "$(rows_of '{20}' '{d2}' '{item}' '{1}' '{2}' '{withdrawn}' '{1}')"
=======
	[ "$(run "$d" -c "SELECT title || ':' || version FROM \"Shop\".\"LiveEntry\" WHERE identifier = 'd1'")" = "T1b:2" ] || { echo "pg19-qti: LiveEntry kept d1's superseded version" >&2; exit 1; }
	le_call "d2 withdrawn" "$changes" "'{20}', '{d2}', '{item}', '{1}', '{2}', '{withdrawn}', '{1}'"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	le_call "two documents' keys" "$keys" "$(rows_of '{d1,d2}' '{item,item}')"
	le_call "their first versions" "$versions" "$(rows_of '{d1,d2}' '{item,item}' '{1,1}' '{T1,T2}')"
	le_call "their subjects" "$facets" "$(rows_of '{subject,subject}' '{d1,d2}' '{item,item}' '{math,art}')"
	[ -z "$(run "$d" -c "SELECT 1 FROM \"Shop\".\"LiveFacetSubject\"")" ] || { echo "pg19-qti: LiveFacetSubject holds a document no live change states" >&2; exit 1; }
	le_call "their first live changes" "$changes" "$(rows_of '{10,20}' '{d1,d2}' '{item,item}' '{0,0}' '{1,1}' '{live,live}' '{1,1}')"
	[ "$(run "$d" -c "SELECT count(*) FROM \"Shop\".\"LiveEntry\"")" = 2 ] || { echo "pg19-qti: LiveEntry lacks the live documents" >&2; exit 1; }
	[ "$(run "$d" -c "SELECT count(*) FROM \"Shop\".\"LiveFacetSubject\"")" = 2 ] || { echo "pg19-qti: LiveFacetSubject lacks the documents LiveEntry gained" >&2; exit 1; }
	le_call "d1's second version" "$versions" "$(rows_of '{d1}' '{item}' '{2}' '{T1b}')"
	le_call "d1's change to it (the earlier change superseded)" "$changes" "$(rows_of '{15}' '{d1}' '{item}' '{1}' '{2}' '{live}' '{2}')"
	[ "$(run "$d" -c "SELECT \"createdAt\" FROM \"Shop\".\"LiveFacetSubject\" WHERE identifier = 'd1'")" = 15 ] || { echo "pg19-qti: LiveFacetSubject kept d1's superseded change" >&2; exit 1; }
	[ "$(run "$d" -c "SELECT title || ':' || version FROM \"Shop\".\"LiveEntry\" WHERE identifier = 'd1'")" = "T1b:2" ] || { echo "pg19-qti: LiveEntry kept d1's superseded version" >&2; exit 1; }
	le_call "d2 withdrawn" "$changes" "$(rows_of '{20}' '{d2}' '{item}' '{1}' '{2}' '{withdrawn}' '{1}')"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	[ -z "$(run "$d" -c "SELECT 1 FROM \"Shop\".\"LiveEntry\" WHERE identifier = 'd2'")" ] || { echo "pg19-qti: LiveEntry kept a withdrawn document" >&2; exit 1; }
	[ -z "$(run "$d" -c "SELECT 1 FROM \"Shop\".\"LiveFacetSubject\" WHERE identifier = 'd2'")" ] || { echo "pg19-qti: LiveFacetSubject kept a withdrawn document" >&2; exit 1; }
	grep -q 'Index.*Scan using "\{0,1\}LiveFacetSubject__pkey"\{0,1\} on "\{0,1\}LiveFacetSubject"\{0,1\} ' <<<"$seen" || { printf 'pg19-qti: no cascade statement sought LiveFacetSubject by its key:\n%s\n' "$seen" >&2; exit 1; }
	grep -q 'Index.*Scan using "\{0,1\}LiveEntry__pkey"\{0,1\} on "\{0,1\}LiveEntry"\{0,1\} ' <<<"$seen" || { printf 'pg19-qti: no maintenance statement sought LiveEntry by its key:\n%s\n' "$seen" >&2; exit 1; }
	[ "$(run "$d" -c "SELECT count(*) FROM \"Shop\".\"VersionDigest\" WHERE identifier = 'd1'")" = 2 ] || { echo "pg19-qti: VersionDigest lacks d1's versions" >&2; exit 1; }
	grep -q 'Index.*Scan using "\{0,1\}VersionDigest__pkey"\{0,1\} on "\{0,1\}VersionDigest"\{0,1\} ' <<<"$seen" || { printf 'pg19-qti: no maintenance statement sought VersionDigest by its key:\n%s\n' "$seen" >&2; exit 1; }
	# the page: its first statement, under its generic plan, walks the kind's (createdAt, identifier) order of LiveEntry
	page=$(perl -ne 'print $1 if /livePage.*?first: \{ statement: \{ name: "[^"]+", text: "((?:[^"\\]|\\.)*)"/' "$g/shop.schema.g.ts" | sed 's/\\"/"/g')
	[ -n "$page" ] || { echo "pg19-qti: livePage's first statement is missing" >&2; exit 1; }
	run "$d" -c "INSERT INTO \"Shop\".\"LiveEntry\" SELECT i, 'x' || i, 'item', 't', 1 FROM generate_series(1, 20000) i" -c "ANALYZE"
	plan=$(run "$d" -c "SET plan_cache_mode = force_generic_plan" -c "PREPARE lp(text, int8) AS $page" -c "EXPLAIN (COSTS OFF) EXECUTE lp('item', 10)")
	if grep -qE 'Sort|Seq Scan' <<<"$plan" || ! grep -q 'LiveEntry__kind__createdAt__identifier__idx' <<<"$plan"; then
		printf 'pg19-qti: livePage does not walk LiveEntry'"'"'s page index:\n%s\n%s\n' "$page" "$plan" >&2; exit 1
	fi
	echo "pg19-qti: LiveEntry, VersionDigest (a computed head) and LiveFacetSubject (over LiveEntry, kept by its cascade), stored, equal their definitions after seven writes, every maintenance statement a seek; LiveEntry's page walks (kind, createdAt, identifier), no Sort"
fi
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> dc47d169992ea50adedd188862fb4920b353c240:compiler/lower/test/pg19-qti.sh
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# A bulk lock group (lane N-BULKLOCK; fixture bulk.desc, QTI's TimebackKey: keyed by (identifier text, kind), bulk by
# kind). patchMany, a batch put, holds one advisory lock per kind it writes, exclusive, whatever its row count; patchOne,
# a put of one key, holds its kind's lock shared and its (identifier, kind) lock exclusive. Its first call is a text
# key's lock id: the internals helper utf8_bytes is installed and its owner reaches it (USAGE and EXECUTE).
g="$here/golden/bulk"
if required "$g/bulk.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install bulk "$g/bulk.ddl.sql"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	# patchMany takes its rows as one array of its row type (digest, identifier, kind); patchOne its key's three scalars
	many=$(grep -o 'w__[a-z0-9]*(\$1::"__grizzle__Bulk"\.t__[a-z0-9]*\[\]' "$g/bulk.statements.sql" | sed 's/(.*//')
	row=$(grep -o 'w__[a-z0-9]*(\$1::"__grizzle__Bulk"\.t__[a-z0-9]*\[\]' "$g/bulk.statements.sql" | sed 's/.*(\$1::\(.*\)\[\]$/\1/')
=======
	many=$(grep -o 'w__[a-z0-9]*(\$1::bytea\[\]' "$g/bulk.statements.sql" | sed 's/(.*//')
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	# patchMany takes its rows as one array of its row type (digest, identifier, kind); patchOne its key's three scalars
	many=$(grep -o 'w__[a-z0-9]*(\$1::"__grizzle__Bulk"\.t__[a-z0-9]*\[\]' "$g/bulk.statements.sql" | sed 's/(.*//')
	row=$(grep -o 'w__[a-z0-9]*(\$1::"__grizzle__Bulk"\.t__[a-z0-9]*\[\]' "$g/bulk.statements.sql" | sed 's/.*(\$1::\(.*\)\[\]$/\1/')
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	# patchMany takes its rows as one array of its row type (digest, identifier, kind); patchOne its key's three scalars
	many=$(grep -o 'w__[a-z0-9]*(\$1::"__grizzle__Bulk"\.t__[a-z0-9]*\[\]' "$g/bulk.statements.sql" | sed 's/(.*//')
	row=$(grep -o 'w__[a-z0-9]*(\$1::"__grizzle__Bulk"\.t__[a-z0-9]*\[\]' "$g/bulk.statements.sql" | sed 's/.*(\$1::\(.*\)\[\]$/\1/')
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	one=$(grep -o 'w__[a-z0-9]*(\$1::bytea,' "$g/bulk.statements.sql" | sed 's/(.*//')
	as="LOAD 'pg_plan_advice'; SET ROLE \"l__Bulk__app\"; SET ROLE \"r__Bulk__patcher\"; SET grizzle_r.claims = '{}';"
	callOne() { echo "SELECT \"__grizzle__Bulk\".$one(pg_catalog.sha256('$1'::bytea), '$1', $2::int2);"; }
	out=$(psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -c "$as $(callOne first 0)" 2>&1) \
		|| { printf 'pg19-qti: a text-keyed group'"'"'s first call failed:\n%s\n' "$out" >&2; exit 1; }
	echo "pg19-qti: a text-keyed lock group's first call takes its lock (utf8_bytes installed, its owner reaches it)"
	rows=100000
	race=$(mktemp -d)
	coproc A { psql -X -q -A -t -d "$d" -v VERBOSITY=verbose >"$race/A" 2>&1; }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	echo "BEGIN; $as SELECT \"__grizzle__Bulk\".$many(ARRAY(SELECT ROW(pg_catalog.sha256(i::text::bytea), 'k' || i, (i % 2)::int2)::$row FROM generate_series(1, $rows) AS i)); RESET ROLE; SELECT 'A holds ' || count(*) FROM pg_locks WHERE pid = pg_backend_pid() AND locktype = 'advisory';" >&"${A[1]}"
=======
	echo "BEGIN; $as SELECT \"__grizzle__Bulk\".$many(ARRAY(SELECT pg_catalog.sha256(i::text::bytea) FROM generate_series(1, $rows) AS i), ARRAY(SELECT 'k' || i FROM generate_series(1, $rows) AS i), ARRAY(SELECT (i % 2)::int2 FROM generate_series(1, $rows) AS i)); RESET ROLE; SELECT 'A holds ' || count(*) FROM pg_locks WHERE pid = pg_backend_pid() AND locktype = 'advisory';" >&"${A[1]}"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	echo "BEGIN; $as SELECT \"__grizzle__Bulk\".$many(ARRAY(SELECT ROW(pg_catalog.sha256(i::text::bytea), 'k' || i, (i % 2)::int2)::$row FROM generate_series(1, $rows) AS i)); RESET ROLE; SELECT 'A holds ' || count(*) FROM pg_locks WHERE pid = pg_backend_pid() AND locktype = 'advisory';" >&"${A[1]}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	echo "BEGIN; $as SELECT \"__grizzle__Bulk\".$many(ARRAY(SELECT ROW(pg_catalog.sha256(i::text::bytea), 'k' || i, (i % 2)::int2)::$row FROM generate_series(1, $rows) AS i)); RESET ROLE; SELECT 'A holds ' || count(*) FROM pg_locks WHERE pid = pg_backend_pid() AND locktype = 'advisory';" >&"${A[1]}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	for _ in $(seq 600); do grep -q "A holds" "$race/A" && break; grep -q ERROR "$race/A" && break; sleep 0.1; done
	held=$(sed -n 's/^A holds //p' "$race/A")
	if [ "$held" != 2 ]; then
		echo '\q' >&"${A[1]}"; wait
		printf 'pg19-qti: a %s-row batch of two kinds holds %s advisory locks, not 2:\n%s\n' "$rows" "${held:-no}" "$(cat "$race/A")" >&2; exit 1
	fi
	# a key of a kind the batch holds waits (lock_timeout: 55P03); a key of a kind it does not hold does not
	waits=$(psql -X -q -A -t -d "$d" -v VERBOSITY=verbose -c "SET lock_timeout = '2s'; $as $(callOne waits 0)" 2>&1 || true)
	free=$(psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -c "SET lock_timeout = '2s'; $as $(callOne free 2)" 2>&1) || free="ERROR $free"
	echo "COMMIT;" >&"${A[1]}"; echo '\q' >&"${A[1]}"; wait
	grep -q "ERROR:  55P03" <<<"$waits" || { printf 'pg19-qti: a key of a kind a batch holds did not wait on it:\n%s\n' "$waits" >&2; exit 1; }
	grep -q "ERROR" <<<"$free" && { printf 'pg19-qti: a key of a kind no batch holds waited:\n%s\n' "$free" >&2; exit 1; }
	[ "$(run "$d" -c "SELECT count(*) FROM \"Bulk\".\"TimebackKey\"")" = $((rows + 2)) ] \
		|| { echo "pg19-qti: the batch did not write its $rows keys" >&2; exit 1; }
	# two keys of one kind: neither waits on the other (the kind's lock is shared between them)
	coproc B { psql -X -q -A -t -d "$d" >"$race/B" 2>&1; }
	echo "BEGIN; $as $(callOne x 0) SELECT 'B holds';" >&"${B[1]}"
	for _ in $(seq 100); do grep -q "B holds" "$race/B" && break; sleep 0.1; done
	other=$(psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -c "SET lock_timeout = '2s'; $as $(callOne y 0)" 2>&1) || other="ERROR $other"
	same=$(psql -X -q -A -t -d "$d" -v VERBOSITY=verbose -c "SET lock_timeout = '2s'; $as $(callOne x 0)" 2>&1 || true)
	echo "COMMIT;" >&"${B[1]}"; echo '\q' >&"${B[1]}"; wait
	grep -q "B holds" "$race/B" || { printf 'pg19-qti: the first key'"'"'s put did not hold:\n%s\n' "$(cat "$race/B")" >&2; exit 1; }
	grep -q "ERROR" <<<"$other" && { printf 'pg19-qti: a key waited on another key of its kind:\n%s\n' "$other" >&2; exit 1; }
	grep -q "ERROR:  55P03" <<<"$same" || { printf 'pg19-qti: a key did not wait on its own key held:\n%s\n' "$same" >&2; exit 1; }
	rm -r "$race"
	echo "pg19-qti: a $rows-row bulk batch of two kinds holds 2 advisory locks; a key of a held kind waits, of another kind does not; two keys of one kind do not wait on each other, one key on itself does"
fi

# A change of three branches (fixtures/branches.desc, lane N-STRATA, QTI's PutAttempt): attempt inserts one Attempt row
# of its key from whichever branch holds, each branch an insert's rules proved disjoint from the others by its
# selections (a semijoin and an antijoin of one bound query, `live` or `banned`), the change one statement over their
# union: a key no Item holds is missing, one Banned holds forbidden, any other allowed; exactly one row each.
g="$here/golden/branches"
if required "$g/branches.ddl.sql"; then
	install branches "$g/branches.ddl.sql"
	call=$(grep -E "PREPARE $(jq -er '.attempt | if length == 1 then .[0] else error("not one statement") end' "$g/branches.programs.json")\(" "$g/branches.statements.sql")
	cname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$call")
	run "$d" -c "INSERT INTO \"Branches\".\"Item\" VALUES ('a'), ('b')" -c "INSERT INTO \"Branches\".\"Banned\" VALUES ('b')"
	as=(-c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__Branches__till"' -c 'SET ROLE "r__Branches__clerk"' -c "SET plan_cache_mode = force_generic_plan"
		-c "SET grizzle_r.claims = '{}'")
	for k in a b c; do run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname('$k')" >/dev/null; done
	got=$(run "$d" -c 'SELECT "id", "outcome" FROM "Branches"."Attempt" ORDER BY 1')
	want=$(printf '%s\n' "a|allowed" "b|forbidden" "c|missing")
	if [ "$got" != "$want" ]; then
		printf 'pg19-qti: attempt wrote:\n%s\nexpected:\n%s\n' "$got" "$want" >&2
		exit 1
	fi
	echo "pg19-qti: attempt's three disjoint branches write one Attempt row each: allowed, forbidden, missing"
	# Each branch is a rule reading no relation (Plan.Node's ConstRow): its arm one row under its tests, each a keyed
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	# probe run once (exists_<k>). The split read under the write function's own advice: every item matched, every
	# relation read by its key index, no Seq Scan.
	split=$(sed -n "s/.*SET LOCAL pg_plan_advice.advice = E''\(NO_GATHER(q__[^']*\)'';.*SELECT coalesce(array_agg(__c.p__2), ''{}''), coalesce(array_agg(__c.p__3), ''{}'') INTO p__2, p__3 FROM (\(.*\)) AS __c(p__2, p__3);.*/\1\t\2/p" "$g/branches.ddl.sql")
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	# probe run once (exists_<k>). The split read runs as the write function runs it: wrapped as __c, under the advice the
	# function sets for it (the read's 18 items under their plans, the wrapper's NO_GATHER(__c) beside them), so EXPLAIN
	# states the wrapped statement whole: every item matched, every relation read by its key index, no Seq Scan.
	split=$(sed -n "s/.*SET LOCAL pg_plan_advice.advice = E''\(NO_GATHER(q__[^']*\)'';.*\(SELECT coalesce(array_agg(__c.p__2), ''{}''), coalesce(array_agg(__c.p__3), ''{}'')\) INTO p__2, p__3 \(FROM (.*) AS __c(p__2, p__3)\);.*/\1\t\2 \3/p" "$g/branches.ddl.sql")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	advice=$(cut -f1 <<<"$split")
	read=$(cut -f2 <<<"$split" | sed "s/''/'/g; s/\$1/'a'::text/g")
	[ -n "$advice" ] && [ -n "$read" ] || { echo "pg19-qti: attempt's split read is not one advised SELECT of the write function" >&2; exit 1; }
	plan=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET pg_plan_advice.advice = '$advice'" -c "EXPLAIN (COSTS OFF) $read")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	if grep -q "Seq Scan\|/\* \(not matched\|failed\|partially matched\|conflicting\)" <<<"$plan" || [ "$(grep -c "/\* matched \*/" <<<"$plan")" != 18 ]; then
		printf 'pg19-qti: attempt'"'"'s split read is not planned as its advice states:\n%s\n' "$plan" >&2
		exit 1
	fi
	echo "pg19-qti: attempt's split read: three FROM-less arms, five keyed probes (exists_1..5), 18 advice items matched, no Seq Scan"
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if grep -q "Seq Scan\|/\* \(not matched\|failed\|partially matched\|conflicting\)" <<<"$plan" || [ "$(grep -c "/\* matched \*/" <<<"$plan")" != 19 ]; then
		printf 'pg19-qti: attempt'"'"'s split read is not planned as its advice states:\n%s\n' "$plan" >&2
		exit 1
	fi
	# And the write itself, called under pg_plan_advice's feedback: no statement or PL/pgSQL expression of it plans under
	# advice it does not match (a warning for any item not fully matched, contrib/pg_plan_advice).
	feedback=$(psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 "${as[@]}" -c "SET pg_plan_advice.feedback_warnings = on" -c "$call" -c "EXECUTE $cname('a')" 2>&1 >/dev/null)
	if [ -n "$feedback" ]; then
		printf 'pg19-qti: attempt plans under advice it does not match:\n%s\n' "$feedback" >&2
		exit 1
	fi
	echo "pg19-qti: attempt's split read: three FROM-less arms, five keyed probes (exists_1..5), its 18 advice items and its wrapper's matched, no Seq Scan; the write called under feedback warnings raises none"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	# Concurrent calls: two sessions attempt the same 300 keys in opposite orders (Item holds k1..k200, Banned the even
	# ones; m1..m100 are missing), so every key is written while the other session writes it. Each key lands exactly once,
	# in exactly its branch: none in two, none lost, and no call fails (the replay check finds the same outcome).
	run "$d" -c "INSERT INTO \"Branches\".\"Item\" SELECT 'k' || i FROM generate_series(1, 200) i" \
		-c "INSERT INTO \"Branches\".\"Banned\" SELECT 'k' || i FROM generate_series(2, 200, 2) i"
	keys=$( (seq 1 200 | sed "s/^/k/"; seq 1 100 | sed "s/^/m/") )
	race=$(mktemp -d)
	for order in cat tac; do
		( for k in $($order <<<"$keys"); do printf "EXECUTE %s('%s');\n" "$cname" "$k"; done ) > "$race/$order.sql"
		run "$d" "${as[@]}" -c "$call" -f "$race/$order.sql" > "$race/$order.out" 2>&1 &
	done
	wait
	if grep -q "ERROR" "$race"/*.out; then
		printf 'pg19-qti: a concurrent attempt failed:\n%s\n' "$(grep ERROR "$race"/*.out | head -5)" >&2
		exit 1
	fi
	got=$(run "$d" -c "SELECT count(*), count(DISTINCT \"id\"),
		count(*) FILTER (WHERE \"outcome\" = (CASE WHEN \"id\" LIKE 'm%' OR \"id\" = 'c' THEN 'missing'
			WHEN \"id\" = 'b' OR (\"id\" LIKE 'k%' AND substr(\"id\", 2)::int % 2 = 0) THEN 'forbidden' ELSE 'allowed' END))
		FROM \"Branches\".\"Attempt\"")
	if [ "$got" != "303|303|303" ]; then
		printf 'pg19-qti: concurrent attempts wrote (rows|keys|in their branch) %s, expected 303|303|303\n' "$got" >&2
		exit 1
	fi
	rm -r "$race"
	echo "pg19-qti: two sessions attempting 300 keys at once write each key once, in its one branch (303 rows, 101 in each branch)"
fi

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# An existence test over one relation, no predicate and nothing bound (fixtures/exists-any.desc, metis's nextPlace arm
# `r.antijoin(greatest.bind({}), {})`, greatest an order and a take of one, which the test reads as its rules'
# emptiness): Analysis.Closure's ReadsAny, asked the key order and returning no column, so its probe is advised an
# INDEX_ONLY_SCAN of the key index (PostgreSQL builds no plain index path for a scan of no condition and no order),
# which stops at its first entry, O(log n), never a Seq Scan, no node disabled (the advice matched) and no declared
# scan. nextPlace answers 0 while AssignmentNumber is empty, and no row once it holds one.
g="$here/golden/exists-any"
if required "$g/shop.ddl.sql"; then
	install exists_any "$g/shop.ddl.sql"
	probe=$(sed -n 1p "$g/shop.statements.sql")
	expect "nextPlace (an empty series)" "$d" "$probe" "" "0" "AssignmentNumber__pkey"
	run "$d" -c "INSERT INTO \"Shop\".\"AssignmentNumber\" (\"number\") SELECT generate_series(0, 4999)" -c "ANALYZE"
	expect "nextPlace (a series of 5000)" "$d" "$probe" "" "" "AssignmentNumber__pkey"
	pname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$probe")
	plan=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$probe" -c "EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF) EXECUTE $pname")
	if ! grep -q 'Index Only Scan using "\{0,1\}AssignmentNumber__pkey' <<<"$plan" || ! grep -q 'Heap Fetches:' <<<"$plan" || grep -q 'Seq Scan\|Disabled: true' <<<"$plan"; then
		printf 'pg19-qti: nextPlace'"'"'s probe is not one index-only probe of AssignmentNumber__pkey:\n%s\n' "$plan" >&2
		exit 1
	fi
	echo "$plan"
	echo "pg19-qti: nextPlace's existence probe of AssignmentNumber is an index-only probe of its key index, no sequential scan"
fi

# A write whose materialized fence holds an antijoin (fixtures/fence-scope.desc, qti-pie's lam mirror3, lane R4-SCOPE):
# the fence's select list names only the relations its FROM holds, never the antijoin's inner side its NOT EXISTS reads.
# grizzle 9a61a3e6 printed `g__14."at"` in the CTE q__16's select list, g__14 bound only inside the NOT EXISTS, and the
# call failed with 42P01 "missing FROM-clause entry for table g__14" (PostgreSQL parses a PL/pgSQL statement when it
# first runs it, so DDL alone does not show it). itemAnswer, called as the learner, runs every statement it holds.
g="$here/golden/fence-scope"
if required "$g/lam.ddl.sql"; then
	install fencescope "$g/lam.ddl.sql"
	call=$(grep -E "PREPARE $(jq -er '.itemAnswer | if length == 1 then .[0] else error("not one statement") end' "$g/lam.programs.json")\(" "$g/lam.statements.sql")
	cname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$call")
	as=(-c "LOAD 'pg_plan_advice'" -c 'SET ROLE "l__lam_laws__learner_app"' -c 'SET ROLE "r__lam_laws__learner"' -c "SET plan_cache_mode = force_generic_plan"
		-c "SET grizzle_r.claims = '{\"LamSession__sub\": \"u1\"}'")
	if ! got=$(run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname('{}', '{}', 'p', 1)" 2>&1); then
		printf 'pg19-qti: itemAnswer failed:\n%s\n' "$got" >&2
		exit 1
	fi
	echo "pg19-qti: itemAnswer runs every statement it holds, its fences naming only the relations their FROM holds"
fi

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
# A set-wise check into a derived parent through an aggregate arm (fixtures/pull-tally.desc, qti-pie Checks' law
# CheckPulls.in_10: PullDone[store, source, tests] ⊆ TestTally[store, source, n], TestTally = (Pull ▷ PullTest, n = 0)
# ∪ γ count(PullTest) by (source, store)). closePull's commit-time probe reads TestTally through its definition at the
# call's keys alone: arm (A) seeks Pull by its key under an antijoin seeking PullTest by its (store, source) prefix; arm
# (B) counts each of the call's keys' groups over PullTest's (store, source) prefix (the keys a set, one group each),
# compared to `tests`. Plan contract: the probe seeks Pull by Pull__pkey and PullTest by PullTest__pkey, scans no table,
# and its PullTest index searches are k for a call of k closings at their counts (one group counted each; the arm (A)
# test runs only for a closing arm (B) does not hold), the same over twice the table. A closing whose count is its pull's tests (or 0 where it holds none) is
# accepted; any other is refused 23514 in_10 with exactly its key in DETAIL. Neither closePull nor openPull locks.
g="$here/golden/pull-tally"
if required "$g/checks.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install pull_tally "$g/checks.ddl.sql"
	load_pulls() { # load_pulls <first> <last> <tests each>: pulls of store st, each holding its tests; 50 tests named
		run "$d" -c "INSERT INTO \"Checks\".\"Subject\" (\"digest\", \"registry\", \"test\") SELECT sha256(convert_to('t' || i, 'UTF8')), decode(repeat('11', 32), 'hex'), 't' || i FROM generate_series(1, 50) AS i ON CONFLICT DO NOTHING" \
			-c "INSERT INTO \"Checks\".\"Pull\" (\"kind\", \"registry\", \"source\", \"store\") SELECT 0, decode(repeat('11', 32), 'hex'), s, 'st' FROM generate_series($1, $2) AS s" \
			-c "INSERT INTO \"Checks\".\"PullTest\" (\"digest\", \"registry\", \"source\", \"store\", \"test\") SELECT sha256(convert_to('t' || i, 'UTF8')), decode(repeat('11', 32), 'hex'), s, 'st', 't' || i FROM generate_series($1, $2) AS s, generate_series(1, $3) AS i" \
			-c "ANALYZE"
	}
	load_pulls 1 2000 50
	load_pulls 2001 2100 0
	close=$(grep "$(grep '^CREATE FUNCTION "__grizzle__CheckPulls".w__.*INSERT INTO "Checks"."PullDone"' "$g/checks.ddl.sql" | sed -n 's/^CREATE FUNCTION "__grizzle__CheckPulls".\(w__[a-z0-9]*\)(.*/\1/p')(" "$g/checks.statements.sql")
	cname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$close")
	tally_call() { # tally_call <args>: closePull as the loader's principal, rolled back, each nested plan analyzed
		psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c "LOAD 'auto_explain'" \
			-c "SET auto_explain.log_min_duration = 0" -c "SET auto_explain.log_nested_statements = on" -c "SET auto_explain.log_analyze = on" \
			-c "SET auto_explain.log_timing = off" -c "SET client_min_messages = log" \
			-c 'SET ROLE "l__CheckPulls__check_loader"' -c 'SET ROLE "r__CheckPulls__check_loader_loader"' -c "SET grizzle_r.claims = '{}'" \
			-c "$close" -c "BEGIN" -c "EXECUTE $cname($1)" -c "ROLLBACK" 2>&1
	}
	# the probe's plan: from its statement's text to the next statement's
	probe_plan() { awk '/Query Text: .*WITH q__/ {on = 1; print; next} /Query Text:/ {on = 0} on' <<<"$1"; }
	# PullTest__pkey's index searches in the probe, summed over its nodes
	searches() { probe_plan "$1" | awk '/Index.*Scan using "PullTest__pkey"/ {s = 1; next} s && /Index Searches:/ {n += $NF; s = 0} END {print n + 0}'; }
	keys() { # keys <first> <count> <tests>: closePull's four arrays for count closings of store st from source first
		local refused="" source="" store="" tests="" i
		for i in $(seq "$1" $(($1 + $2 - 1))); do refused+="0,"; source+="$i,"; store+="st,"; tests+="$3,"; done
		echo "'{${refused%,}}', '{${source%,}}', '{${store%,}}', '{${tests%,}}'"
	}
	out=$(tally_call "$(keys 7 1 50)")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a closing of its count was refused:\n%s\n' "$out" >&2; exit 1; }
	plan=$(probe_plan "$out")
	if grep -q "Seq Scan" <<<"$plan" || ! grep -q 'Index.*Scan using "Pull__pkey" on "Pull"' <<<"$plan" || ! grep -q 'Index.*Scan using "PullTest__pkey" on "PullTest"' <<<"$plan"; then
		printf 'pg19-qti: closePull'"'"'s probe of TestTally does not seek Pull and PullTest by their keys alone:\n%s\n' "$plan" >&2
		exit 1
	fi
	out=$(tally_call "$(keys 2050 1 0)")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a closing of a pull holding no test, at 0, was refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(tally_call "$(keys 3 1 49)" || true)
	if ! grep -q "ERROR:  23514:" <<<"$out" || ! grep -q 'CONSTRAINT NAME:  in_10$' <<<"$out" || ! grep -qF 'DETAIL:  {"(3,st)"}' <<<"$out"; then
		printf 'pg19-qti: a closing at 49 of a pull holding 50 tests was not refused 23514 in_10 with its key:\n%s\n' "$out" >&2; exit 1
	fi
	out=$(tally_call "$(keys 2051 1 1)" || true)
	if ! grep -q "ERROR:  23514:" <<<"$out" || ! grep -qF 'DETAIL:  {"(2051,st)"}' <<<"$out"; then
		printf 'pg19-qti: a closing at 1 of a pull holding no test was not refused 23514 in_10 with its key:\n%s\n' "$out" >&2; exit 1
	fi
	one=$(searches "$(tally_call "$(keys 100 1 50)")")
	eight=$(searches "$(tally_call "$(keys 100 8 50)")")
	load_pulls 2101 4100 50
	doubled=$(searches "$(tally_call "$(keys 100 8 50)")")
	if [ "$one" != 1 ] || [ "$eight" != 8 ] || [ "$doubled" != 8 ]; then
		printf 'pg19-qti: closePull'"'"'s probe searched PullTest__pkey %s times for 1 closing and %s for 8, %s for 8 over twice the table; 1, 8 and 8 bound it\n' "$one" "$eight" "$doubled" >&2
		exit 1
	fi
	# no lock: TestTally reads Pull positively and Pull only gains rows, so openPull can only add parent rows and undoes
	# no find; PullTest, read under the antijoin and the count, has no served writer. Neither write takes an advisory
	# lock (a PullTest writer, once one compiles, takes the check's (store, source) key lock, and this law turns red).
	if grep '^CREATE FUNCTION "__grizzle__CheckPulls".w__' "$g/checks.ddl.sql" | grep -q pg_advisory; then
		printf 'pg19-qti: a write of pull-tally takes an advisory lock, though no served write can remove a TestTally row\n' >&2
		exit 1
	fi
	echo "pg19-qti: closePull's probe of TestTally through its aggregate arm admits its count and refuses another, seeking Pull and PullTest by their keys, k PullTest searches for k closings whatever the table holds"
fi

# A tuple law over a derived relation whose arrivals a write adds through its stamp (fixture lamb-laws.desc, qti-pie's
# ledger mirror at b47ffa2d: Ended_part_never_saved, saved <= ended over PartSnapshot = ResponseSnapshot ⋈ PartEnd on
# (child, stage, part)). save inserts a stamped ResponseSnapshot; its arrivals into PartSnapshot are the call's own rows
# joined to PartEnd by its key, the law's judge seeks PartEnd by PartEnd__pkey and scans no table. A save before its
# part's end is accepted; a save serialized after its part's end (the end committed first, so the save's stamp is later)
# is refused 23514 under the law's name with the snapshot's key in DETAIL, the row lane LA's exercise saw committed when
# the law could not be declared.
g="$here/golden/lamb-laws"
if required "$g/lamb.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install lamb_laws "$g/lamb.ddl.sql"
	# other children's moments and part ends, enough that a whole read of PartEnd is the plan's dearer choice
	run "$d" -c "INSERT INTO \"lamb\".\"TestMoment\" (\"at\", \"child\", \"stage\") SELECT i, 'x' || i, 1 FROM generate_series(1, 20000) AS i" \
		-c "INSERT INTO \"lamb\".\"PartEnd\" (\"at\", \"child\", \"part\", \"stage\") SELECT i, 'x' || i, 1, 1 FROM generate_series(1, 20000) AS i" -c "ANALYZE"
	run "$d" -c "INSERT INTO \"lamb\".\"Account\" (\"clerk\", \"person\") VALUES ('c-d', 's-d')" \
		-c "INSERT INTO \"lamb\".\"Member\" (\"child\", \"part\", \"path\", \"stage\") VALUES ('s-d', 1, 'd.xml', 5), ('s-d', 1, 'e.xml', 6)"
	saveOf=$(grep "PREPARE $(jq -r '.save[0]' "$g/lamb.programs.json")(" "$g/lamb.statements.sql")
	endOf=$(grep "PREPARE $(jq -r '.endPart[0]' "$g/lamb.programs.json")(" "$g/lamb.statements.sql")
	lamb_call() { # lamb_call <PREPARE line> <args>: as the learner c-d, each nested plan logged
		local name
		name=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$1")
		psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c "LOAD 'auto_explain'" \
			-c "SET auto_explain.log_min_duration = 0" -c "SET auto_explain.log_nested_statements = on" -c "SET client_min_messages = log" \
			-c 'SET ROLE "l__lamb_laws__learner_app"' -c 'SET ROLE "r__lamb_laws__learner"' -c "SET grizzle_r.claims = '{\"Sess__sub\": \"c-d\"}'" \
			-c "$1" -c "EXECUTE $name($2)" 2>&1
	}
	out=$(lamb_call "$saveOf" "'e.xml', 6")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a save before its part ended was refused:\n%s\n' "$out" >&2; exit 1; }
	# the law's probe: from its statement's text (it names `ended`) to the next statement's
	law=$(awk '/Query Text: .*"ended"/ {on = 1; print; next} /Query Text:/ {on = 0} on' <<<"$out")
	if [ -z "$law" ] || grep -q "Seq Scan" <<<"$law" || ! grep -q 'Index.*Scan using "PartEnd__pkey" on "PartEnd"' <<<"$law"; then
		printf 'pg19-qti: save'"'"'s probe of Ended_part_never_saved does not seek PartEnd by its key alone:\n%s\n' "$out" >&2; exit 1
	fi
	out=$(lamb_call "$endOf" "1, 5")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: the part'"'"'s end was refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(lamb_call "$saveOf" "'d.xml', 5" || true)
	if ! grep -q "ERROR:  23514:" <<<"$out" || ! grep -q 'CONSTRAINT NAME:  Ended_part_never_saved$' <<<"$out"; then
		printf 'pg19-qti: a save after its part'"'"'s end was not refused 23514 Ended_part_never_saved:\n%s\n' "$out" >&2; exit 1
	fi
	[ "$(run "$d" -c "SELECT count(*) FROM \"lamb\".\"ResponseSnapshot\" WHERE \"path\" = 'd.xml' AND \"kind\" = 1")" = 0 ] \
		|| { echo "pg19-qti: the refused late save left its snapshot" >&2; exit 1; }
	echo "pg19-qti: Ended_part_never_saved admits a save before its part's end and refuses one after it, its judge seeking PartEnd by its key"
fi
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea

=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# A set-wise check into a derived parent through an aggregate arm (fixtures/pull-tally.desc, qti-pie Checks' law
# CheckPulls.in_10: PullDone[store, source, tests] ⊆ TestTally[store, source, n], TestTally = (Pull ▷ PullTest, n = 0)
# ∪ γ count(PullTest) by (source, store)). closePull's commit-time probe reads TestTally through its definition at the
# call's keys alone: arm (A) seeks Pull by its key under an antijoin seeking PullTest by its (store, source) prefix; arm
# (B) counts each of the call's keys' groups over PullTest's (store, source) prefix (the keys a set, one group each),
# compared to `tests`. Plan contract: the probe seeks Pull by Pull__pkey and PullTest by PullTest__pkey, scans no table,
# and its PullTest index searches are k for a call of k closings at their counts (one group counted each; the arm (A)
# test runs only for a closing arm (B) does not hold), the same over twice the table. A closing whose count is its pull's tests (or 0 where it holds none) is
# accepted; any other is refused 23514 in_10 with exactly its key in DETAIL. Neither closePull nor openPull locks.
g="$here/golden/pull-tally"
if required "$g/checks.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install pull_tally "$g/checks.ddl.sql"
	load_pulls() { # load_pulls <first> <last> <tests each>: pulls of store st, each holding its tests; 50 tests named
		run "$d" -c "INSERT INTO \"Checks\".\"Subject\" (\"digest\", \"registry\", \"test\") SELECT sha256(convert_to('t' || i, 'UTF8')), decode(repeat('11', 32), 'hex'), 't' || i FROM generate_series(1, 50) AS i ON CONFLICT DO NOTHING" \
			-c "INSERT INTO \"Checks\".\"Pull\" (\"kind\", \"registry\", \"source\", \"store\") SELECT 0, decode(repeat('11', 32), 'hex'), s, 'st' FROM generate_series($1, $2) AS s" \
			-c "INSERT INTO \"Checks\".\"PullTest\" (\"digest\", \"registry\", \"source\", \"store\", \"test\") SELECT sha256(convert_to('t' || i, 'UTF8')), decode(repeat('11', 32), 'hex'), s, 'st', 't' || i FROM generate_series($1, $2) AS s, generate_series(1, $3) AS i" \
			-c "ANALYZE"
	}
	load_pulls 1 2000 50
	load_pulls 2001 2100 0
	close=$(grep "$(grep '^CREATE FUNCTION "__grizzle__CheckPulls".w__.*INSERT INTO "Checks"."PullDone"' "$g/checks.ddl.sql" | sed -n 's/^CREATE FUNCTION "__grizzle__CheckPulls".\(w__[a-z0-9]*\)(.*/\1/p')(" "$g/checks.statements.sql")
	cname=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$close")
	tally_call() { # tally_call <args>: closePull as the loader's principal, rolled back, each nested plan analyzed
		psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c "LOAD 'auto_explain'" \
			-c "SET auto_explain.log_min_duration = 0" -c "SET auto_explain.log_nested_statements = on" -c "SET auto_explain.log_analyze = on" \
			-c "SET auto_explain.log_timing = off" -c "SET client_min_messages = log" \
			-c 'SET ROLE "l__CheckPulls__check_loader"' -c 'SET ROLE "r__CheckPulls__check_loader_loader"' -c "SET grizzle_r.claims = '{}'" \
			-c "$close" -c "BEGIN" -c "EXECUTE $cname($1)" -c "ROLLBACK" 2>&1
	}
	# the probe's plan: from its statement's text to the next statement's
	probe_plan() { awk '/Query Text: .*WITH q__/ {on = 1; print; next} /Query Text:/ {on = 0} on' <<<"$1"; }
	# PullTest__pkey's index searches in the probe, summed over its nodes
	searches() { probe_plan "$1" | awk '/Index.*Scan using "PullTest__pkey"/ {s = 1; next} s && /Index Searches:/ {n += $NF; s = 0} END {print n + 0}'; }
	keys() { # keys <first> <count> <tests>: closePull's one row array for count closings of store st from source first
		local refused="" source="" store="" tests="" i
		for i in $(seq "$1" $(($1 + $2 - 1))); do refused+="0,"; source+="$i,"; store+="st,"; tests+="$3,"; done
		rows_of "{${refused%,}}" "{${source%,}}" "{${store%,}}" "{${tests%,}}"
	}
	out=$(tally_call "$(keys 7 1 50)")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a closing of its count was refused:\n%s\n' "$out" >&2; exit 1; }
	plan=$(probe_plan "$out")
	if grep -q "Seq Scan" <<<"$plan" || ! grep -q 'Index.*Scan using "Pull__pkey" on "Pull"' <<<"$plan" || ! grep -q 'Index.*Scan using "PullTest__pkey" on "PullTest"' <<<"$plan"; then
		printf 'pg19-qti: closePull'"'"'s probe of TestTally does not seek Pull and PullTest by their keys alone:\n%s\n' "$plan" >&2
		exit 1
	fi
	out=$(tally_call "$(keys 2050 1 0)")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a closing of a pull holding no test, at 0, was refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(tally_call "$(keys 3 1 49)" || true)
	if ! grep -q "ERROR:  23514:" <<<"$out" || ! grep -q 'CONSTRAINT NAME:  in_10$' <<<"$out" || ! grep -qF 'DETAIL:  {"(3,st)"}' <<<"$out"; then
		printf 'pg19-qti: a closing at 49 of a pull holding 50 tests was not refused 23514 in_10 with its key:\n%s\n' "$out" >&2; exit 1
	fi
	out=$(tally_call "$(keys 2051 1 1)" || true)
	if ! grep -q "ERROR:  23514:" <<<"$out" || ! grep -qF 'DETAIL:  {"(2051,st)"}' <<<"$out"; then
		printf 'pg19-qti: a closing at 1 of a pull holding no test was not refused 23514 in_10 with its key:\n%s\n' "$out" >&2; exit 1
	fi
	one=$(searches "$(tally_call "$(keys 100 1 50)")")
	eight=$(searches "$(tally_call "$(keys 100 8 50)")")
	load_pulls 2101 4100 50
	doubled=$(searches "$(tally_call "$(keys 100 8 50)")")
	if [ "$one" != 1 ] || [ "$eight" != 8 ] || [ "$doubled" != 8 ]; then
		printf 'pg19-qti: closePull'"'"'s probe searched PullTest__pkey %s times for 1 closing and %s for 8, %s for 8 over twice the table; 1, 8 and 8 bound it\n' "$one" "$eight" "$doubled" >&2
		exit 1
	fi
	# no lock: TestTally reads Pull positively and Pull only gains rows, so openPull can only add parent rows and undoes
	# no find; PullTest, read under the antijoin and the count, has no served writer. Neither write takes an advisory
	# lock (a PullTest writer, once one compiles, takes the check's (store, source) key lock, and this law turns red).
	if grep '^CREATE FUNCTION "__grizzle__CheckPulls".w__' "$g/checks.ddl.sql" | grep -q pg_advisory; then
		printf 'pg19-qti: a write of pull-tally takes an advisory lock, though no served write can remove a TestTally row\n' >&2
		exit 1
	fi
	echo "pg19-qti: closePull's probe of TestTally through its aggregate arm admits its count and refuses another, seeking Pull and PullTest by their keys, k PullTest searches for k closings whatever the table holds"
fi

# A tuple law over a derived relation whose arrivals a write adds through its stamp (fixture lamb-laws.desc, qti-pie's
# ledger mirror at b47ffa2d: Ended_part_never_saved, saved <= ended over PartSnapshot = ResponseSnapshot ⋈ PartEnd on
# (child, stage, part)). save inserts a stamped ResponseSnapshot; its arrivals into PartSnapshot are the call's own rows
# joined to PartEnd by its key, the law's judge seeks PartEnd by PartEnd__pkey and scans no table. A save before its
# part's end is accepted; a save serialized after its part's end (the end committed first, so the save's stamp is later)
# is refused 23514 under the law's name with the snapshot's key in DETAIL, the row lane LA's exercise saw committed when
# the law could not be declared.
g="$here/golden/lamb-laws"
if required "$g/lamb.ddl.sql"; then
	cleanup; dbs=(); roles=()
	install lamb_laws "$g/lamb.ddl.sql"
	# other children's moments and part ends, enough that a whole read of PartEnd is the plan's dearer choice
	run "$d" -c "INSERT INTO \"lamb\".\"TestMoment\" (\"at\", \"child\", \"stage\") SELECT i, 'x' || i, 1 FROM generate_series(1, 20000) AS i" \
		-c "INSERT INTO \"lamb\".\"PartEnd\" (\"at\", \"child\", \"part\", \"stage\") SELECT i, 'x' || i, 1, 1 FROM generate_series(1, 20000) AS i" -c "ANALYZE"
	run "$d" -c "INSERT INTO \"lamb\".\"Account\" (\"clerk\", \"person\") VALUES ('c-d', 's-d')" \
		-c "INSERT INTO \"lamb\".\"Member\" (\"child\", \"part\", \"path\", \"stage\") VALUES ('s-d', 1, 'd.xml', 5), ('s-d', 1, 'e.xml', 6)"
	saveOf=$(grep "PREPARE $(jq -r '.save[0]' "$g/lamb.programs.json")(" "$g/lamb.statements.sql")
	endOf=$(grep "PREPARE $(jq -r '.endPart[0]' "$g/lamb.programs.json")(" "$g/lamb.statements.sql")
	lamb_call() { # lamb_call <PREPARE line> <args>: as the learner c-d, each nested plan logged
		local name
		name=$(sed -n 's/.*PREPARE \([^( ]*\).*/\1/p' <<<"$1")
		psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "LOAD 'pg_plan_advice'" -c "LOAD 'auto_explain'" \
			-c "SET auto_explain.log_min_duration = 0" -c "SET auto_explain.log_nested_statements = on" -c "SET client_min_messages = log" \
			-c 'SET ROLE "l__lamb_laws__learner_app"' -c 'SET ROLE "r__lamb_laws__learner"' -c "SET grizzle_r.claims = '{\"Sess__sub\": \"c-d\"}'" \
			-c "$1" -c "EXECUTE $name($2)" 2>&1
	}
	out=$(lamb_call "$saveOf" "'e.xml', 6")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: a save before its part ended was refused:\n%s\n' "$out" >&2; exit 1; }
	# the law's probe: from its statement's text (it names `ended`) to the next statement's
	law=$(awk '/Query Text: .*"ended"/ {on = 1; print; next} /Query Text:/ {on = 0} on' <<<"$out")
	if [ -z "$law" ] || grep -q "Seq Scan" <<<"$law" || ! grep -q 'Index.*Scan using "PartEnd__pkey" on "PartEnd"' <<<"$law"; then
		printf 'pg19-qti: save'"'"'s probe of Ended_part_never_saved does not seek PartEnd by its key alone:\n%s\n' "$out" >&2; exit 1
	fi
	out=$(lamb_call "$endOf" "1, 5")
	grep -q "ERROR" <<<"$out" && { printf 'pg19-qti: the part'"'"'s end was refused:\n%s\n' "$out" >&2; exit 1; }
	out=$(lamb_call "$saveOf" "'d.xml', 5" || true)
	if ! grep -q "ERROR:  23514:" <<<"$out" || ! grep -q 'CONSTRAINT NAME:  Ended_part_never_saved$' <<<"$out"; then
		printf 'pg19-qti: a save after its part'"'"'s end was not refused 23514 Ended_part_never_saved:\n%s\n' "$out" >&2; exit 1
	fi
	[ "$(run "$d" -c "SELECT count(*) FROM \"lamb\".\"ResponseSnapshot\" WHERE \"path\" = 'd.xml' AND \"kind\" = 1")" = 0 ] \
		|| { echo "pg19-qti: the refused late save left its snapshot" >&2; exit 1; }
	echo "pg19-qti: Ended_part_never_saved admits a save before its part's end and refuses one after it, its judge seeking PartEnd by its key"
fi
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
