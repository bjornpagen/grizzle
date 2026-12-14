-- The installation web.program.json binds, written by hand in the shape docs/generated-module.md states, for the
-- runtime's PostgreSQL 19 tests: two relations, a domain, the internals schema with the prologue, the fence and its
-- diagnosis, the handshake, the cache probe, the lease, the verifier's record, a write function and a load's apply.
-- Run as a superuser in a fresh database; it makes the login `l_qti_web` (password `web`), the read role `r_qti_author` and the
-- writer `w_qti_author` where the cluster holds none of them yet (roles are the cluster's, shared by its databases).

DO $roles$
BEGIN
	IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'l_qti_web') THEN
		CREATE ROLE l_qti_web LOGIN NOINHERIT NOBYPASSRLS PASSWORD 'web';
	END IF;
	IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'r_qti_author') THEN
		CREATE ROLE r_qti_author NOLOGIN;
	END IF;
	IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'w_qti_author') THEN
		CREATE ROLE w_qti_author NOLOGIN;
	END IF;
END $roles$;
GRANT r_qti_author TO l_qti_web WITH INHERIT FALSE, SET TRUE;
ALTER ROLE l_qti_web SET plan_cache_mode = force_generic_plan;
ALTER ROLE r_qti_author SET plan_cache_mode = force_generic_plan;

CREATE SCHEMA qti;
CREATE SCHEMA "__grizzle_qti";

CREATE DOMAIN qti."ItemId" AS text NOT NULL CONSTRAINT "ItemId_check" CHECK (VALUE ~ '^i_[0-9a-z]{1,32}$');
CREATE DOMAIN qti."StandardId" AS text NOT NULL CONSTRAINT "StandardId_check" CHECK (VALUE ~ '^[A-Z0-9.]{1,64}$');

CREATE TABLE qti."Item" (id qti."ItemId" PRIMARY KEY, title text NOT NULL, standard qti."StandardId" NOT NULL);
CREATE INDEX "Item_standard" ON qti."Item" (standard, id);
CREATE TABLE qti."Alignment" (
	item qti."ItemId" NOT NULL CONSTRAINT "Alignment_item_fkey" REFERENCES qti."Item" (id),
	standard qti."StandardId" NOT NULL,
	CONSTRAINT "Alignment_pkey" PRIMARY KEY (item, standard)
);

CREATE TABLE "__grizzle_qti".installation (
	id bool PRIMARY KEY CHECK (id),
	state text NOT NULL,
	contracts text[] NOT NULL,
	advice_mode text NOT NULL
);
INSERT INTO "__grizzle_qti".installation VALUES (true, 'ready', ARRAY['ae0441790229890a6f78821490becdd1792035b06232752c2c0b7b55035bb2e7'],
	CASE WHEN EXISTS (SELECT FROM pg_settings WHERE name = 'pg_plan_advice.feedback_warnings' AND vartype = 'bool') THEN 'On' ELSE 'Off' END);
CREATE TABLE "__grizzle_qti".cache_probe (n int8 NOT NULL);
INSERT INTO "__grizzle_qti".cache_probe VALUES (0);
CREATE TABLE "__grizzle_qti".binding_lease (deployment text, fingerprint text, renewed timestamp NOT NULL, PRIMARY KEY (deployment, fingerprint));
CREATE TABLE "__grizzle_qti".plan_verdict (mode text, statement text, verdict text NOT NULL, notes text[] NOT NULL, PRIMARY KEY (mode, statement));
CREATE UNLOGGED TABLE "__grizzle_qti".st_o4cv34qchbslqvtcwbbmweiyzakytc5pnhfhpr5ywtrunq54todq (xact xid8 NOT NULL DEFAULT pg_current_xact_id(), id text NOT NULL, title text NOT NULL, standard text NOT NULL);

-- The fence the prologue calls last, after its set_configs took the role: SET ROLE cannot run inside a SECURITY
-- DEFINER function, so the prologue is a plain SELECT of set_config calls and this check.
CREATE FUNCTION "__grizzle_qti".fence(contract text) RETURNS bool LANGUAGE plpgsql STABLE AS $$
BEGIN
	IF NOT EXISTS (SELECT FROM "__grizzle_qti".installation WHERE state = 'ready' AND contract = ANY (contracts)) THEN
		RAISE EXCEPTION USING ERRCODE = 'GZ001', CONSTRAINT = 'grizzle_fence', MESSAGE = 'the installation does not serve this binding';
	END IF;
	RETURN true;
