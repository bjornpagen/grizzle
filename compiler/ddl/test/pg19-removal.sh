#!/bin/bash
# Ddl.Removal on PostgreSQL 19 (RemovalTest's three installations in one database): metis exports IssuedItem to
# analytics, whose internals schema pins it with a zero-row view; qti stands beside both.
#   1. With every connection closed and no grizzle program running, metis's removal is refused 2BP01: by its own check,
#      and by PostgreSQL's RESTRICT with that check cut out, the database left as it was.
#   2. Once analytics's migration drops its pin (the drops Migrate.Graph's diff gives), the same removal runs whole,
#      and analytics's and qti's rows, grants, migration histories and queries are as they were.
#   3. The rendered removal script and the surviving inventory are printed for a reviewer.
# Usage (after the Idris gate built grizzle-ddl-test), with PGHOST/PGPORT naming a PostgreSQL 19 cluster of its own
# (roles are the cluster's: the script refuses one already holding this case's roles) with logical decoding on:
#   ~/.local/libexec/metis-box/pg-held install-remove -- env PGHOST=$XDG_RUNTIME_DIR/postgresql-install-remove compiler/ddl/test/pg19-removal.sh
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
exe="$here/build/exec/grizzle-ddl-test"
out=${REMOVAL_OUT:-$(mktemp -d)}
db=grizzle_remove
roots=(metis analytics qti)
fail() {
	echo "pg19-removal: $*" >&2
	exit 1
}
q() { psql -X -q -d "$db" -v ON_ERROR_STOP=1 "$@"; }
existing=$(psql -X -At -d postgres -c "SELECT count(*) FROM pg_roles WHERE rolname ~ '^(l_|r_)?(metis|analytics|qti)(_|$)'")
[ "$existing" = 0 ] || fail "the cluster already holds this case's roles: run it on a cluster of its own"
psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $db" -c "CREATE DATABASE $db"
cleanup() {
	psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $db" > /dev/null 2>&1 || true
	for r in "${roots[@]}"; do
		for role in "l_${r}_web" "r_${r}_app" "${r}_maintainer"; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$role\"" > /dev/null 2>&1 || true; done
	done
}
trap cleanup EXIT

# Install: the shared extensions schema (the database's, made once), every installation's roles, then each
# installation's objects as its maintainer, which owns them. CREATE on the database is the harness's bootstrap grant,
# revoked before any removal runs.
q -c "CREATE SCHEMA grizzle_extensions"
# What no installation owns and none may drop: a shared extension in public (pg_trgm, as qti's manifest declares
# it) and an empty schema no installation recorded (RDS's vector_ext).
q -c "CREATE EXTENSION pg_trgm SCHEMA public" -c "CREATE SCHEMA vector_ext"
shared() { q -At -c "SELECT 'shared ' || e.extname || ' ' || n.nspname || ' ' || (SELECT count(*) FROM pg_depend d WHERE d.refobjid = e.oid AND d.deptype = 'e') FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'pg_trgm'" -c "SELECT 'schema ' || nspname FROM pg_namespace WHERE nspname IN ('vector_ext', 'grizzle_extensions', 'public') ORDER BY 1"; }
"$exe" removal roles > "$out/roles.sql"
q -f "$out/roles.sql"
for r in metis qti analytics; do
	q -c "GRANT CREATE ON DATABASE $db TO ${r}_maintainer"
	"$exe" removal install "$r" > "$out/install-$r.sql"
	# The extensions schema is the database's, not the maintainer's: its grants are the bootstrapper's to make.
	{
		echo "SET ROLE ${r}_maintainer;"
		grep -v 'ON SCHEMA grizzle_extensions' "$out/install-$r.sql"
	} | q
	grep 'ON SCHEMA grizzle_extensions' "$out/install-$r.sql" | q
	q -c "REVOKE CREATE ON DATABASE $db FROM ${r}_maintainer"
	q -c "INSERT INTO \"__grizzle_$r\".installation VALUES ('$r')" \
		-c "INSERT INTO \"__grizzle_$r\".migration_history VALUES ('0001_$r'), ('0002_$r')" \
		-c "INSERT INTO \"$r\".\"Item\" VALUES ('${r}-a'), ('${r}-b')" \
		-c "INSERT INTO \"$r\".\"Part\" VALUES ('${r}-p', '${r}-a')"
