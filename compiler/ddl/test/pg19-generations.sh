#!/bin/bash
# Interface generations, independent histories and retirement on PostgreSQL 19 (lane GENERATIONS; SPINE 16.1, 16.1a b;
# GRZ-2349; CONTRACT-1 case D). Three installations in one scratch database: metis exports IssuedItem and
# ItemObjective to analytics's role rollup (and to checks); qti holds an equally shaped view it does not export.
# Each property is shown with its negative control. Usage (after the Idris gate built grizzle-generations-test, which
# runs first): PGHOST/PGPORT naming a PostgreSQL 19 server.
# Prints one line per check, timings, and the report's plan; exits 1 on the first failed check.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
"$here/build/exec/grizzle-generations-test"
run=$((RANDOM % 9000 + 1000))
M=metis$run A=analytics$run C=checks$run Q=qti$run
db="gz_generations_$run"
# every driver session states a lock deadline, as the runner and the runtime do (the functions refuse one without)
export PGOPTIONS='-c lock_timeout=5s'
P() { psql -X -q -v ON_ERROR_STOP=1 -d "$db" "$@"; }
pass() { echo "ok   $*"; }
fail() { echo "FAIL $*" >&2; exit 1; }
cleanup() {
	[ -n "${OLD_PID:-}" ] && kill "$OLD_PID" 2> /dev/null || true
	psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $db WITH (FORCE)" > /dev/null
	for r in ${A}_rollup ${A}_staff ${C}_rollup ${M}_app ${Q}_app ${M}_rel_${A}_rollup ${M}_rel_${C}_rollup ${M}_maintainer; do
		psql -X -q -d postgres -c "DROP ROLE IF EXISTS $r" > /dev/null 2>&1 || true
	done
}
trap cleanup EXIT
psql -X -q -d postgres -c "CREATE DATABASE $db"
# expect <sqlstate> <hint-or-dash> <role-or-dash> <sql>: the statement fails with that state (and HINT).
expect() {
	local state=$1 hint=$2 role=$3 sql=$4 out
	if [ "$role" = - ]; then out=$(P -v VERBOSITY=verbose -c "$sql" 2>&1 || true)
	else out=$(P -v VERBOSITY=verbose -c "SET ROLE $role" -c "$sql" 2>&1 || true); fi
	grep -q "$state" <<< "$out" || { echo "$out" >&2; return 1; }
	[ "$hint" = - ] || grep -q "HINT:  $hint\$" <<< "$out" || { echo "$out" >&2; return 1; }
	sed -n 's/^\(DETAIL\|HINT\):  //p' <<< "$out" | tr '\n' ' '
}
succeeds() { local role=$1 sql=$2; if [ "$role" = - ]; then P -c "$sql" > /dev/null; else P -c "SET ROLE $role" -c "$sql" > /dev/null; fi; }