END $$ SECURITY DEFINER SET search_path = pg_catalog;

CREATE FUNCTION "__grizzle_qti".diagnose(contract text) RETURNS text LANGUAGE sql STABLE AS $$
	SELECT CASE WHEN state = 'migrating' THEN 'Migrating' WHEN contract = ANY (contracts) THEN 'Behind' ELSE 'Migrated' END
	FROM "__grizzle_qti".installation
$$ SECURITY DEFINER SET search_path = pg_catalog;

CREATE FUNCTION "__grizzle_qti".handshake() RETURNS TABLE (
	mode text, recorded text, server_version_num int4, plan_cache_mode text, jit bool, geqo bool,
	geqo_threshold int4, join_collapse_limit int4, from_collapse_limit int4, stash text
) LANGUAGE sql STABLE AS $$
	SELECT
		CASE WHEN EXISTS (SELECT FROM pg_settings WHERE name = 'pg_plan_advice.feedback_warnings' AND vartype = 'bool') THEN 'On' ELSE 'Off' END,
		(SELECT advice_mode FROM "__grizzle_qti".installation),
		current_setting('server_version_num')::int4,
		current_setting('plan_cache_mode'),
		current_setting('jit')::bool,
		current_setting('geqo')::bool,
		current_setting('geqo_threshold')::int4,
		current_setting('join_collapse_limit')::int4,
		current_setting('from_collapse_limit')::int4,
		coalesce(current_setting('pg_stash_advice.stash_name', true), '')
$$ SECURITY DEFINER SET search_path = pg_catalog;

CREATE FUNCTION "__grizzle_qti".cache_probe_bump() RETURNS int8 LANGUAGE sql AS $$
	UPDATE "__grizzle_qti".cache_probe SET n = n + 1 RETURNING n
$$ SECURITY DEFINER SET search_path = pg_catalog;

-- The refusal the lease answers, when the test states one: GZ801, its HINT the kind and its DETAIL the contract id or
-- the {owner,relation} array literal, as GENERATIONS's lease_binding raises it.
CREATE TABLE "__grizzle_qti".binding_refusal (kind text NOT NULL, detail text NOT NULL);

CREATE FUNCTION "__grizzle_qti".lease_binding(p_deployment text, p_fingerprint text) RETURNS bool LANGUAGE plpgsql AS $$
DECLARE
	refusal record;
BEGIN
	SELECT * INTO refusal FROM "__grizzle_qti".binding_refusal LIMIT 1;
	IF FOUND THEN
		RAISE EXCEPTION USING ERRCODE = 'GZ801', MESSAGE = 'the installation does not serve this binding',
			HINT = refusal.kind, DETAIL = refusal.detail;
	END IF;
	INSERT INTO "__grizzle_qti".binding_lease VALUES (p_deployment, p_fingerprint, localtimestamp)
	ON CONFLICT (deployment, fingerprint) DO UPDATE SET renewed = excluded.renewed;
	RETURN true;
END $$ SECURITY DEFINER SET search_path = pg_catalog;

CREATE FUNCTION "__grizzle_qti".record_plan_verdict(mode text, statement text, verdict text, notes text[]) RETURNS bool
LANGUAGE sql AS $$
	INSERT INTO "__grizzle_qti".plan_verdict VALUES (mode, statement, verdict, notes)
	ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes
	RETURNING true
$$ SECURITY DEFINER SET search_path = pg_catalog;

CREATE TYPE "__grizzle_qti".t_hvy3da7nh7xtljr6iimtdzqniogl3easqnuugx2psfycg2h5xufa AS (item qti."ItemId", standard qti."StandardId");