done
# metis watches: its slot, which section 4 drops. The cluster must have logical decoding on.
q -c "SELECT pg_create_logical_replication_slot('grizzle_metis', 'pgoutput')" > /dev/null ||
	fail "no logical replication slot can be made on this cluster: turn logical decoding on"

# What a surviving installation is: its objects, rows, grants, migration history and its read role's query.
state() {
	local r
	for r in "$@"; do
		q -At -c "SELECT 'object ' || c.oid::regclass::text || ' ' || c.relkind::text || ' ' || pg_get_userbyid(c.relowner) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname IN ('$r', '__grizzle_$r') ORDER BY 1" \
			-c "SELECT 'rows Item ' || string_agg(id, ',' ORDER BY id) FROM \"$r\".\"Item\"" \
			-c "SELECT 'rows Part ' || string_agg(id || ':' || item, ',' ORDER BY id) FROM \"$r\".\"Part\"" \
			-c "SELECT 'migration history ' || string_agg(folder, ',' ORDER BY folder) FROM \"__grizzle_$r\".migration_history" \
			-c "SELECT 'installation ' || string_agg(key, ',') FROM \"__grizzle_$r\".installation" \
			-c "SELECT 'grant ' || grantee || ' ' || privilege_type || ' ' || table_schema || '.' || table_name || '.' || column_name FROM information_schema.column_privileges WHERE table_schema IN ('$r', '__grizzle_$r') AND grantee <> pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid = format('%I.%I', table_schema, table_name)::regclass)) ORDER BY 1" \
			-c "SELECT 'usage ' || r.rolname || ' ' || n.nspname FROM pg_namespace n CROSS JOIN pg_roles r WHERE n.nspname IN ('$r', 'grizzle_extensions') AND r.rolname ~ '^(r_|l_)?$r' AND has_schema_privilege(r.oid, n.oid, 'USAGE') ORDER BY 1" \
			-c "SELECT 'role ' || rolname FROM pg_roles WHERE rolname IN ('l_${r}_web', 'r_${r}_app', '${r}_maintainer') ORDER BY 1"
		psql -X -q -At -d "$db" -v ON_ERROR_STOP=1 -c "SET ROLE r_${r}_app" -c "SELECT 'query Recent ' || string_agg(id, ',' ORDER BY id) FROM \"$r\".\"Recent\""
	done
}
# Every connection closed: only this one, of this script, reaches the database.
others=$(q -At -c "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()")
[ "$others" = 0 ] || fail "$others other connections reach the database"
state metis analytics qti > "$out/before.txt"
"$exe" removal remove metis > "$out/remove-metis.sql"

# 1. Refused while analytics pins IssuedItem: the script's own check names the pin.
set +e
refusal=$(psql -X -q -d "$db" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -f "$out/remove-metis.sql" 2>&1)
set -e
echo "$refusal" > "$out/refused.txt"
grep -q 'ERROR:  2BP01' <<< "$refusal" || fail "metis's removal was not refused 2BP01: $refusal"
grep -q 'pinMetisIssuedItem' <<< "$refusal" || fail "the refusal does not name analytics's pin: $refusal"
#    And PostgreSQL's RESTRICT refuses it the same, with the check cut out: section 2 without its second DO block.
awk 'BEGIN{n=0} /^DO \$grizzle\$$/{n++} n==2{if (/^\$grizzle\$;$/) n=3; next} {print}' "$out/remove-metis.sql" > "$out/remove-metis-unchecked.sql"
grep -q 'objects outside it still depend' "$out/remove-metis-unchecked.sql" && fail "the check was not cut out"
set +e
backstop=$(psql -X -q -d "$db" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -f "$out/remove-metis-unchecked.sql" 2>&1)
set -e
echo "$backstop" > "$out/backstop.txt"
grep -q 'ERROR:  2BP01: cannot drop view metis."IssuedItem" because other objects depend on it' <<< "$backstop" ||
	fail "PostgreSQL did not refuse the drop of IssuedItem (2BP01): $backstop"
