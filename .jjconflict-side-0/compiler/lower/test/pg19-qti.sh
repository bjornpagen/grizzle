#!/bin/bash
# Real QTI reads on PostgreSQL 19 (QtiLower's goldens, lane N-EMIT): for each case whose goldens exist, the generated
# DDL installs whole on a fresh database, rows are loaded as the owner, and each read's statement, prepared exactly as
# the generated module states it (golden/<case>/<m>.statements.sql), answers the expected rows in the canonical order
# under a generic plan that reads its table by the planned index (no sequential scan). Usage (after grizzle-lower-qti
# built and its goldens hold), with PGHOST/PGPORT naming a PostgreSQL 19 server: `pg19-qti.sh`.
set -euo pipefail
# Only the server PGHOST, PGPORT, PGUSER and PGDATABASE name is spoken to, as itself: no other libpq setting, startup
# file or locale from the caller's environment reaches a connection or the output this script compares.
unset PGHOSTADDR PGOPTIONS PGSERVICE PGSERVICEFILE PGSSLMODE PGTARGETSESSIONATTRS PGCLIENTENCODING PGDATESTYLE PGTZ PSQLRC CDPATH
export LC_ALL=C.UTF-8
here=$(cd "$(dirname "$0")" && pwd)
hex() { printf '\\x'; printf "$1%.0s" $(seq 64); }

# install <name> <ddl file>: a fresh database for one case holding its generated DDL, its name in $d. The DDL creates the
# installation's roles, which are cluster-wide: each must not exist yet (another run holds it), and at exit every
# database is dropped, then every role. Both lists are global here, never filled in a subshell.
dbs=()
roles=()
cleanup() {
	for d in "${dbs[@]}"; do psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $d"; done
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
	got=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$prepare" -c "EXECUTE $name($args)")
	if [ "$got" != "$want" ]; then
		printf 'pg19-qti: %s answered:\n%s\nexpected:\n%s\n' "$c" "$got" "$want" >&2
		exit 1
	fi
	plan=$(run "$d" -c "LOAD 'pg_plan_advice'" -c "SET plan_cache_mode = force_generic_plan" -c "$prepare" -c "EXPLAIN (COSTS OFF) EXECUTE $name($args)")
	if grep -q "Seq Scan" <<<"$plan" || ! grep -q "Index.*Scan using \"\{0,1\}$index\"\{0,1\} " <<<"$plan"; then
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
	expect "timeback_reader_app_reader_modulePathsOf" "$d" "$prepare" "ARRAY['$(hex 2)'::bytea, '$(hex 1)'::bytea]" \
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
	run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname('{\"Tea\",\"Cake\"}', '{\"s2\",\"s1\"}')" >/dev/null
	got=$(run "$d" "${as[@]}" -c "$read" -c "EXECUTE $rname")
	want=$(printf '%s\n' "Cake|s1" "Tea|s2")
	if [ "$got" != "$want" ]; then
		printf 'pg19-qti: shop added and read:\n%s\nexpected:\n%s\n' "$got" "$want" >&2
		exit 1
	fi
	echo "pg19-qti: shop's addProducts and products answer, as the login's principal"
	dup=$(run "$d" "${as[@]}" -c "$call" -c "EXECUTE $cname('{\"Tea again\"}', '{\"s2\"}')" 2>&1 || true)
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
	run "$d" "${as[@]}" -c "$a" -c "EXECUTE $an('{\"top\"}', '{\"s1\"}')" >/dev/null
	run "$d" "${as[@]}" -c "$b" -c "EXECUTE $bn('{\"low\"}', '{\"s2\"}')" >/dev/null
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
	call "ARRAY['json','json'], ARRAY[$a::bytea, $c::bytea], ARRAY[$a::bytea, $a::bytea], ARRAY['graph','equation'], ARRAY['modules/graph','modules/equation']" >/dev/null
	before=$(rows)
	out=$(call "ARRAY['json','json'], ARRAY[$a::bytea, $f::bytea], ARRAY[$a::bytea], ARRAY['graph'], ARRAY['modules/graph']")
	after=$(rows)
	if [ "$after" != "$(printf '%s\n' "$before" | sed '2a '"$(printf 'f%.0s' $(seq 64))"'|json')" ]; then
		printf 'pg19-qti: the identical replay with a fresh sibling did not add exactly the sibling:\n%s\nafter:\n%s\n%s\n' "$before" "$after" "$out" >&2
		exit 1
	fi
	echo "pg19-qti: mediaVerdictsWrite is accepted, and its identical replay adds only its fresh sibling"
	before=$(rows)
	out=$(call "ARRAY['json'], ARRAY[$(b d)::bytea], ARRAY[$a::bytea], ARRAY['graph'], ARRAY['unexpected']" || true)
	refused "a different path under a stored key" "$out" 23505 ModulePath__pkey '{"(\"\\\\x'"$(printf 'a%.0s' $(seq 64))"'\",graph)"}'
	[ "$(rows)" = "$before" ] || { echo "pg19-qti: the refused conflict left rows behind" >&2; exit 1; }
	echo "pg19-qti: a different path under a stored key is refused whole by ModulePath__pkey, its key in DETAIL"
	out=$(call "ARRAY['json'], ARRAY[$(b e)::bytea], ARRAY[$a::bytea, $z::bytea], ARRAY['table', 'bad'], ARRAY['modules/table', 'modules/bad']" || true)
	refused "an orphan ModulePath" "$out" 23503 TimebackStored_in_ModulePath_112 '{"(\"\\\\x'"$(printf '9%.0s' $(seq 64))"'\",bad)"}'
	[ "$(rows)" = "$before" ] || { echo "pg19-qti: the refused orphan left rows behind" >&2; exit 1; }
	echo "pg19-qti: an orphan ModulePath is refused whole under TimebackStored_in_ModulePath_112, exactly its key in DETAIL"
	got=$(run "$d" "${reader[@]}" -c "EXECUTE $rn(ARRAY[$a::bytea, $c::bytea, $z::bytea])" | sort)
	want=$(printf '%s\n' "\\x$(printf 'a%.0s' $(seq 64))|equation|modules/equation" "\\x$(printf 'a%.0s' $(seq 64))|graph|modules/graph")
	if [ "$got" != "$want" ]; then
		printf 'pg19-qti: modulePathsOf answered:\n%s\nexpected:\n%s\n' "$got" "$want" >&2
		exit 1
	fi
	echo "pg19-qti: modulePathsOf answers exactly the requested configuration's paths, as its reader"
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