CREATE FUNCTION "__grizzle_qti".w_tharyyryh23o4bvfubqzqwlmizpd4fwd57jbfhcyt2kg7roleacq(p_rows "__grizzle_qti".t_hvy3da7nh7xtljr6iimtdzqniogl3easqnuugx2psfycg2h5xufa[])
RETURNS TABLE (item qti."ItemId", standard qti."StandardId") LANGUAGE plpgsql AS $$
BEGIN
	PERFORM pg_advisory_xact_lock(hashtextextended(r.item, 0)) FROM unnest(p_rows) AS r ORDER BY r.item;
	RETURN QUERY INSERT INTO qti."Alignment" AS a SELECT r.item, r.standard FROM unnest(p_rows) AS r RETURNING a.item, a.standard;
END $$ SECURITY DEFINER SET search_path = pg_catalog;
ALTER FUNCTION "__grizzle_qti".w_tharyyryh23o4bvfubqzqwlmizpd4fwd57jbfhcyt2kg7roleacq("__grizzle_qti".t_hvy3da7nh7xtljr6iimtdzqniogl3easqnuugx2psfycg2h5xufa[]) OWNER TO w_qti_author;

CREATE FUNCTION "__grizzle_qti".a_zsennbd4ygji7qztwfgskty6nam3zbsx7felibh4cd2g2jd5cvoq() RETURNS int8 LANGUAGE plpgsql AS $$
DECLARE
	n int8;
BEGIN
	INSERT INTO qti."Item" SELECT id::qti."ItemId", title, standard::qti."StandardId" FROM "__grizzle_qti".st_o4cv34qchbslqvtcwbbmweiyzakytc5pnhfhpr5ywtrunq54todq WHERE xact = pg_current_xact_id();
	GET DIAGNOSTICS n = ROW_COUNT;
	DELETE FROM "__grizzle_qti".st_o4cv34qchbslqvtcwbbmweiyzakytc5pnhfhpr5ywtrunq54todq WHERE xact = pg_current_xact_id();
	RETURN n;
END $$ SECURITY DEFINER SET search_path = pg_catalog;
ALTER FUNCTION "__grizzle_qti".a_zsennbd4ygji7qztwfgskty6nam3zbsx7felibh4cd2g2jd5cvoq() OWNER TO w_qti_author;

CREATE PUBLICATION grizzle_qti FOR TABLE qti."Item", qti."Alignment";

GRANT USAGE ON SCHEMA qti, "__grizzle_qti" TO r_qti_author, w_qti_author, l_qti_web;
GRANT USAGE ON TYPE "__grizzle_qti".t_hvy3da7nh7xtljr6iimtdzqniogl3easqnuugx2psfycg2h5xufa TO r_qti_author;
GRANT SELECT ON qti."Item", qti."Alignment" TO r_qti_author;
GRANT INSERT ON qti."Alignment", qti."Item" TO w_qti_author;
GRANT SELECT ON qti."Item", qti."Alignment" TO w_qti_author;
GRANT SELECT, DELETE ON "__grizzle_qti".st_o4cv34qchbslqvtcwbbmweiyzakytc5pnhfhpr5ywtrunq54todq TO w_qti_author;
GRANT EXECUTE ON FUNCTION "__grizzle_qti".fence(text) TO l_qti_web;
GRANT EXECUTE ON FUNCTION "__grizzle_qti".diagnose(text), "__grizzle_qti".handshake(), "__grizzle_qti".cache_probe_bump(),
	"__grizzle_qti".lease_binding(text, text), "__grizzle_qti".record_plan_verdict(text, text, text, text[]) TO l_qti_web;
GRANT SELECT ON "__grizzle_qti".cache_probe TO l_qti_web;
GRANT EXECUTE ON FUNCTION "__grizzle_qti".w_tharyyryh23o4bvfubqzqwlmizpd4fwd57jbfhcyt2kg7roleacq("__grizzle_qti".t_hvy3da7nh7xtljr6iimtdzqniogl3easqnuugx2psfycg2h5xufa[]), "__grizzle_qti".a_zsennbd4ygji7qztwfgskty6nam3zbsx7felibh4cd2g2jd5cvoq() TO r_qti_author;
GRANT INSERT (id, title, standard) ON "__grizzle_qti".st_o4cv34qchbslqvtcwbbmweiyzakytc5pnhfhpr5ywtrunq54todq TO r_qti_author;
GRANT SELECT ON "__grizzle_qti".installation TO w_qti_author;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA "__grizzle_qti" FROM PUBLIC;