#    Sections 3 and 4 refuse to run ahead of section 2.
set +e
early=$(sed -n '/^-- Section 3/,$p' "$out/remove-metis.sql" | psql -X -q -d "$db" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose 2>&1)
set -e
grep -q 'ERROR:  55000' <<< "$early" || fail "section 3 ran ahead of section 2: $early"
state metis analytics qti > "$out/after-refusal.txt"
diff -u "$out/before.txt" "$out/after-refusal.txt" || fail "a refused removal changed the database"

# 2. analytics's migration drops its pin (the diff to its snapshot without it), as its maintainer.
"$exe" removal retire > "$out/retire.sql"
grep -q 'pinMetisIssuedItem' "$out/retire.sql" || fail "the diff does not drop the pin: $(cat "$out/retire.sql")"
{
	echo "SET ROLE analytics_maintainer;"
	cat "$out/retire.sql"
} | q
#    Objects metis did not install, which its drops would take: a statistics object in another schema over a metis
#    table (an automatic dependent) and a trigger on one. Each is refused 2BP01 by name, then removed by its maker.
q -c "CREATE STATISTICS public.stranger ON id, item FROM metis.\"Part\"" \
	-c "CREATE FUNCTION public.stranger() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RETURN NEW; END'" \
	-c "CREATE TRIGGER stranger BEFORE INSERT ON metis.\"Item\" FOR EACH ROW EXECUTE FUNCTION public.stranger()"
set +e
strays=$(psql -X -q -d "$db" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -f "$out/remove-metis.sql" 2>&1)
set -e
echo "$strays" > "$out/strays.txt"
grep -q 'ERROR:  2BP01' <<< "$strays" && grep -q 'statistics object stranger depends on column id of table metis."Part"' <<< "$strays" ||
	fail "a foreign statistics object over a metis table was not refused: $strays"
q -c "DROP STATISTICS public.stranger"
set +e
strays=$(psql -X -q -d "$db" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -f "$out/remove-metis.sql" 2>&1)
set -e
echo "$strays" >> "$out/strays.txt"
grep -q 'ERROR:  2BP01' <<< "$strays" && grep -q 'trigger stranger on metis."Item"' <<< "$strays" ||
	fail "a trigger metis did not install was not refused: $strays"
q -c "DROP TRIGGER stranger ON metis.\"Item\"" -c "DROP FUNCTION public.stranger()"
state analytics qti > "$out/survivors-before.txt"
shared > "$out/shared-before.txt"
psql -X -q -d "$db" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -f "$out/remove-metis.sql" > "$out/removed.txt" 2>&1 ||
	fail "metis's removal failed after the pin was dropped: $(cat "$out/removed.txt")"
state analytics qti > "$out/survivors-after.txt"
diff -u "$out/survivors-before.txt" "$out/survivors-after.txt" || fail "metis's removal changed a surviving installation"
left=$(q -At -c "SELECT count(*) FROM pg_namespace WHERE nspname IN ('metis', '__grizzle_metis')")
[ "$left" = 0 ] || fail "metis's schemas still stand"
left=$(q -At -c "SELECT count(*) FROM pg_roles WHERE rolname IN ('l_metis_web', 'r_metis_app', 'metis_maintainer')")
[ "$left" = 0 ] || fail "metis's roles still stand"
left=$(q -At -c "SELECT count(*) FROM pg_publication WHERE pubname = 'grizzle_metis'")
[ "$left" = 0 ] || fail "metis's publication still stands"
left=$(q -At -c "SELECT count(*) FROM pg_replication_slots WHERE slot_name = 'grizzle_metis'")
[ "$left" = 0 ] || fail "metis's slot still stands"
shared > "$out/shared-after.txt"
diff -u "$out/shared-before.txt" "$out/shared-after.txt" || fail "metis's removal touched a shared extension or schema"
grep -q '^shared pg_trgm public' "$out/shared-after.txt" || fail "pg_trgm is gone"

# 3. For a reviewer: the inventory and the surviving installations.
cat "$out/shared-after.txt"
echo "pg19-removal: metis slot dropped; pg_trgm (public), vector_ext and grizzle_extensions kept; refused 2BP01 by its check and by PostgreSQL's RESTRICT while analytics pinned IssuedItem; after the pin's drop metis's removal ran whole and analytics and qti are unchanged ($(wc -l < "$out/survivors-after.txt") facts); artifacts in $out"
