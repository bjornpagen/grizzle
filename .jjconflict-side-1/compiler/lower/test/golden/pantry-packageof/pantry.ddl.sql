CREATE ROLE "r__QtiTraits__author_app_author" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__QtiTraits__author_app_author" NOLOGIN NOINHERIT NOBYPASSRLS;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE ROLE "l__QtiTraits__author_app" LOGIN NOINHERIT NOBYPASSRLS;
=======
CREATE ROLE "l__QtiTraits__author_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 10;
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
CREATE ROLE "l__QtiTraits__author_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 10;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CREATE ROLE "l__QtiTraits__author_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 10;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
CREATE ROLE "l__QtiTraits__author_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 10;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ALTER ROLE "l__QtiTraits__author_app" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__QtiTraits__author_app" SET TimeZone = 'UTC';
ALTER ROLE "l__QtiTraits__author_app" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__QtiTraits__author_app" SET IntervalStyle = 'postgres';
ALTER ROLE "l__QtiTraits__author_app" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__QtiTraits__author_app''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__QtiTraits__author_app'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
GRANT "r__QtiTraits__author_app_author" TO "l__QtiTraits__author_app" WITH INHERIT FALSE, SET TRUE;
CREATE SCHEMA "__grizzle__QtiTraits";
CREATE ROLE "QtiTraits__internals" NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA "__grizzle__QtiTraits" TO "QtiTraits__internals";
CREATE TABLE "__grizzle__QtiTraits".contract (id bytea CONSTRAINT id__not_null NOT NULL, CONSTRAINT contract__pkey PRIMARY KEY (id), CONSTRAINT contract__id__check CHECK (pg_catalog.octet_length(id) = 32)) USING heap;
CREATE TABLE "__grizzle__QtiTraits".contract_member (contract bytea CONSTRAINT contract__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT contract_member__pkey PRIMARY KEY (contract, login), CONSTRAINT contract_member__member__check CHECK (pg_catalog.octet_length(member) = 32)) USING heap;
CREATE TABLE "__grizzle__QtiTraits".generation (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT generation__pkey PRIMARY KEY (ordinal), CONSTRAINT generation__folder__key UNIQUE (folder), CONSTRAINT generation__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__QtiTraits".migration_history (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, file text CONSTRAINT file__not_null NOT NULL, digest bytea CONSTRAINT digest__not_null NOT NULL, CONSTRAINT migration_history__pkey PRIMARY KEY (ordinal), CONSTRAINT migration_history__folder__file__key UNIQUE (folder, file), CONSTRAINT migration_history__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__QtiTraits".installation (id bool CONSTRAINT id__not_null NOT NULL, state text CONSTRAINT state__not_null NOT NULL, advice_mode text CONSTRAINT advice_mode__not_null NOT NULL, CONSTRAINT installation__pkey PRIMARY KEY (id), CONSTRAINT installation__id__check CHECK (id), CONSTRAINT installation__state__check CHECK (state IN (E'ready', E'migrating')), CONSTRAINT installation__advice_mode__check CHECK (advice_mode IN (E'Off', E'On'))) USING heap;
CREATE TABLE "__grizzle__QtiTraits".accepted_contract (contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT accepted_contract__pkey PRIMARY KEY (contract)) USING heap;
CREATE TABLE "__grizzle__QtiTraits".binding_lease (deployment text CONSTRAINT deployment__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT binding_lease__pkey PRIMARY KEY (deployment, login, member)) USING heap;
CREATE TABLE "__grizzle__QtiTraits".plan_verdict (mode text CONSTRAINT mode__not_null NOT NULL, statement text CONSTRAINT statement__not_null NOT NULL, verdict text CONSTRAINT verdict__not_null NOT NULL, notes text[] CONSTRAINT notes__not_null NOT NULL, CONSTRAINT plan_verdict__pkey PRIMARY KEY (mode, statement)) USING heap;
CREATE TABLE "__grizzle__QtiTraits".cache_probe (id bool CONSTRAINT id__not_null NOT NULL, n int8 CONSTRAINT n__not_null NOT NULL, CONSTRAINT cache_probe__pkey PRIMARY KEY (id), CONSTRAINT cache_probe__id__check CHECK (id)) USING heap;
ALTER TABLE "__grizzle__QtiTraits".contract_member ADD CONSTRAINT contract_member__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__QtiTraits".contract (id);
ALTER TABLE "__grizzle__QtiTraits".generation ADD CONSTRAINT generation__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__QtiTraits".contract (id);
ALTER TABLE "__grizzle__QtiTraits".migration_history ADD CONSTRAINT migration_history__folder__fkey FOREIGN KEY (folder) REFERENCES "__grizzle__QtiTraits".generation (folder);
ALTER TABLE "__grizzle__QtiTraits".accepted_contract ADD CONSTRAINT accepted_contract__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__QtiTraits".contract (id);
GRANT SELECT (state) ON TABLE "__grizzle__QtiTraits".installation TO "QtiTraits__internals";
GRANT SELECT (advice_mode) ON TABLE "__grizzle__QtiTraits".installation TO "QtiTraits__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__QtiTraits".accepted_contract TO "QtiTraits__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__QtiTraits".contract_member TO "QtiTraits__internals";
GRANT SELECT (login) ON TABLE "__grizzle__QtiTraits".contract_member TO "QtiTraits__internals";
GRANT SELECT (member) ON TABLE "__grizzle__QtiTraits".contract_member TO "QtiTraits__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__QtiTraits".generation TO "QtiTraits__internals";
GRANT SELECT (deployment) ON TABLE "__grizzle__QtiTraits".binding_lease TO "QtiTraits__internals";
GRANT SELECT (login) ON TABLE "__grizzle__QtiTraits".binding_lease TO "QtiTraits__internals";
GRANT SELECT (member) ON TABLE "__grizzle__QtiTraits".binding_lease TO "QtiTraits__internals";
GRANT INSERT (deployment) ON TABLE "__grizzle__QtiTraits".binding_lease TO "QtiTraits__internals";
GRANT INSERT (login) ON TABLE "__grizzle__QtiTraits".binding_lease TO "QtiTraits__internals";
GRANT INSERT (member) ON TABLE "__grizzle__QtiTraits".binding_lease TO "QtiTraits__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
GRANT UPDATE (state) ON TABLE "__grizzle__QtiTraits".installation TO "QtiTraits__internals";
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT SELECT (n) ON TABLE "__grizzle__QtiTraits".cache_probe TO "QtiTraits__internals";
GRANT UPDATE (n) ON TABLE "__grizzle__QtiTraits".cache_probe TO "QtiTraits__internals";
GRANT SELECT (mode) ON TABLE "__grizzle__QtiTraits".plan_verdict TO "QtiTraits__internals";
GRANT SELECT (statement) ON TABLE "__grizzle__QtiTraits".plan_verdict TO "QtiTraits__internals";
GRANT SELECT (verdict) ON TABLE "__grizzle__QtiTraits".plan_verdict TO "QtiTraits__internals";
GRANT SELECT (notes) ON TABLE "__grizzle__QtiTraits".plan_verdict TO "QtiTraits__internals";
GRANT INSERT (mode) ON TABLE "__grizzle__QtiTraits".plan_verdict TO "QtiTraits__internals";
GRANT INSERT (statement) ON TABLE "__grizzle__QtiTraits".plan_verdict TO "QtiTraits__internals";
GRANT INSERT (verdict) ON TABLE "__grizzle__QtiTraits".plan_verdict TO "QtiTraits__internals";
GRANT INSERT (notes) ON TABLE "__grizzle__QtiTraits".plan_verdict TO "QtiTraits__internals";
GRANT UPDATE (verdict) ON TABLE "__grizzle__QtiTraits".plan_verdict TO "QtiTraits__internals";
GRANT UPDATE (notes) ON TABLE "__grizzle__QtiTraits".plan_verdict TO "QtiTraits__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE FUNCTION "__grizzle__QtiTraits".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__QtiTraits".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__QtiTraits".accepted_contract AS g__1, "__grizzle__QtiTraits".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__QtiTraits".fence(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__QtiTraits".fence(bytea) TO "l__QtiTraits__author_app";
ALTER FUNCTION "__grizzle__QtiTraits".fence(bytea) OWNER TO "QtiTraits__internals";
CREATE FUNCTION "__grizzle__QtiTraits".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__QtiTraits".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__QtiTraits".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__QtiTraits".accepted_contract AS g__1, "__grizzle__QtiTraits".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__QtiTraits".lease_binding(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__QtiTraits".lease_binding(text, bytea) TO "l__QtiTraits__author_app";
ALTER FUNCTION "__grizzle__QtiTraits".lease_binding(text, bytea) OWNER TO "QtiTraits__internals";
CREATE FUNCTION "__grizzle__QtiTraits".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN EXISTS (SELECT true FROM "__grizzle__QtiTraits".accepted_contract AS g__1, "__grizzle__QtiTraits".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) THEN E''Behind'' WHEN EXISTS (SELECT true FROM "__grizzle__QtiTraits".generation AS g__1, "__grizzle__QtiTraits".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__QtiTraits".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__QtiTraits".diagnose(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__QtiTraits".diagnose(bytea) TO "l__QtiTraits__author_app";
ALTER FUNCTION "__grizzle__QtiTraits".diagnose(bytea) OWNER TO "QtiTraits__internals";
CREATE FUNCTION "__grizzle__QtiTraits".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__QtiTraits".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__QtiTraits".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__QtiTraits".handshake() TO "l__QtiTraits__author_app";
ALTER FUNCTION "__grizzle__QtiTraits".handshake() OWNER TO "QtiTraits__internals";
CREATE FUNCTION "__grizzle__QtiTraits".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__QtiTraits".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
REVOKE ALL ON FUNCTION "__grizzle__QtiTraits".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__QtiTraits".cache_probe_bump() TO "l__QtiTraits__author_app";
ALTER FUNCTION "__grizzle__QtiTraits".cache_probe_bump() OWNER TO "QtiTraits__internals";
CREATE FUNCTION "__grizzle__QtiTraits".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__QtiTraits".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
REVOKE ALL ON FUNCTION "__grizzle__QtiTraits".record_plan_verdict(text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__QtiTraits".record_plan_verdict(text, text, text, text[]) TO "l__QtiTraits__author_app";
ALTER FUNCTION "__grizzle__QtiTraits".record_plan_verdict(text, text, text, text[]) OWNER TO "QtiTraits__internals";
CREATE FUNCTION "__grizzle__QtiTraits".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tUPDATE "__grizzle__QtiTraits".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__QtiTraits".transition(text, text) FROM PUBLIC;
ALTER FUNCTION "__grizzle__QtiTraits".transition(text, text) OWNER TO "QtiTraits__internals";
GRANT USAGE ON SCHEMA "__grizzle__QtiTraits" TO "l__QtiTraits__author_app";
GRANT SELECT (n) ON TABLE "__grizzle__QtiTraits".cache_probe TO "l__QtiTraits__author_app";
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT "QtiTraits__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__QtiTraits" TO "QtiTraits__internals";
CREATE FUNCTION "__grizzle__QtiTraits".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__QtiTraits".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__QtiTraits".accepted_contract AS g__1, "__grizzle__QtiTraits".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__QtiTraits".fence(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__QtiTraits".fence(bytea) TO "l__QtiTraits__author_app";
ALTER FUNCTION "__grizzle__QtiTraits".fence(bytea) OWNER TO "QtiTraits__internals";
REVOKE CREATE ON SCHEMA "__grizzle__QtiTraits" FROM "QtiTraits__internals";
REVOKE "QtiTraits__internals" FROM CURRENT_USER;
GRANT "QtiTraits__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__QtiTraits" TO "QtiTraits__internals";
CREATE FUNCTION "__grizzle__QtiTraits".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__QtiTraits".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__QtiTraits".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__QtiTraits".accepted_contract AS g__1, "__grizzle__QtiTraits".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__QtiTraits".lease_binding(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__QtiTraits".lease_binding(text, bytea) TO "l__QtiTraits__author_app";
ALTER FUNCTION "__grizzle__QtiTraits".lease_binding(text, bytea) OWNER TO "QtiTraits__internals";
REVOKE CREATE ON SCHEMA "__grizzle__QtiTraits" FROM "QtiTraits__internals";
REVOKE "QtiTraits__internals" FROM CURRENT_USER;
GRANT "QtiTraits__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__QtiTraits" TO "QtiTraits__internals";
CREATE FUNCTION "__grizzle__QtiTraits".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN g__3.c__0 THEN E''Behind'' WHEN g__4.c__0 THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__QtiTraits".installation AS g__0, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__QtiTraits".accepted_contract AS g__1, "__grizzle__QtiTraits".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__3, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__QtiTraits".generation AS g__1, "__grizzle__QtiTraits".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__4';
REVOKE ALL ON FUNCTION "__grizzle__QtiTraits".diagnose(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__QtiTraits".diagnose(bytea) TO "l__QtiTraits__author_app";
ALTER FUNCTION "__grizzle__QtiTraits".diagnose(bytea) OWNER TO "QtiTraits__internals";
REVOKE CREATE ON SCHEMA "__grizzle__QtiTraits" FROM "QtiTraits__internals";
REVOKE "QtiTraits__internals" FROM CURRENT_USER;
GRANT "QtiTraits__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__QtiTraits" TO "QtiTraits__internals";
CREATE FUNCTION "__grizzle__QtiTraits".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__QtiTraits".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__QtiTraits".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__QtiTraits".handshake() TO "l__QtiTraits__author_app";
ALTER FUNCTION "__grizzle__QtiTraits".handshake() OWNER TO "QtiTraits__internals";
REVOKE CREATE ON SCHEMA "__grizzle__QtiTraits" FROM "QtiTraits__internals";
REVOKE "QtiTraits__internals" FROM CURRENT_USER;
GRANT "QtiTraits__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__QtiTraits" TO "QtiTraits__internals";
CREATE FUNCTION "__grizzle__QtiTraits".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__QtiTraits".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
REVOKE ALL ON FUNCTION "__grizzle__QtiTraits".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__QtiTraits".cache_probe_bump() TO "l__QtiTraits__author_app";
ALTER FUNCTION "__grizzle__QtiTraits".cache_probe_bump() OWNER TO "QtiTraits__internals";
REVOKE CREATE ON SCHEMA "__grizzle__QtiTraits" FROM "QtiTraits__internals";
REVOKE "QtiTraits__internals" FROM CURRENT_USER;
GRANT "QtiTraits__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__QtiTraits" TO "QtiTraits__internals";
CREATE FUNCTION "__grizzle__QtiTraits".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__QtiTraits".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
REVOKE ALL ON FUNCTION "__grizzle__QtiTraits".record_plan_verdict(text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__QtiTraits".record_plan_verdict(text, text, text, text[]) TO "l__QtiTraits__author_app";
ALTER FUNCTION "__grizzle__QtiTraits".record_plan_verdict(text, text, text, text[]) OWNER TO "QtiTraits__internals";
REVOKE CREATE ON SCHEMA "__grizzle__QtiTraits" FROM "QtiTraits__internals";
REVOKE "QtiTraits__internals" FROM CURRENT_USER;
CREATE FUNCTION "__grizzle__QtiTraits".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY INVOKER AS E'BEGIN\n\tUPDATE "__grizzle__QtiTraits".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__QtiTraits".transition(text, text) FROM PUBLIC;
CREATE VIEW "__grizzle__QtiTraits".call_gate WITH (security_barrier = true) AS SELECT true FROM "__grizzle__QtiTraits".accepted_contract AS g__0 WHERE false;
GRANT USAGE ON SCHEMA "__grizzle__QtiTraits" TO "l__QtiTraits__author_app";
GRANT SELECT (n) ON TABLE "__grizzle__QtiTraits".cache_probe TO "l__QtiTraits__author_app";
GRANT SELECT ON TABLE "__grizzle__QtiTraits".call_gate TO "l__QtiTraits__author_app";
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
CREATE SCHEMA "Qti";
CREATE SCHEMA "QtiTraits";
CREATE TABLE "Qti"."Package" ("digest" bytea CONSTRAINT "digest__not_null" NOT NULL, "package" bytea CONSTRAINT "package__not_null" NOT NULL, CONSTRAINT "Package__pkey" PRIMARY KEY ("package"), CONSTRAINT "digest__sha256__check" CHECK (pg_catalog.octet_length("digest") = 32), CONSTRAINT "package__sha256__check" CHECK (pg_catalog.octet_length("package") = 32)) USING heap;
ALTER TABLE "Qti"."Package" ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA "Qti" TO "r__QtiTraits__author_app_author";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
GRANT USAGE ON SCHEMA "Qti" TO "w__QtiTraits__author_app_author";
GRANT SELECT ("digest") ON TABLE "Qti"."Package" TO "r__QtiTraits__author_app_author";
GRANT SELECT ("digest") ON TABLE "Qti"."Package" TO "w__QtiTraits__author_app_author";
GRANT SELECT ("package") ON TABLE "Qti"."Package" TO "r__QtiTraits__author_app_author";
GRANT SELECT ("package") ON TABLE "Qti"."Package" TO "w__QtiTraits__author_app_author";
CREATE POLICY "author_app_author__select__policy" ON "Qti"."Package" AS PERMISSIVE FOR SELECT TO "r__QtiTraits__author_app_author" USING (true);
CREATE POLICY "author_app_author__writer_select__policy" ON "Qti"."Package" AS PERMISSIVE FOR SELECT TO "w__QtiTraits__author_app_author" USING (true);
=======
GRANT SELECT ("digest") ON TABLE "Qti"."Package" TO "r__QtiTraits__author_app_author";
GRANT SELECT ("package") ON TABLE "Qti"."Package" TO "r__QtiTraits__author_app_author";
CREATE POLICY "author_app_author__select__policy" ON "Qti"."Package" AS PERMISSIVE FOR SELECT TO "r__QtiTraits__author_app_author" USING (true);
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
GRANT SELECT ("digest") ON TABLE "Qti"."Package" TO "r__QtiTraits__author_app_author";
GRANT SELECT ("package") ON TABLE "Qti"."Package" TO "r__QtiTraits__author_app_author";
CREATE POLICY "author_app_author__select__policy" ON "Qti"."Package" AS PERMISSIVE FOR SELECT TO "r__QtiTraits__author_app_author" USING (true);
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
GRANT SELECT ("digest") ON TABLE "Qti"."Package" TO "r__QtiTraits__author_app_author";
GRANT SELECT ("package") ON TABLE "Qti"."Package" TO "r__QtiTraits__author_app_author";
CREATE POLICY "author_app_author__select__policy" ON "Qti"."Package" AS PERMISSIVE FOR SELECT TO "r__QtiTraits__author_app_author" USING (true);
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
GRANT SELECT ("digest") ON TABLE "Qti"."Package" TO "r__QtiTraits__author_app_author";
GRANT SELECT ("package") ON TABLE "Qti"."Package" TO "r__QtiTraits__author_app_author";
CREATE POLICY "author_app_author__select__policy" ON "Qti"."Package" AS PERMISSIVE FOR SELECT TO "r__QtiTraits__author_app_author" USING (true);
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
