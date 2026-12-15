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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A nested read's relations (courseTree): an organisation's courses, each course's units, each unit's one lead.
CREATE TABLE qti."Course" (org text NOT NULL, id text NOT NULL, title text NOT NULL, CONSTRAINT "Course_pkey" PRIMARY KEY (org, id));
CREATE TABLE qti."Unit" (
	org text NOT NULL, course text NOT NULL, id text NOT NULL, title text NOT NULL,
	CONSTRAINT "Unit_pkey" PRIMARY KEY (org, course, id),
	CONSTRAINT "Unit_course_fkey" FOREIGN KEY (org, course) REFERENCES qti."Course" (org, id)
);
CREATE TABLE qti."UnitLead" (
	org text NOT NULL, course text NOT NULL, unit text NOT NULL, teacher text NOT NULL,
	CONSTRAINT "UnitLead_pkey" PRIMARY KEY (org, course, unit),
	CONSTRAINT "UnitLead_unit_fkey" FOREIGN KEY (org, course, unit) REFERENCES qti."Unit" (org, course, id)
);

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
CREATE TABLE "__grizzle_qti".installation (
	id bool PRIMARY KEY CHECK (id),
	state text NOT NULL,
	contracts text[] NOT NULL,
	advice_mode text NOT NULL
);
INSERT INTO "__grizzle_qti".installation VALUES (true, 'ready', ARRAY['ae0441790229890a6f78821490becdd1792035b06232752c2c0b7b55035bb2e7'],
	CASE WHEN EXISTS (SELECT FROM pg_settings WHERE name = 'pg_plan_advice.feedback_warnings' AND vartype = 'bool') THEN 'On' ELSE 'Off' END);
CREATE TABLE "__grizzle_qti".cache_probe (n int8 NOT NULL);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE VIEW "__grizzle_qti".call_gate AS SELECT FROM "__grizzle_qti".installation WHERE false;
INSERT INTO "__grizzle_qti".cache_probe VALUES (0);
CREATE TABLE "__grizzle_qti".binding_lease (deployment text, fingerprint text, renewed timestamp NOT NULL, PRIMARY KEY (deployment, fingerprint));
CREATE TABLE "__grizzle_qti".plan_verdict (mode text, statement text, verdict text NOT NULL, notes text[] NOT NULL, PRIMARY KEY (mode, statement));
CREATE UNLOGGED TABLE "__grizzle_qti".st_o4cv34qchbslqvtcwbbmweiyzakytc5pnhfhpr5ywtrunq54todq (__xact xid8 NOT NULL DEFAULT pg_current_xact_id(), __o int8 NOT NULL, __document int4 NOT NULL, __settled bool NOT NULL, id text NOT NULL, title text NOT NULL, standard text NOT NULL, PRIMARY KEY (__xact, __o));

-- The fence the prologue calls last, after its set_configs took the role: SET ROLE cannot run inside a SECURITY
-- DEFINER function, so the prologue is a plain SELECT of set_config calls and this check.
CREATE FUNCTION "__grizzle_qti".fence(member bytea) RETURNS bool LANGUAGE plpgsql STABLE AS $$
BEGIN
	IF NOT EXISTS (SELECT FROM "__grizzle_qti".installation WHERE state = 'ready' AND encode(member, 'hex') = ANY (contracts)) THEN
		RAISE EXCEPTION USING ERRCODE = 'GZ001', CONSTRAINT = 'grizzle__fence', MESSAGE = 'the installation does not serve this binding';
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
	END IF;
	RETURN true;
END $$ SECURITY DEFINER SET search_path = pg_catalog;

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE FUNCTION "__grizzle_qti".diagnose(contract text) RETURNS text LANGUAGE sql STABLE AS $$
	SELECT CASE WHEN state = 'migrating' THEN 'Migrating' WHEN contract = ANY (contracts) THEN 'Behind' ELSE 'Migrated' END
=======
CREATE FUNCTION "__grizzle_qti".diagnose(member bytea) RETURNS text LANGUAGE sql STABLE AS $$
	SELECT CASE WHEN state = 'migrating' THEN 'Migrating' WHEN encode(member, 'hex') = ANY (contracts) THEN 'Behind' ELSE 'Migrated' END
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
CREATE FUNCTION "__grizzle_qti".diagnose(member bytea) RETURNS text LANGUAGE sql STABLE AS $$
	SELECT CASE WHEN state = 'migrating' THEN 'Migrating' WHEN encode(member, 'hex') = ANY (contracts) THEN 'Behind' ELSE 'Migrated' END
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CREATE FUNCTION "__grizzle_qti".diagnose(member bytea) RETURNS text LANGUAGE sql STABLE AS $$
	SELECT CASE WHEN state = 'migrating' THEN 'Migrating' WHEN encode(member, 'hex') = ANY (contracts) THEN 'Behind' ELSE 'Migrated' END
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
CREATE FUNCTION "__grizzle_qti".diagnose(member bytea) RETURNS text LANGUAGE sql STABLE AS $$
	SELECT CASE WHEN state = 'migrating' THEN 'Migrating' WHEN encode(member, 'hex') = ANY (contracts) THEN 'Behind' ELSE 'Migrated' END
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	FROM "__grizzle_qti".installation
$$ SECURITY DEFINER SET search_path = pg_catalog;

