-- The installation door.endpoints.ts binds, written by hand in the shape the engine emits, for the edge's PostgreSQL 19
-- door test: two logins of one installation, `l_door_a` (password `door_a`, role `r_door_a`) and `l_door_b`
-- (password `door_b`, role `r_door_b`), with the internals schema each call needs (the prologue's fence, the
-- handshake, the cache probe, the lease, the verifier's record) and nothing else: each login's one read answers the
-- session's login and role, so a test reads which login's session a call ran on.
-- Run as a superuser in a fresh database; roles are the cluster's, made where the cluster holds none of them yet.

DO $roles$
BEGIN
	IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'l_door_a') THEN
		CREATE ROLE l_door_a LOGIN NOINHERIT NOBYPASSRLS PASSWORD 'door_a';
	END IF;
	IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'l_door_b') THEN
		CREATE ROLE l_door_b LOGIN NOINHERIT NOBYPASSRLS PASSWORD 'door_b';
	END IF;
	IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'r_door_a') THEN
		CREATE ROLE r_door_a NOLOGIN;
	END IF;
	IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'r_door_b') THEN
		CREATE ROLE r_door_b NOLOGIN;
	END IF;
END $roles$;
GRANT r_door_a TO l_door_a WITH INHERIT FALSE, SET TRUE;
GRANT r_door_b TO l_door_b WITH INHERIT FALSE, SET TRUE;
ALTER ROLE l_door_a SET plan_cache_mode = force_generic_plan;
ALTER ROLE l_door_b SET plan_cache_mode = force_generic_plan;

CREATE SCHEMA "__grizzle_door";

CREATE TABLE "__grizzle_door".installation (
	id bool PRIMARY KEY CHECK (id),
	state text NOT NULL,
	contracts text[] NOT NULL,
	advice_mode text NOT NULL
);
INSERT INTO "__grizzle_door".installation VALUES (true, 'ready', ARRAY['d00d'],
	CASE WHEN EXISTS (SELECT FROM pg_settings WHERE name = 'pg_plan_advice.feedback_warnings' AND vartype = 'bool') THEN 'On' ELSE 'Off' END);
CREATE TABLE "__grizzle_door".cache_probe (n int8 NOT NULL);
INSERT INTO "__grizzle_door".cache_probe VALUES (0);
CREATE VIEW "__grizzle_door".call_gate AS SELECT FROM "__grizzle_door".installation WHERE false;
CREATE TABLE "__grizzle_door".binding_lease (deployment text, fingerprint text, renewed timestamp NOT NULL, PRIMARY KEY (deployment, fingerprint));
CREATE TABLE "__grizzle_door".plan_verdict (mode text, statement text, verdict text NOT NULL, notes text[] NOT NULL, PRIMARY KEY (mode, statement));

CREATE FUNCTION "__grizzle_door".fence(member bytea) RETURNS bool LANGUAGE plpgsql STABLE AS $$
BEGIN
	IF NOT EXISTS (SELECT FROM "__grizzle_door".installation WHERE state = 'ready' AND encode(member, 'hex') = ANY (contracts)) THEN
		RAISE EXCEPTION USING ERRCODE = 'GZ001', CONSTRAINT = 'grizzle__fence', MESSAGE = 'the installation does not serve this binding';
	END IF;
	RETURN true;
END $$ SECURITY DEFINER SET search_path = pg_catalog;

CREATE FUNCTION "__grizzle_door".diagnose(member bytea) RETURNS text LANGUAGE sql STABLE AS $$
	SELECT CASE WHEN state = 'migrating' THEN 'Migrating' WHEN encode(member, 'hex') = ANY (contracts) THEN 'Behind' ELSE 'Migrated' END
	FROM "__grizzle_door".installation
$$ SECURITY DEFINER SET search_path = pg_catalog;

CREATE FUNCTION "__grizzle_door".handshake() RETURNS TABLE (
	mode text, recorded text, server_version_num int4, plan_cache_mode text, jit bool, geqo bool,
	geqo_threshold int4, join_collapse_limit int4, from_collapse_limit int4, stash text,
	max_locks_per_transaction int4
) LANGUAGE sql STABLE AS $$
	SELECT
		CASE WHEN EXISTS (SELECT FROM pg_settings WHERE name = 'pg_plan_advice.feedback_warnings' AND vartype = 'bool') THEN 'On' ELSE 'Off' END,
		(SELECT advice_mode FROM "__grizzle_door".installation),
		current_setting('server_version_num')::int4,
		current_setting('plan_cache_mode'),
		current_setting('jit')::bool,
		current_setting('geqo')::bool,
		current_setting('geqo_threshold')::int4,
		current_setting('join_collapse_limit')::int4,
		current_setting('from_collapse_limit')::int4,
		coalesce(current_setting('pg_stash_advice.stash_name', true), ''),
		current_setting('max_locks_per_transaction')::int4
$$ SECURITY DEFINER SET search_path = pg_catalog;

CREATE FUNCTION "__grizzle_door".cache_probe_bump() RETURNS int8 LANGUAGE sql AS $$
	UPDATE "__grizzle_door".cache_probe SET n = n + 1 RETURNING n
$$ SECURITY DEFINER SET search_path = pg_catalog;

CREATE FUNCTION "__grizzle_door".lease_binding(deployment text, member bytea) RETURNS bool LANGUAGE sql AS $$
	INSERT INTO "__grizzle_door".binding_lease VALUES (deployment, encode(member, 'hex'), localtimestamp)
	ON CONFLICT (deployment, fingerprint) DO UPDATE SET renewed = excluded.renewed
	RETURNING true
$$ SECURITY DEFINER SET search_path = pg_catalog;

CREATE FUNCTION "__grizzle_door".record_plan_verdict(mode text, statement text, verdict text, notes text[]) RETURNS bool
LANGUAGE sql AS $$
	INSERT INTO "__grizzle_door".plan_verdict VALUES (mode, statement, verdict, notes)
	ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes
	RETURNING true
$$ SECURITY DEFINER SET search_path = pg_catalog;

REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA "__grizzle_door" FROM PUBLIC;
GRANT USAGE ON SCHEMA "__grizzle_door" TO l_door_a, l_door_b;
GRANT SELECT ON "__grizzle_door".call_gate, "__grizzle_door".cache_probe TO l_door_a, l_door_b;
GRANT EXECUTE ON FUNCTION "__grizzle_door".fence(bytea), "__grizzle_door".diagnose(bytea), "__grizzle_door".handshake(),
	"__grizzle_door".cache_probe_bump(), "__grizzle_door".lease_binding(text, bytea),
	"__grizzle_door".record_plan_verdict(text, text, text, text[]) TO l_door_a, l_door_b;