# installs one installation's internals: a converted one's adopt bound to the v1 head, a fresh one's file without adopt
internals() {
	local k=$1 origin=$2
	if [ "$origin" = converted ]; then
		sed -e "s/@KEY@/$k/g" -e "s/@V1_HEAD_FOLDER@/$V1_HEAD_FOLDER/g" -e "s/@V1_HEAD_FINGERPRINT@/$V1_HEAD_FINGERPRINT/g" "$here/pg19-generations-internals.sql"
	else
		sed -e "s/@KEY@/$k/g" -e '/^-- adopt:/,/^END \$f\$;$/d' "$here/pg19-generations-internals.sql"
	fi | P -v key=$k -v internals=__grizzle_$k > /dev/null
}
# Migrate.Rows' qtiV1HeadFolder and qtiV1HeadFingerprint
V1_HEAD_FOLDER=2_f
V1_HEAD_FINGERPRINT=565d1915be1440f3a98010c92bc61d0912dbf84302d575e27730ce320c6120fb
for k in $M $A $C; do internals $k fresh; done
internals $Q converted
P > /dev/null <<- SQL
	CREATE ROLE ${A}_rollup LOGIN; CREATE ROLE ${A}_staff LOGIN; CREATE ROLE ${C}_rollup LOGIN; CREATE ROLE ${M}_app LOGIN; CREATE ROLE ${Q}_app LOGIN;
	ALTER ROLE ${A}_rollup SET idle_in_transaction_session_timeout = '3s';
	CREATE ROLE ${M}_rel_${A}_rollup NOLOGIN; CREATE ROLE ${M}_rel_${C}_rollup NOLOGIN; CREATE ROLE ${M}_maintainer NOLOGIN;
	GRANT ${M}_rel_${A}_rollup TO ${A}_rollup; GRANT ${M}_rel_${C}_rollup TO ${C}_rollup;
	-- metis: insert-only items keyed by (package, path); the package digest is the revision
	CREATE SCHEMA ${M}_pantry; CREATE SCHEMA ${M}_issuing;
	CREATE TABLE ${M}_pantry.item (package bytea, path text, source text NOT NULL, source_version int NOT NULL,
	  body text NOT NULL, PRIMARY KEY (package, path));
	CREATE TABLE ${M}_pantry.objective (package bytea, path text, objective text,
	  PRIMARY KEY (package, path, objective), FOREIGN KEY (package, path) REFERENCES ${M}_pantry.item);
	CREATE TABLE ${M}_issuing.issued (sitting text, position int, package bytea NOT NULL, path text NOT NULL,
	  scoredat timestamptz NOT NULL, PRIMARY KEY (sitting, position), FOREIGN KEY (package, path) REFERENCES ${M}_pantry.item);
	CREATE INDEX ON ${M}_issuing.issued (package, path);
	CREATE VIEW ${M}_issuing.issueditem_g1 AS SELECT sitting, position, package, path, scoredat FROM ${M}_issuing.issued;
	CREATE VIEW ${M}_pantry.itemobjective_g1 AS SELECT package, path, objective FROM ${M}_pantry.objective;
	-- an export generation 2 drops: its g1 consumers stay released until they move
	CREATE VIEW ${M}_pantry.legacy_g1 AS SELECT package, path FROM ${M}_pantry.item;
	-- qti: an equally shaped view it does not export
	CREATE SCHEMA ${Q}_issuing;
	CREATE VIEW ${Q}_issuing.issueditem_g1 AS SELECT sitting, position, package, path, scoredat FROM ${M}_issuing.issued;
	-- analytics: its own sittings, and its den roots
	CREATE SCHEMA ${A}_report; CREATE SCHEMA ${A}_den;
	CREATE TABLE ${A}_report.sittings (sitting text PRIMARY KEY, cohort text NOT NULL);
	CREATE TABLE ${A}_den.flow_root (root text PRIMARY KEY, contract bytea NOT NULL, ended bool NOT NULL);
	GRANT USAGE ON SCHEMA ${A}_report, ${M}_issuing, ${M}_pantry, ${Q}_issuing TO ${A}_rollup, ${A}_staff, ${C}_rollup;
	GRANT SELECT ON ${A}_report.sittings TO ${A}_rollup, ${A}_staff;
	GRANT SELECT ON ${M}_issuing.issueditem_g1, ${M}_pantry.itemobjective_g1, ${M}_pantry.legacy_g1 TO ${M}_rel_${A}_rollup, ${M}_rel_${C}_rollup;
	GRANT SELECT ON ${Q}_issuing.issueditem_g1 TO ${A}_rollup;
	-- each installation's logins may call its lease_binding, and nothing else of any private schema
	GRANT USAGE ON SCHEMA __grizzle_$A TO ${A}_rollup, ${A}_staff; GRANT EXECUTE ON FUNCTION __grizzle_$A.lease_binding(bytea, text) TO ${A}_rollup, ${A}_staff;
	GRANT USAGE ON SCHEMA __grizzle_$C TO ${C}_rollup; GRANT EXECUTE ON FUNCTION __grizzle_$C.lease_binding(bytea, text) TO ${C}_rollup;
	GRANT USAGE ON SCHEMA __grizzle_$M TO ${M}_app; GRANT EXECUTE ON FUNCTION __grizzle_$M.lease_binding(bytea, text) TO ${M}_app;
	GRANT USAGE ON SCHEMA __grizzle_$Q TO ${Q}_app; GRANT EXECUTE ON FUNCTION __grizzle_$Q.lease_binding(bytea, text) TO ${Q}_app;
	-- verified(key, contract, fingerprint): the plan case, its passing verdict and the image record migrate and verify
	-- write for one image (the rehearsal's stand-in for them)
	CREATE FUNCTION public.verified(k text, c bytea, fp text) RETURNS void LANGUAGE plpgsql AS \$v\$
	DECLARE d bytea := sha256('SELECT report'::bytea);
	BEGIN
	  EXECUTE format('INSERT INTO %I.binding_manifest VALUES (\$1, ''case'', \$2, \$2 || ''_rollup'', ''s_report'', 0, \$3), (\$1, ''verdict'', \$2, \$2 || ''_rollup'', ''s_report'', 0, \$3) ON CONFLICT DO NOTHING', '__grizzle_' || k) USING c, k, d;
	  EXECUTE format('INSERT INTO %I.binding_manifest VALUES (\$1, ''image'', \$2, ''image'', \$3, 0, sha256(convert_to(\$2 || ''_rollup s_report '' || encode(\$4, ''hex''), ''UTF8''))) ON CONFLICT DO NOTHING', '__grizzle_' || k) USING c, k, fp, d;
	END \$v\$;
	CREATE FUNCTION pg_temp.def(v regclass) RETURNS bytea LANGUAGE sql AS \$\$ SELECT sha256(convert_to(pg_get_viewdef(v), 'UTF8')) \$\$;
	-- case D: one item, two revisions of identical body and timestamps but distinct provenance, issued at repeated
	-- positions; a revision with no objective; synthetic volume for timing
	INSERT INTO ${M}_pantry.item VALUES
	  ('\x7a', 'items/q1.xml', 'alphatest-import', 1, '<p>Same</p>'),
	  ('\x7b', 'items/q1.xml', 'content-cli', 2, '<p>Same</p>'),
	  ('\x00', 'items/q0.xml', 'content-cli', 1, '<p>None</p>');
	INSERT INTO ${M}_pantry.objective VALUES ('\x7a', 'items/q1.xml', 'obj.A'), ('\x7b', 'items/q1.xml', 'obj.B');
	INSERT INTO ${M}_issuing.issued VALUES
	  ('s1', 1, '\x7a', 'items/q1.xml', '2026-12-01 10:00Z'), ('s1', 3, '\x7a', 'items/q1.xml', '2026-12-01 10:00Z'),
	  ('s2', 1, '\x7b', 'items/q1.xml', '2026-12-01 10:00Z'), ('s3', 1, '\x00', 'items/q0.xml', '2026-12-01 10:00Z');
	CREATE TABLE pg_temp.n AS WITH RECURSIVE k(g) AS (SELECT 1 UNION ALL SELECT g + 1 FROM k WHERE g < 2000) SELECT g FROM k;
	INSERT INTO ${M}_pantry.item SELECT sha256(int4send(g.g)), 'items/v.xml', 'content-cli', 1, 'v' FROM pg_temp.n g;
	INSERT INTO ${M}_pantry.objective SELECT sha256(int4send(g.g)), 'items/v.xml', 'obj.' || o FROM pg_temp.n g, (VALUES (1), (2), (3)) t(o);
	INSERT INTO ${M}_issuing.issued SELECT 'v' || g.g / 20, g.g % 20, sha256(int4send(g.g)), 'items/v.xml', '2026-12-02Z' FROM pg_temp.n g;
	INSERT INTO ${A}_report.sittings SELECT DISTINCT sitting, 'c' || length(sitting) FROM ${M}_issuing.issued;
	ANALYZE;
	-- histories: each installation its own, keyed by its declared key; manifests: metis publishes g1, analytics and
	-- checks pin it; a contract id digests the interface and every pin
	SELECT __grizzle_$M.install('$M', '0000_init', sha256('\x01'::bytea), sha256('\x6d31'::bytea), 0);
	INSERT INTO __grizzle_$M.binding_manifest VALUES
	  (sha256('\x6d31'::bytea), 'pin', '$M', 'issuing', 'issueditem', 1, pg_temp.def('${M}_issuing.issueditem_g1')),
	  (sha256('\x6d31'::bytea), 'pin', '$M', 'pantry', 'itemobjective', 1, pg_temp.def('${M}_pantry.itemobjective_g1')),
	  (sha256('\x6d31'::bytea), 'pin', '$M', 'pantry', 'legacy', 1, pg_temp.def('${M}_pantry.legacy_g1'));
	-- qti: the Next-native baseline over the v1 head the one-shot conversion hands over (PS-1280 timeback 2_f, 565d1915)
	SELECT __grizzle_$Q.adopt('$Q', '2_f', '\x565d1915be1440f3a98010c92bc61d0912dbf84302d575e27730ce320c6120fb', sha256('frozen qti'::bytea), '0000_baseline', sha256('\x0b'::bytea), sha256('\x7131'::bytea), 0);
	CREATE TABLE pg_temp.pins AS SELECT * FROM __grizzle_$M.binding_manifest;
	SELECT __grizzle_$A.install('$A', '0000_init', sha256('\x01'::bytea), (SELECT sha256(string_agg(owner || namespace || name || version || encode(digest, 'hex'), ',' ORDER BY owner, namespace, name)::bytea) FROM pg_temp.pins), 0);
	INSERT INTO __grizzle_$A.binding_manifest SELECT i.contract, 'pin', p.owner, p.namespace, p.name, p.version, p.digest FROM __grizzle_$A.installation i, pg_temp.pins p;
	SELECT __grizzle_$C.install('$C', '0000_init', sha256('\x01'::bytea), sha256('\x6331'::bytea), 0);
	INSERT INTO __grizzle_$C.binding_manifest SELECT sha256('\x6331'::bytea), 'pin', owner, namespace, name, version, digest FROM pg_temp.pins;
SQL
AC=$(P -Atc "SELECT encode(contract, 'hex') FROM __grizzle_$A.installation")
REPORT="SELECT s.cohort, i.sitting, i.position, encode(i.package, 'hex') AS package, i.path, o.objective
  FROM ${A}_report.sittings s JOIN ${M}_issuing.issueditem_g1 i ON i.sitting = s.sitting
  JOIN ${M}_pantry.itemobjective_g1 o ON (o.package, o.path) = (i.package, i.path)
  WHERE s.sitting IN ('s1', 's2', 's3') ORDER BY i.sitting, i.position, o.objective"
UNPROVISIONED="SELECT i.sitting, i.position FROM ${M}_issuing.issueditem_g1 i
  WHERE NOT EXISTS (SELECT FROM ${M}_pantry.itemobjective_g1 o WHERE (o.package, o.path) = (i.package, i.path)) ORDER BY 1, 2"

echo "== 1. one join, one snapshot"
base=$(P -Atc "SELECT (SELECT count(*) FROM ${M}_issuing.issued) || ' ' || (SELECT count(*) FROM ${A}_report.sittings)")
( sleep 0.5; P -c "INSERT INTO ${M}_pantry.item VALUES ('\x99', 'items/s9.xml', 'content-cli', 1, 'x')" \
	-c "INSERT INTO ${M}_issuing.issued VALUES ('s9', 1, '\x99', 'items/s9.xml', now())" \
	-c "INSERT INTO ${A}_report.sittings VALUES ('s9', 'c9')" ) &
one=$(P -At -c "SET ROLE ${A}_rollup" -c "SELECT a.n || ' ' || b.n FROM (SELECT count(*) AS n, pg_sleep(1.5) FROM ${M}_issuing.issueditem_g1) a
	CROSS JOIN LATERAL (SELECT count(*) AS n FROM ${A}_report.sittings WHERE a.n IS NOT NULL) b")
wait
read -r issued counted <<< "$one"
[ "$one" = "$base" ] && pass "one statement read (issued, counted) = ($issued, $counted), the state before a writer committed to both installations mid-statement" || fail "one statement saw a torn state: $one, before $base"
P -c "DELETE FROM ${M}_issuing.issued WHERE sitting = 's9'" -c "DELETE FROM ${A}_report.sittings WHERE sitting = 's9'" -c "DELETE FROM ${M}_pantry.item WHERE package = '\x99'"
( sleep 0.5; P -c "INSERT INTO ${M}_pantry.item VALUES ('\x99', 'items/s9.xml', 'content-cli', 1, 'x')" \
	-c "INSERT INTO ${M}_issuing.issued VALUES ('s9', 1, '\x99', 'items/s9.xml', now())" \
	-c "INSERT INTO ${A}_report.sittings VALUES ('s9', 'c9')" ) &
first=$(P -At -c "SET ROLE ${A}_rollup" -c "SELECT count(*) FROM ${M}_issuing.issueditem_g1")
sleep 1.5
second=$(P -At -c "SET ROLE ${A}_rollup" -c "SELECT count(*) FROM ${A}_report.sittings")
wait
[ "$first $second" != "$base" ] && pass "control: two statements read (issued, counted) = ($first, $second), torn against ($base), as a copy or feed would be" || fail "control did not tear"
P -c "DELETE FROM ${M}_issuing.issued WHERE sitting = 's9'" -c "DELETE FROM ${A}_report.sittings WHERE sitting = 's9'" -c "DELETE FROM ${M}_pantry.item WHERE package = '\x99'"

echo "== 2. denied sittings, typed apart"
succeeds ${A}_rollup "$REPORT" && pass "rollup reads the export"
d=$(expect 42501 - ${A}_staff "SELECT count(*) FROM ${M}_issuing.issueditem_g1") && pass "staff (not released) refused 42501" || fail "staff read an unreleased export"
d=$(expect 42501 - - "SET SESSION AUTHORIZATION ${C}_rollup; SELECT __grizzle_$A.lease_binding('\\x$AC', 'forged')") && pass "a login of another installation (checks, released to the same views) cannot even call analytics's lease_binding (42501)" || fail "cross-installation lease"
d=$(expect 42501 - - "SET SESSION AUTHORIZATION ${A}_rollup; SELECT __grizzle_$A.check_pins('\\x$AC', '${A}_rollup')") && pass "check_pins is no login's to call (42501): no idle transaction can hold its locks outside a lease" || fail "check_pins callable"
d=$(expect GZ801 not-released - "SET SESSION AUTHORIZATION ${A}_staff; SELECT __grizzle_$A.lease_binding('\\x$AC', 'img-staff')") && pass "lease as staff: GZ801 $d" || fail "staff leased"
P -c "INSERT INTO __grizzle_$A.binding_manifest VALUES ('\\x$AC', 'pin', '$Q', 'issuing', 'issueditem', 1, (SELECT digest FROM __grizzle_$M.binding_manifest WHERE name = 'issueditem'))"
d=$(expect GZ801 wrong-owner - "SET SESSION AUTHORIZATION ${A}_rollup; SELECT __grizzle_$A.lease_binding('\\x$AC', 'img-1')") && pass "equally shaped view of the wrong owner (qti) pinned: GZ801 $d" || fail "wrong owner leased"
P -c "DELETE FROM __grizzle_$A.binding_manifest WHERE owner = '$Q'"
P -c "UPDATE __grizzle_$A.binding_manifest SET version = 5 WHERE name = 'issueditem'"
d=$(expect GZ801 not-live - "SET SESSION AUTHORIZATION ${A}_rollup; SELECT __grizzle_$A.lease_binding('\\x$AC', 'img-1')") && pass "a pin of a generation not live: GZ801 $d" || fail "dead generation leased"
P -c "UPDATE __grizzle_$A.binding_manifest SET version = 1 WHERE name = 'issueditem'"
P -c "UPDATE __grizzle_$A.binding_manifest SET digest = sha256('\x00'::bytea) WHERE name = 'itemobjective'"
d=$(expect GZ801 definition-differs - "SET SESSION AUTHORIZATION ${A}_rollup; SELECT __grizzle_$A.lease_binding('\\x$AC', 'img-1')") && pass "pinned definition digest other than published: GZ801 $d" || fail "definition drift leased"
P -c "UPDATE __grizzle_$A.binding_manifest m SET digest = x.digest FROM __grizzle_$M.binding_manifest x WHERE x.name = m.name"
d=$(expect GZ801 unrecorded - "SET SESSION AUTHORIZATION ${A}_rollup; SELECT __grizzle_$A.lease_binding(sha256('\\xdead'::bytea), 'img-1')") && pass "contract with no record: GZ801 $d" || fail "unrecorded contract leased"
P -c "SELECT public.verified('$A', '\\x$AC', 'img-1')" > /dev/null
succeeds - "SET SESSION AUTHORIZATION ${A}_rollup; SELECT __grizzle_$A.lease_binding('\\x$AC', 'img-1')" && pass "control: rollup's lease of its recorded, verified pins succeeds"
P -c "DELETE FROM __grizzle_$A.binding_lease"

echo "== 3. an old client across a later edit and a policy change (case D)"
coproc OLD { psql -X -q -A -t -d "$db" 2>&1; }
old() { printf '%s\n\\echo __END__\n' "$1" >&"${OLD[1]}"; local line out=""; while IFS= read -r line <&"${OLD[0]}"; do [ "$line" = __END__ ] && break; out+="$line"$'\n'; done; printf '%s' "$out"; }
old "SET SESSION AUTHORIZATION ${A}_rollup; PREPARE report AS $REPORT; PREPARE missing AS $UNPROVISIONED;" > /dev/null
before=$(old "EXECUTE report;")
echo "$before" | sed 's/^/     /'
grep -q '^c2|s1|1|7a|items/q1.xml|obj.A$' <<< "$before" && grep -q '^c2|s1|3|7a|items/q1.xml|obj.A$' <<< "$before" \
	&& grep -q '^c2|s2|1|7b|items/q1.xml|obj.B$' <<< "$before" && ! grep -q 'obj.B' <<< "$(grep '|s1|' <<< "$before")" \
	&& pass "each sitting gets the objectives of the revision it was issued (s1 at positions 1 and 3: 7a; s2: 7b), not the copy" || fail "case D rows wrong"
missing=$(old "EXECUTE missing;")
grep -q '^s3|1$' <<< "$missing" && pass "a revision with no objective is reported, not dropped: s3 position 1" || fail "zero-objective issuance dropped"
P -c "INSERT INTO ${M}_pantry.item VALUES ('\x7c', 'items/q1.xml', 'content-cli', 3, '<p>Edited</p>')" -c "INSERT INTO ${M}_pantry.objective VALUES ('\x7c', 'items/q1.xml', 'obj.C')"
P -c "SELECT __grizzle_$M.set_release('${M}_rel_${A}_rollup', '${A}_rollup', false)" > /dev/null
revoked=$(old "EXECUTE report;")
grep -q 'permission denied' <<< "$revoked" && pass "revocation reaches the open old client at its next call (42501)" || fail "old client read after revocation: $revoked"
P -c "SELECT __grizzle_$M.set_release('${M}_rel_${A}_rollup', '${A}_rollup', true)" > /dev/null
after=$(old "EXECUTE report;")
[ "$before" = "$after" ] && pass "after revision 3 and a revoke/regrant, the same prepared statement returns the same rows" || fail "rows changed: $after"

echo "== 4. metis opens generation 2; consumers move independently, either order"
P > /dev/null <<- SQL
	CREATE VIEW ${M}_pantry.itemobjective_g2 AS SELECT o.package, o.path, o.objective, i.source FROM ${M}_pantry.objective o JOIN ${M}_pantry.item i USING (package, path);
	CREATE VIEW ${M}_issuing.issueditem_g2 AS SELECT * FROM ${M}_issuing.issueditem_g1;
	GRANT SELECT ON ${M}_issuing.issueditem_g2, ${M}_pantry.itemobjective_g2 TO ${M}_rel_${A}_rollup, ${M}_rel_${C}_rollup;
	BEGIN;
	SELECT __grizzle_$M.append('$M', '0000_init', '0000_init', sha256('\x01'::bytea), '0001_g2', sha256('\x02'::bytea), sha256('\x6d32'::bytea));
	INSERT INTO __grizzle_$M.binding_manifest SELECT sha256('\x6d32'::bytea), 'pin', owner, namespace, name, version, digest FROM __grizzle_$M.binding_manifest WHERE contract = sha256('\x6d31'::bytea);
	INSERT INTO __grizzle_$M.binding_manifest VALUES
	  (sha256('\x6d32'::bytea), 'pin', '$M', 'issuing', 'issueditem', 2, sha256(convert_to(pg_get_viewdef('${M}_issuing.issueditem_g2'), 'UTF8'))),
	  (sha256('\x6d32'::bytea), 'pin', '$M', 'pantry', 'itemobjective', 2, sha256(convert_to(pg_get_viewdef('${M}_pantry.itemobjective_g2'), 'UTF8')));
	SELECT __grizzle_$M.open_generation();
	COMMIT;
SQL
P -c "SELECT __grizzle_$M.set_release('${M}_rel_${A}_rollup', '${A}_rollup', false)" > /dev/null
d=$(expect 42501 - ${A}_rollup "SELECT count(*) FROM ${M}_pantry.itemobjective_g2") && d2=$(expect 42501 - ${A}_rollup "SELECT count(*) FROM ${M}_pantry.itemobjective_g1") \
	&& pass "one revocation refuses both live generations at once" || fail "a generation survived revocation"
P -c "SELECT __grizzle_$M.set_release('${M}_rel_${A}_rollup', '${A}_rollup', true)" > /dev/null
P -c "INSERT INTO ${A}_den.flow_root VALUES ('root-7', '\\x$AC', false)"
P -c "SELECT public.verified('$A', '\\x$AC', 'img-a1')" > /dev/null
succeeds - "SET SESSION AUTHORIZATION ${A}_rollup; SELECT __grizzle_$A.lease_binding('\\x$AC', 'img-a1')" \
	&& pass "after g2 opened without legacy, a g1 consumer still renews its lease (its pins are released at g1's own views)" || fail "g1 consumer refused during the transition"
# move <consumer>: its migrate to g2 in one transaction: append, manifest at the new contract, old contract kept as a
# rollback target; then (a later move) the rollback window closes.
move() {
	local c=$1 old new
	old=$(P -Atc "SELECT encode(contract, 'hex') FROM __grizzle_$c.installation")
	new=$(P -Atc "SELECT encode(sha256(decode('$old', 'hex') || '\\x02'::bytea), 'hex')")
	P > /dev/null <<- SQL
		BEGIN;
		SELECT __grizzle_$c.append('$c', '0000_init', '0000_init', sha256('\x01'::bytea), '0001_g2', sha256('\x02'::bytea), '\x$new');
		INSERT INTO __grizzle_$c.binding_manifest SELECT '\x$new', 'pin', owner, namespace, name, 2, digest FROM __grizzle_$M.binding_manifest WHERE contract = sha256('\x6d32'::bytea) AND version = 2;
		SELECT __grizzle_$c.set_rollback(ARRAY['\x$old'::bytea]);
		SELECT __grizzle_$c.check_pins('\x$new', '${c}_rollup');
		COMMIT;
	SQL
}
close_rollback() { P -c "SELECT __grizzle_$1.set_rollback('{}')" > /dev/null; }
order=("$A" "$C")
[ "${GENERATIONS_ORDER:-forward}" = reverse ] && order=("$C" "$A")
first=${order[0]} second=${order[1]}
d=$(expect GZ803 - - "SELECT __grizzle_$M.retire(1)") && pass "no consumer moved: retire refused: $d" || fail "retired under readers"
P -c "SELECT __grizzle_$M.set_release('${M}_rel_${C}_rollup', '${C}_rollup', false)" > /dev/null
d=$(expect GZ803 - - "SELECT __grizzle_$M.retire(1)") && grep -q "reader:$C" <<< "$d" && pass "a consumer whose release was revoked still pins g1 and is still found (installations, not grants): $d" || fail "revoked consumer escaped retirement"
P -c "SELECT __grizzle_$M.set_release('${M}_rel_${C}_rollup', '${C}_rollup', true)" > /dev/null
move $first
d=$(expect GZ803 - - "SELECT __grizzle_$M.retire(1)") && pass "$first moved, $second not: retire refused: $d" || fail "retired under $second"
move $second
d=$(expect GZ803 - - "SELECT __grizzle_$M.retire(1)") && grep -q "rollback:" <<< "$d" && pass "both moved, rollback targets still pin g1: refused: $d" || fail "retired under rollback targets"
close_rollback $A; close_rollback $C
d=$(expect GZ803 - - "SELECT __grizzle_$M.retire(1)") && grep -q "image:$A img-a1" <<< "$d" && grep -q "den:$A root-7" <<< "$d" \
	&& pass "leased image and unended den root bound to g1 refuse it: $d" || fail "retired under a lease or den root"
P -c "UPDATE __grizzle_$A.binding_lease SET leased_until = now() - interval '1 s'"
d=$(expect GZ803 - - "SELECT __grizzle_$M.retire(1)") && ! grep -q image: <<< "$d" && pass "control: a lapsed lease no longer blocks; the den root still does: $d" || fail "lapsed lease still blocks"
P -c "UPDATE ${A}_den.flow_root SET ended = true"
P -c "ALTER TABLE __grizzle_$C.installation RENAME TO installation_gone"
d=$(expect GZ803 - - "SELECT __grizzle_$M.retire(1)") && grep -q "unrecorded:$C" <<< "$d" && pass "a consumer's missing record refuses (never 'no blocker'): $d" || fail "missing record discharged"
P -c "ALTER TABLE __grizzle_$C.installation_gone RENAME TO installation"
P -c "GRANT USAGE ON SCHEMA __grizzle_$M, ${M}_issuing, ${M}_pantry TO ${M}_maintainer" -c "GRANT SELECT, UPDATE ON ALL TABLES IN SCHEMA __grizzle_$M TO ${M}_maintainer" \
	-c "GRANT EXECUTE ON FUNCTION __grizzle_$M.retire(int), __grizzle_$M.bounded() TO ${M}_maintainer" > /dev/null
d=$(expect GZ803 - ${M}_maintainer "SELECT __grizzle_$M.retire(1)") && grep -q "unreadable:" <<< "$d" && pass "a record the switch cannot read refuses: $d" || fail "unreadable record discharged"
d=$(expect 2BP01 - - "DROP VIEW ${M}_pantry.itemobjective_g1 RESTRICT; DROP VIEW ${M}_issuing.issueditem_g1 RESTRICT") && pass "backstop: DROP VIEW RESTRICT alone refuses while g2 depends on g1 (2BP01), but it is not the proof" || true
P -c "CREATE OR REPLACE VIEW ${M}_issuing.issueditem_g2 AS SELECT sitting, position, package, path, scoredat FROM ${M}_issuing.issued"
P -c "UPDATE __grizzle_$M.binding_manifest SET digest = sha256(convert_to(pg_get_viewdef('${M}_issuing.issueditem_g2'), 'UTF8')) WHERE version = 2 AND name = 'issueditem'"
P -c "UPDATE __grizzle_$A.binding_manifest m SET digest = x.digest FROM __grizzle_$M.binding_manifest x WHERE x.contract = sha256('\x6d32'::bytea) AND m.version = 2 AND x.version = 2 AND x.name = m.name"
P -c "UPDATE __grizzle_$C.binding_manifest m SET digest = x.digest FROM __grizzle_$M.binding_manifest x WHERE x.contract = sha256('\x6d32'::bytea) AND m.version = 2 AND x.version = 2 AND x.name = m.name"
P -c "SELECT public.verified('$M', sha256('\\x6d32'::bytea), 'mrg-image')" > /dev/null
succeeds - "SET SESSION AUTHORIZATION ${M}_app; SELECT __grizzle_$M.lease_binding(sha256('\\x6d32'::bytea), 'mrg-image')" && pass "the exporter's own image leases its current contract (which publishes g1)"
start=$(date +%s%N)
P -c "SELECT __grizzle_$M.retire(1)" > /dev/null && pass "discharged, the exporter's own lease not blocking: retire(1) drops g1 and settles on g2 ($(( ($(date +%s%N) - start) / 1000000 )) ms incl. psql)"
[ "$(P -Atc "SELECT generations FROM __grizzle_$M.installation")" = "{2}" ] && [ "$(P -Atc "SELECT count(*) FROM pg_views WHERE viewname LIKE '%_g1' AND schemaname LIKE '${M}_%'")" = 0 ] && pass "window settled at {2}, every g1 view gone from the catalog (legacy_g1, which g2 dropped, included)" || fail "window not settled"
d=$(expect GZ801 unrecorded - "SET SESSION AUTHORIZATION ${A}_rollup; SELECT __grizzle_$A.lease_binding('\\x${AC}', 'img-old')") && pass "an image of the retired g1 contract: GZ801 $d" || fail "retired generation leased"

echo "== 4b. a consumer binding the previous generation contends with its retirement"
# metis opens g3 over g2; checks binds g2 again (a new contract pinning g2) while metis retires g2, both orders
P > /dev/null <<- SQL
	CREATE VIEW ${M}_pantry.itemobjective_g3 AS SELECT package, path, objective FROM ${M}_pantry.objective;
	CREATE VIEW ${M}_issuing.issueditem_g3 AS SELECT sitting, position, package, path, scoredat FROM ${M}_issuing.issued;
	GRANT SELECT ON ${M}_pantry.itemobjective_g3, ${M}_issuing.issueditem_g3 TO ${M}_rel_${C}_rollup, ${M}_rel_${A}_rollup;
	BEGIN;
	INSERT INTO __grizzle_$M.binding_manifest SELECT sha256('\x6d33'::bytea), 'pin', owner, namespace, name, version, digest FROM __grizzle_$M.binding_manifest WHERE contract = sha256('\x6d32'::bytea);
	INSERT INTO __grizzle_$M.binding_manifest VALUES (sha256('\x6d33'::bytea), 'pin', '$M', 'pantry', 'itemobjective', 3, sha256(convert_to(pg_get_viewdef('${M}_pantry.itemobjective_g3'), 'UTF8'))),
	  (sha256('\x6d33'::bytea), 'pin', '$M', 'issuing', 'issueditem', 3, sha256(convert_to(pg_get_viewdef('${M}_issuing.issueditem_g3'), 'UTF8')));
	SELECT __grizzle_$M.append('$M', '0000_init', '0001_g2', sha256('\x02'::bytea), '0002_g3', sha256('\x03'::bytea), sha256('\x6d33'::bytea));
	SELECT __grizzle_$M.open_generation();
	COMMIT;
SQL
P -c "SELECT __grizzle_$C.append('$C', '0000_init', '0001_g2', sha256('\x02'::bytea), '0002_g3', sha256('\x03'::bytea), sha256('\x6333'::bytea))" -c "INSERT INTO __grizzle_$C.binding_manifest SELECT sha256('\x6333'::bytea), 'pin', owner, namespace, name, 3, digest FROM __grizzle_$M.binding_manifest WHERE contract = sha256('\x6d33'::bytea) AND version = 3" \
	-c "DELETE FROM __grizzle_$C.binding_manifest WHERE contract <> sha256('\x6333'::bytea)" -c "SELECT __grizzle_$A.set_rollback('{}')" > /dev/null
P -c "UPDATE __grizzle_$A.binding_manifest m SET version = 3, digest = x.digest FROM __grizzle_$M.binding_manifest x WHERE x.contract = sha256('\x6d33'::bytea) AND x.version = 3 AND x.name = m.name AND m.version = 2 AND m.contract = (SELECT contract FROM __grizzle_$A.installation)" > /dev/null
# binder first: checks' migrate pins g2 and holds its transaction; retire waits on the exporter row, then sees the pin
# bind <folder> <generation>: checks' migrate to a new contract pinning metis's generation, checked under the locks,
# holding its transaction a second
bind() {
	local hf hs
	read -r hf hs <<< "$(P -Atc "SELECT folder || ' ' || encode(snapshot, 'hex') FROM __grizzle_$C.migration_history ORDER BY ordinal DESC LIMIT 1")"
	printf '%s' "BEGIN; SELECT __grizzle_$C.append('$C', '0000_init', '$hf', '\\x$hs', '$1', sha256('$1'::bytea), sha256('c$1'::bytea));
  INSERT INTO __grizzle_$C.binding_manifest SELECT sha256('c$1'::bytea), 'pin', owner, namespace, name, $2, digest FROM __grizzle_$M.binding_manifest WHERE contract = sha256('\\x6d33'::bytea) AND version = $2;
  SELECT __grizzle_$C.check_pins(sha256('c$1'::bytea), '${C}_rollup'); SELECT pg_sleep(1); COMMIT;"
}
bind_g2=$(bind 0003_back_a 2)
( P -c "$bind_g2" > /dev/null 2>&1 ) & bg=$!; sleep 0.3
d=$(expect GZ803 - - "SELECT __grizzle_$M.retire(2)"); wait $bg
grep -q "reader:$C" <<< "$d" && pass "binder first: retire waited for the binding's commit and was refused by it: $d" || fail "retire discharged under a concurrent binding: $d"
P -c "$(bind 0004_forward 3)" > /dev/null
bind_g2=$(bind 0005_back_b 2)
# retirer first: retire holds the exporter row; the binding's check waits, then finds g2 not live
( P -c "BEGIN" -c "SELECT __grizzle_$M.retire(2)" -c "SELECT pg_sleep(1)" -c "COMMIT" > /dev/null ) & bg=$!; sleep 0.3
d=$(expect GZ801 not-live - "$bind_g2") || fail "the binding committed under a retirement"; wait $bg
[ -n "$d" ] && pass "retirer first: the binding waited for the retirement and was refused: GZ801 $d"
[ "$(P -Atc "SELECT generations FROM __grizzle_$M.installation")" = "{3}" ] && pass "exactly one of the two committed in each order; window settled at {3}" || fail "window not settled"

echo "== 5. a failed migration recovers; replay and identity"
head=$(P -Atc "SELECT max(ordinal) || ' ' || count(*) FROM __grizzle_$A.binding_manifest, __grizzle_$A.migration_history")
out=$(P -c "BEGIN" -c "SELECT __grizzle_$A.append('$A', '0000_init', '0001_g2', sha256('\x02'::bytea), '0002_more', sha256('\x03'::bytea), sha256('\x0003'::bytea))" \
	-c "INSERT INTO __grizzle_$A.binding_manifest VALUES (sha256('\x0003'::bytea), 'pin', '$M', 'pantry', 'itemobjective', 2, sha256('\x00'::bytea))" \
	-c "SELECT 1 / 0" -c "COMMIT" 2>&1 || true)
[ "$(P -Atc "SELECT max(ordinal) || ' ' || count(*) FROM __grizzle_$A.binding_manifest, __grizzle_$A.migration_history")" = "$head" ] \
	&& pass "a migration failing mid-transaction leaves history and manifest as they were" || fail "partial migration left state"
P -c "SELECT __grizzle_$A.append('$A', '0000_init', '0001_g2', sha256('\x02'::bytea), '0002_more', sha256('\x03'::bytea), sha256('\x0003'::bytea))" > /dev/null && pass "its retry appends at the recorded head"
d=$(expect GZ802 - - "SELECT __grizzle_$A.append('$A', '0000_init', '0001_g2', sha256('\x02'::bytea), '0002_more', sha256('\x03'::bytea), sha256('\x0003'::bytea))") && pass "replay of the applied folder refused: $d" || fail "replay applied twice"
d=$(expect GZ802 - - "SELECT __grizzle_$A.append('$A', '0000_init', '0001_g2', sha256('\x02'::bytea), '0003_stale', sha256('\x04'::bytea), sha256('\x0004'::bytea))") && pass "a migration from a stale snapshot refused: $d" || fail "stale head appended"
d=$(expect GZ802 - - "SELECT __grizzle_$A.append('$M', '0000_init', '0001_g2', sha256('\x02'::bytea), '0009_hijack', sha256('\x09'::bytea), sha256('\x0009'::bytea))") && [ "$(P -Atc "SELECT count(*) FROM __grizzle_$M.migration_history WHERE folder = '0009_hijack'")" = 0 ] && pass "one installation's append cannot write another's history: $d" || fail "cross-history append"
d=$(expect GZ802 - - "SELECT __grizzle_$A.append('$A', '0009_other', '0002_more', sha256('\x03'::bytea), '0003_x', sha256('\x04'::bytea), sha256('\x0004'::bytea))") && pass "another history refused: $d" || fail "other history appended"
P -c "CREATE SCHEMA ${A}_extra" -c "CREATE TABLE ${A}_extra.top (k text PRIMARY KEY)"
P -c "SELECT __grizzle_$A.append('$A', '0000_init', '0002_more', sha256('\x03'::bytea), '0003_layer', sha256('\x05'::bytea), sha256('\x0005'::bytea))" > /dev/null \
	&& [ "$(P -Atc "SELECT count(*) FROM pg_namespace WHERE nspname LIKE '\\_\\_grizzle\\_${A}%'")" = 1 ] && pass "a new top layer under the same key appends to the same history (one history)"
d=$(expect 3F000 - - "SELECT __grizzle_extra.append('extra', '0000_init', '0002_more', sha256('\x03'::bytea), '0003_layer', sha256('\x05'::bytea), sha256('\x0005'::bytea))") && pass "control: identity from the top layer ('extra') finds no history (3F000): a fresh install would fork the history" || fail "layer identity found a history"

echo "== 5b. the installation row's laws, whoever writes it"
d=$(expect GZ802 - - "UPDATE __grizzle_$C.installation SET contract = sha256('\\x00'::bytea)") && pass "a served contract other than the history head is refused at commit: $d" || fail "contract drift written"
d=$(expect GZ803 - - "UPDATE __grizzle_$M.installation SET generations = '{7}'") && pass "a window jump {3} -> {7} refused: $d" || fail "window jump written"
d=$(expect GZ803 - - "SELECT __grizzle_$M.open_generation(); SELECT __grizzle_$M.open_generation()") && pass "a third generation while a transition is open refused: $d" || fail "third generation opened"
d=$(expect 23514 - - "UPDATE __grizzle_$M.installation SET generations = ARRAY[NULL::int]") && pass "a NULL generation refused (23514)" || fail "NULL generation written"
d=$(expect GZ802 - - "DELETE FROM __grizzle_$M.installation") && pass "an installation row is never deleted: $d" || fail "installation row deleted"
d=$(expect GZ802 - - "SELECT __grizzle_$A.set_rollback(ARRAY[sha256('\\xbeef'::bytea)])") && pass "a rollback target the history never applied refused: $d" || fail "unapplied rollback target"
d=$(expect GZ804 - - "BEGIN ISOLATION LEVEL REPEATABLE READ; SELECT __grizzle_$A.append('$A', '0000_init', '0003_layer', sha256('\\x05'::bytea), '0004_rr', sha256('\\x06'::bytea), sha256('\\x0006'::bytea))") && pass "an append outside READ COMMITTED refused: $d" || fail "RR append admitted"
d=$(PGOPTIONS='-c lock_timeout=0' expect GZ804 - - "SELECT __grizzle_$M.retire(2)") && pass "a caller with no lock deadline refused: $d" || fail "unbounded lock wait admitted"
echo "== 7. clean installs and the native baseline (CUTOVER-3 P2)"
[ "$(P -Atc "SELECT string_agg(ordinal || ':' || folder || ':' || encode(snapshot, 'hex') || ':' || (contract = sha256('frozen qti'::bytea)), ' ' ORDER BY ordinal) FROM __grizzle_$Q.migration_history")" = "0:2_f:565d1915be1440f3a98010c92bc61d0912dbf84302d575e27730ce320c6120fb:true 1:0000_baseline:$(P -Atc "SELECT encode(sha256('\\x0b'::bytea), 'hex')"):false" ] \
	&& pass "qti's Next history begins at the v1 head it binds (2_f, 565d1915...), then its native baseline" || fail "qti baseline history wrong"
P -c "SELECT __grizzle_$Q.append('$Q', '2_f', '0000_baseline', sha256('\x0b'::bytea), '0001_next', sha256('\x0c'::bytea), sha256('\x7132'::bytea))" > /dev/null && pass "a Next migration follows the baseline"
d=$(expect GZ802 - - "SELECT __grizzle_$Q.append('$Q', '2_f', '2_f', '\x565d1915be1440f3a98010c92bc61d0912dbf84302d575e27730ce320c6120fb', '0002_x', sha256('\x0d'::bytea), sha256('\x7133'::bytea))") && pass "a migration from the v1 head itself (skipping the baseline) refused: $d" || fail "baseline skipped"
d=$(expect GZ802 - - "SELECT __grizzle_$Q.append('$Q', '1_init', '0001_next', sha256('\x0c'::bytea), '0002_x', sha256('\x0d'::bytea), sha256('\x7133'::bytea))") && pass "a history from another v1 folder refused: $d" || fail "other history admitted"
d=$(expect GZ802 - - "SELECT __grizzle_$Q.adopt('$Q', '2_f', '\x565d1915be1440f3a98010c92bc61d0912dbf84302d575e27730ce320c6120fb', sha256('frozen qti'::bytea), '0000_baseline', sha256('\x0b'::bytea), sha256('\x7131'::bytea), 0)") && pass "a second baseline over the history refused: $d" || fail "baseline twice"
d=$(expect GZ802 - - "SELECT __grizzle_$M.install('$M', '0000_init', sha256('\x01'::bytea), sha256('\x6d31'::bytea), 0)") && pass "a fresh install over metis's history refused: $d" || fail "fresh over history"
d=$(expect GZ802 - - "SELECT __grizzle_$Q.adopt('$M', '2_f', sha256('\x565d'::bytea), sha256('x'::bytea), '0000_baseline', sha256('\x0b'::bytea), sha256('\x7131'::bytea), 0)") && pass "a baseline naming another key refused: $d" || fail "foreign baseline"
P -c "CREATE SCHEMA __grizzle_fresh$run" > /dev/null
internals fresh$run fresh
d=$(expect 42883 - - "SELECT __grizzle_fresh$run.adopt('fresh$run', '2_f', '\x565d1915be1440f3a98010c92bc61d0912dbf84302d575e27730ce320c6120fb', sha256('x'::bytea), '0000_baseline', sha256('\x0b'::bytea), sha256('\x0e'::bytea), 0)") && pass "a fresh installation has no adopt at all (42883)" || fail "fresh installation adopted"
d=$(expect GZ802 - - "SELECT __grizzle_$Q.adopt('$Q', '2_f', sha256('\x565d'::bytea), sha256('x'::bytea), '0000_baseline', sha256('\x0b'::bytea), sha256('\x0e'::bytea), 0)") && pass "a baseline over any head but the bound v1 head refused: $d" || fail "other head adopted"
d=$(expect GZ802 - - "SELECT __grizzle_$Q.set_rollback(ARRAY[sha256('frozen qti'::bytea)])") && pass "the predecessor contract can never be a rollback target: $d" || fail "predecessor in rollback"
P -c "SELECT public.verified('$Q', sha256('frozen qti'::bytea), 'v1-image')" > /dev/null
d=$(expect GZ801 unrecorded - "SET SESSION AUTHORIZATION ${Q}_app; SELECT __grizzle_$Q.lease_binding(sha256('frozen qti'::bytea), 'v1-image')") && pass "the predecessor contract is never leasable, even with an image record: GZ801 $d" || fail "predecessor leased"
P -c "SELECT __grizzle_fresh$run.install('fresh$run', '0000_init', sha256('\x01'::bytea), sha256('\x0f'::bytea), 0)" > /dev/null && [ "$(P -Atc "SELECT count(*) FROM __grizzle_fresh$run.migration_history")" = 1 ] && pass "a fresh install writes one history row at its first folder"
P -c "SET client_min_messages = warning" -c "DROP SCHEMA __grizzle_fresh$run CASCADE" > /dev/null

echo "== 8. plan verdicts in the manifest (lead ruling: no fifth table)"
AC2=$(P -Atc "SELECT encode(contract, 'hex') FROM __grizzle_$A.installation")
P -c "INSERT INTO __grizzle_$A.binding_manifest VALUES ('\\x$AC2', 'case', '$A', '${A}_rollup', 's_report', 0, sha256('SELECT report'::bytea))" > /dev/null
d=$(expect GZ801 unverified - "SET SESSION AUTHORIZATION ${A}_rollup; SELECT __grizzle_$A.lease_binding('\\x$AC2', 'img-v')") && pass "an expected plan case with no verdict refuses the lease: GZ801 $d" || fail "unverified leased"
P -c "INSERT INTO __grizzle_$A.binding_manifest VALUES ('\\x$AC2', 'verdict', '$A', '${A}_rollup', 's_report', 0, sha256('SELECT report v2'::bytea))" > /dev/null
d=$(expect GZ801 unverified - "SET SESSION AUTHORIZATION ${A}_rollup; SELECT __grizzle_$A.lease_binding('\\x$AC2', 'img-v')") && pass "a verdict of another statement text does not verify it: GZ801 $d" || fail "stale verdict verified"
P -c "UPDATE __grizzle_$A.binding_manifest SET digest = sha256('SELECT report'::bytea) WHERE fact = 'verdict'" > /dev/null
succeeds - "SET SESSION AUTHORIZATION ${A}_rollup; SELECT __grizzle_$A.lease_binding('\\x$AC2', 'img-v')" && pass "control: with its verdict the lease succeeds"

echo "== 6. timings and plan (analytics_rollup, prepared report, case D + 2000 synthetic issuances)"
P -c "SET ROLE ${A}_rollup" -c "EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY ON) SELECT s.cohort, i.sitting, i.position, o.objective FROM ${A}_report.sittings s JOIN ${M}_issuing.issueditem_g3 i ON i.sitting = s.sitting JOIN ${M}_pantry.itemobjective_g3 o ON (o.package, o.path) = (i.package, i.path)" | sed 's/^/     /'
P -c "SET ROLE ${A}_rollup" -c "EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY ON) ${REPORT//_g1/_g3}" | sed 's/^/     /'
P -c "SET SESSION AUTHORIZATION ${A}_rollup" -c '\timing on' -c "SELECT __grizzle_$A.lease_binding((SELECT contract FROM __grizzle_$A.installation), 'img-t')" | sed -n 's/^Time/     lease_binding: Time/p'
echo "pg19-generations: all checks passed (order ${GENERATIONS_ORDER:-forward})"