CREATE FUNCTION "__grizzle_qti".handshake() RETURNS TABLE (
	mode text, recorded text, server_version_num int4, plan_cache_mode text, jit bool, geqo bool,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	geqo_threshold int4, join_collapse_limit int4, from_collapse_limit int4, stash text
=======
	geqo_threshold int4, join_collapse_limit int4, from_collapse_limit int4, stash text,
	max_locks_per_transaction int4
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	geqo_threshold int4, join_collapse_limit int4, from_collapse_limit int4, stash text,
	max_locks_per_transaction int4
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	geqo_threshold int4, join_collapse_limit int4, from_collapse_limit int4, stash text,
	max_locks_per_transaction int4
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	geqo_threshold int4, join_collapse_limit int4, from_collapse_limit int4, stash text,
	max_locks_per_transaction int4
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		coalesce(current_setting('pg_stash_advice.stash_name', true), '')
=======
		coalesce(current_setting('pg_stash_advice.stash_name', true), ''),
		current_setting('max_locks_per_transaction')::int4
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		coalesce(current_setting('pg_stash_advice.stash_name', true), ''),
		current_setting('max_locks_per_transaction')::int4
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		coalesce(current_setting('pg_stash_advice.stash_name', true), ''),
		current_setting('max_locks_per_transaction')::int4
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		coalesce(current_setting('pg_stash_advice.stash_name', true), ''),
		current_setting('max_locks_per_transaction')::int4
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
$$ SECURITY DEFINER SET search_path = pg_catalog;

CREATE FUNCTION "__grizzle_qti".cache_probe_bump() RETURNS int8 LANGUAGE sql AS $$
	UPDATE "__grizzle_qti".cache_probe SET n = n + 1 RETURNING n
$$ SECURITY DEFINER SET search_path = pg_catalog;

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE FUNCTION "__grizzle_qti".lease_binding(deployment text, fingerprint text) RETURNS bool LANGUAGE sql AS $$
	INSERT INTO "__grizzle_qti".binding_lease VALUES (deployment, fingerprint, localtimestamp)
=======
CREATE FUNCTION "__grizzle_qti".lease_binding(deployment text, member bytea) RETURNS bool LANGUAGE sql AS $$
	INSERT INTO "__grizzle_qti".binding_lease VALUES (deployment, encode(member, 'hex'), localtimestamp)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
CREATE FUNCTION "__grizzle_qti".lease_binding(deployment text, member bytea) RETURNS bool LANGUAGE sql AS $$
	INSERT INTO "__grizzle_qti".binding_lease VALUES (deployment, encode(member, 'hex'), localtimestamp)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CREATE FUNCTION "__grizzle_qti".lease_binding(deployment text, member bytea) RETURNS bool LANGUAGE sql AS $$
	INSERT INTO "__grizzle_qti".binding_lease VALUES (deployment, encode(member, 'hex'), localtimestamp)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
CREATE FUNCTION "__grizzle_qti".lease_binding(deployment text, member bytea) RETURNS bool LANGUAGE sql AS $$
	INSERT INTO "__grizzle_qti".binding_lease VALUES (deployment, encode(member, 'hex'), localtimestamp)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	ON CONFLICT (deployment, fingerprint) DO UPDATE SET renewed = excluded.renewed
	RETURNING true
$$ SECURITY DEFINER SET search_path = pg_catalog;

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE FUNCTION "__grizzle_qti".a_zsennbd4ygji7qztwfgskty6nam3zbsx7felibh4cd2g2jd5cvoq() RETURNS int8 LANGUAGE plpgsql AS $$
DECLARE
	n int8;
BEGIN
	INSERT INTO qti."Item" SELECT id::qti."ItemId", title, standard::qti."StandardId" FROM "__grizzle_qti".st_o4cv34qchbslqvtcwbbmweiyzakytc5pnhfhpr5ywtrunq54todq WHERE xact = pg_current_xact_id();
	GET DIAGNOSTICS n = ROW_COUNT;
	DELETE FROM "__grizzle_qti".st_o4cv34qchbslqvtcwbbmweiyzakytc5pnhfhpr5ywtrunq54todq WHERE xact = pg_current_xact_id();
	RETURN n;
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle_qti".a_zsennbd4ygji7qztwfgskty6nam3zbsx7felibh4cd2g2jd5cvoq()
RETURNS TABLE (l_document int4, l_pass int4, l_sqlstate text, l_constraint text, l_detail text) LANGUAGE plpgsql AS $$
DECLARE
	doc int4;
BEGIN
	-- The fixture's apply: each staged document its own subtransaction, in document order, refused with its error's
	-- witness (the generated apply judges every document's laws over the stage in set-based passes instead).
	FOR doc IN SELECT DISTINCT s.__document FROM "__grizzle_qti".st_o4cv34qchbslqvtcwbbmweiyzakytc5pnhfhpr5ywtrunq54todq AS s
			WHERE s.__xact = pg_current_xact_id() ORDER BY s.__document LOOP
		BEGIN
			INSERT INTO qti."Item" SELECT s.id::qti."ItemId", s.title, s.standard::qti."StandardId"
				FROM "__grizzle_qti".st_o4cv34qchbslqvtcwbbmweiyzakytc5pnhfhpr5ywtrunq54todq AS s
				WHERE s.__xact = pg_current_xact_id() AND s.__document = doc;
		EXCEPTION WHEN unique_violation OR check_violation THEN
			l_document := doc;
			l_pass := 1;
			GET STACKED DIAGNOSTICS l_sqlstate = RETURNED_SQLSTATE, l_constraint = CONSTRAINT_NAME, l_detail = PG_EXCEPTION_DETAIL;
			RETURN NEXT;
		END;
	END LOOP;
	DELETE FROM "__grizzle_qti".st_o4cv34qchbslqvtcwbbmweiyzakytc5pnhfhpr5ywtrunq54todq WHERE __xact = pg_current_xact_id();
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
END $$ SECURITY DEFINER SET search_path = pg_catalog;
ALTER FUNCTION "__grizzle_qti".a_zsennbd4ygji7qztwfgskty6nam3zbsx7felibh4cd2g2jd5cvoq() OWNER TO w_qti_author;

GRANT USAGE ON SCHEMA qti, "__grizzle_qti" TO r_qti_author, w_qti_author, l_qti_web;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT SELECT ON "__grizzle_qti".call_gate TO l_qti_web;
GRANT USAGE ON TYPE "__grizzle_qti".t_hvy3da7nh7xtljr6iimtdzqniogl3easqnuugx2psfycg2h5xufa TO r_qti_author;
GRANT SELECT ON qti."Item", qti."Alignment", qti."Course", qti."Unit", qti."UnitLead" TO r_qti_author;
GRANT INSERT ON qti."Alignment", qti."Item" TO w_qti_author;
GRANT SELECT ON qti."Item", qti."Alignment" TO w_qti_author;
GRANT SELECT, DELETE ON "__grizzle_qti".st_o4cv34qchbslqvtcwbbmweiyzakytc5pnhfhpr5ywtrunq54todq TO w_qti_author;
GRANT EXECUTE ON FUNCTION "__grizzle_qti".fence(bytea) TO l_qti_web;
GRANT EXECUTE ON FUNCTION "__grizzle_qti".diagnose(bytea), "__grizzle_qti".handshake(), "__grizzle_qti".cache_probe_bump(),
	"__grizzle_qti".lease_binding(text, bytea), "__grizzle_qti".record_plan_verdict(text, text, text, text[]) TO l_qti_web;
GRANT SELECT ON "__grizzle_qti".cache_probe TO l_qti_web;
GRANT EXECUTE ON FUNCTION "__grizzle_qti".w_tharyyryh23o4bvfubqzqwlmizpd4fwd57jbfhcyt2kg7roleacq("__grizzle_qti".t_hvy3da7nh7xtljr6iimtdzqniogl3easqnuugx2psfycg2h5xufa[]), "__grizzle_qti".a_zsennbd4ygji7qztwfgskty6nam3zbsx7felibh4cd2g2jd5cvoq() TO r_qti_author;
GRANT INSERT (__o, __document, __settled, id, title, standard) ON "__grizzle_qti".st_o4cv34qchbslqvtcwbbmweiyzakytc5pnhfhpr5ywtrunq54todq TO r_qti_author;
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
GRANT SELECT ON "__grizzle_qti".installation TO w_qti_author;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA "__grizzle_qti" FROM PUBLIC;
