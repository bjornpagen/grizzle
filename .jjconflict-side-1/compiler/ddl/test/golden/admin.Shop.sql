<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE ROLE "l__Shop__web" LOGIN NOINHERIT NOBYPASSRLS;
=======
CREATE ROLE "l__Shop__web" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 4;
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
CREATE ROLE "l__Shop__web" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 4;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CREATE ROLE "l__Shop__web" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 4;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
CREATE ROLE "l__Shop__web" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 4;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ALTER ROLE "l__Shop__web" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__Shop__web" SET TimeZone = 'UTC';
ALTER ROLE "l__Shop__web" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__Shop__web" SET IntervalStyle = 'postgres';
ALTER ROLE "l__Shop__web" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__Shop__web''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__Shop__web'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
CREATE SCHEMA "__grizzle__Shop";
CREATE ROLE "Shop__internals" NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA "__grizzle__Shop" TO "Shop__internals";
CREATE TABLE "__grizzle__Shop".contract (id bytea CONSTRAINT id__not_null NOT NULL, CONSTRAINT contract__pkey PRIMARY KEY (id), CONSTRAINT contract__id__check CHECK (pg_catalog.octet_length(id) = 32)) USING heap;
CREATE TABLE "__grizzle__Shop".contract_member (contract bytea CONSTRAINT contract__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT contract_member__pkey PRIMARY KEY (contract, login), CONSTRAINT contract_member__member__check CHECK (pg_catalog.octet_length(member) = 32)) USING heap;
CREATE TABLE "__grizzle__Shop".generation (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT generation__pkey PRIMARY KEY (ordinal), CONSTRAINT generation__folder__key UNIQUE (folder), CONSTRAINT generation__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Shop".migration_history (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, file text CONSTRAINT file__not_null NOT NULL, digest bytea CONSTRAINT digest__not_null NOT NULL, CONSTRAINT migration_history__pkey PRIMARY KEY (ordinal), CONSTRAINT migration_history__folder__file__key UNIQUE (folder, file), CONSTRAINT migration_history__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Shop".installation (id bool CONSTRAINT id__not_null NOT NULL, state text CONSTRAINT state__not_null NOT NULL, advice_mode text CONSTRAINT advice_mode__not_null NOT NULL, CONSTRAINT installation__pkey PRIMARY KEY (id), CONSTRAINT installation__id__check CHECK (id), CONSTRAINT installation__state__check CHECK (state IN (E'ready', E'migrating')), CONSTRAINT installation__advice_mode__check CHECK (advice_mode IN (E'Off', E'On'))) USING heap;
CREATE TABLE "__grizzle__Shop".accepted_contract (contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT accepted_contract__pkey PRIMARY KEY (contract)) USING heap;
CREATE TABLE "__grizzle__Shop".binding_lease (deployment text CONSTRAINT deployment__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT binding_lease__pkey PRIMARY KEY (deployment, login, member)) USING heap;
CREATE TABLE "__grizzle__Shop".plan_verdict (mode text CONSTRAINT mode__not_null NOT NULL, statement text CONSTRAINT statement__not_null NOT NULL, verdict text CONSTRAINT verdict__not_null NOT NULL, notes text[] CONSTRAINT notes__not_null NOT NULL, CONSTRAINT plan_verdict__pkey PRIMARY KEY (mode, statement)) USING heap;
CREATE TABLE "__grizzle__Shop".cache_probe (id bool CONSTRAINT id__not_null NOT NULL, n int8 CONSTRAINT n__not_null NOT NULL, CONSTRAINT cache_probe__pkey PRIMARY KEY (id), CONSTRAINT cache_probe__id__check CHECK (id)) USING heap;
ALTER TABLE "__grizzle__Shop".contract_member ADD CONSTRAINT contract_member__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Shop".contract (id);
ALTER TABLE "__grizzle__Shop".generation ADD CONSTRAINT generation__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Shop".contract (id);
ALTER TABLE "__grizzle__Shop".migration_history ADD CONSTRAINT migration_history__folder__fkey FOREIGN KEY (folder) REFERENCES "__grizzle__Shop".generation (folder);
ALTER TABLE "__grizzle__Shop".accepted_contract ADD CONSTRAINT accepted_contract__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Shop".contract (id);
GRANT SELECT (state) ON TABLE "__grizzle__Shop".installation TO "Shop__internals";
GRANT SELECT (advice_mode) ON TABLE "__grizzle__Shop".installation TO "Shop__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Shop".accepted_contract TO "Shop__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Shop".contract_member TO "Shop__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Shop".contract_member TO "Shop__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Shop".contract_member TO "Shop__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Shop".generation TO "Shop__internals";
GRANT SELECT (deployment) ON TABLE "__grizzle__Shop".binding_lease TO "Shop__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Shop".binding_lease TO "Shop__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Shop".binding_lease TO "Shop__internals";
GRANT INSERT (deployment) ON TABLE "__grizzle__Shop".binding_lease TO "Shop__internals";
GRANT INSERT (login) ON TABLE "__grizzle__Shop".binding_lease TO "Shop__internals";
GRANT INSERT (member) ON TABLE "__grizzle__Shop".binding_lease TO "Shop__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
GRANT UPDATE (state) ON TABLE "__grizzle__Shop".installation TO "Shop__internals";
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT SELECT (n) ON TABLE "__grizzle__Shop".cache_probe TO "Shop__internals";
GRANT UPDATE (n) ON TABLE "__grizzle__Shop".cache_probe TO "Shop__internals";
GRANT SELECT (mode) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT SELECT (statement) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT SELECT (verdict) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT SELECT (notes) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT INSERT (mode) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT INSERT (statement) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT INSERT (verdict) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT INSERT (notes) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT UPDATE (verdict) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT UPDATE (notes) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE FUNCTION "__grizzle__Shop".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Shop".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Shop".accepted_contract AS g__1, "__grizzle__Shop".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".fence(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".fence(bytea) TO "l__Shop__web";
ALTER FUNCTION "__grizzle__Shop".fence(bytea) OWNER TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__Shop".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Shop".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Shop".accepted_contract AS g__1, "__grizzle__Shop".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".lease_binding(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".lease_binding(text, bytea) TO "l__Shop__web";
ALTER FUNCTION "__grizzle__Shop".lease_binding(text, bytea) OWNER TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN EXISTS (SELECT true FROM "__grizzle__Shop".accepted_contract AS g__1, "__grizzle__Shop".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) THEN E''Behind'' WHEN EXISTS (SELECT true FROM "__grizzle__Shop".generation AS g__1, "__grizzle__Shop".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__Shop".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__Shop".diagnose(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".diagnose(bytea) TO "l__Shop__web";
ALTER FUNCTION "__grizzle__Shop".diagnose(bytea) OWNER TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__Shop".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__Shop".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".handshake() TO "l__Shop__web";
ALTER FUNCTION "__grizzle__Shop".handshake() OWNER TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__Shop".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
REVOKE ALL ON FUNCTION "__grizzle__Shop".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".cache_probe_bump() TO "l__Shop__web";
ALTER FUNCTION "__grizzle__Shop".cache_probe_bump() OWNER TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__Shop".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
REVOKE ALL ON FUNCTION "__grizzle__Shop".record_plan_verdict(text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".record_plan_verdict(text, text, text, text[]) TO "l__Shop__web";
ALTER FUNCTION "__grizzle__Shop".record_plan_verdict(text, text, text, text[]) OWNER TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tUPDATE "__grizzle__Shop".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".transition(text, text) FROM PUBLIC;
ALTER FUNCTION "__grizzle__Shop".transition(text, text) OWNER TO "Shop__internals";
GRANT USAGE ON SCHEMA "__grizzle__Shop" TO "l__Shop__web";
GRANT SELECT (n) ON TABLE "__grizzle__Shop".cache_probe TO "l__Shop__web";
-- statements
lock		LOCK TABLE "__grizzle__Shop".migration_history, "__grizzle__Shop".generation, "__grizzle__Shop".contract, "__grizzle__Shop".contract_member, "__grizzle__Shop".installation, "__grizzle__Shop".accepted_contract, "__grizzle__Shop".binding_lease IN SHARE ROW EXCLUSIVE MODE NOWAIT
revokeConnect		DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''REVOKE CONNECT ON DATABASE %I FROM %I'', pg_catalog.current_database(), E''l__Shop__web''); IF pg_catalog.has_database_privilege(E''l__Shop__web'', pg_catalog.current_database(), ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''the login still holds CONNECT on the database''; END IF; END;'
handshake		SELECT CASE WHEN coalesce(current_setting(E'pg_plan_advice.feedback_warnings', true), E'') = E'' THEN E'Off' ELSE E'On' END AS mode, g__0.recorded AS recorded, current_setting(E'server_version_num')::int4 AS server_version_num, current_setting(E'plan_cache_mode') AS plan_cache_mode, current_setting(E'jit')::bool AS jit, current_setting(E'geqo')::bool AS geqo, current_setting(E'geqo_threshold')::int4 AS geqo_threshold, current_setting(E'join_collapse_limit')::int4 AS join_collapse_limit, current_setting(E'from_collapse_limit')::int4 AS from_collapse_limit, coalesce(current_setting(E'pg_stash_advice.stash_name', true), E'') AS stash FROM "__grizzle__Shop".handshake() AS g__0
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT "Shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Shop".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Shop".accepted_contract AS g__1, "__grizzle__Shop".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".fence(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".fence(bytea) TO "l__Shop__web";
ALTER FUNCTION "__grizzle__Shop".fence(bytea) OWNER TO "Shop__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Shop" FROM "Shop__internals";
REVOKE "Shop__internals" FROM CURRENT_USER;
GRANT "Shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__Shop".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Shop".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Shop".accepted_contract AS g__1, "__grizzle__Shop".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".lease_binding(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".lease_binding(text, bytea) TO "l__Shop__web";
ALTER FUNCTION "__grizzle__Shop".lease_binding(text, bytea) OWNER TO "Shop__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Shop" FROM "Shop__internals";
REVOKE "Shop__internals" FROM CURRENT_USER;
GRANT "Shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN g__3.c__0 THEN E''Behind'' WHEN g__4.c__0 THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__Shop".installation AS g__0, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Shop".accepted_contract AS g__1, "__grizzle__Shop".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__3, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Shop".generation AS g__1, "__grizzle__Shop".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__4';
REVOKE ALL ON FUNCTION "__grizzle__Shop".diagnose(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".diagnose(bytea) TO "l__Shop__web";
ALTER FUNCTION "__grizzle__Shop".diagnose(bytea) OWNER TO "Shop__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Shop" FROM "Shop__internals";
REVOKE "Shop__internals" FROM CURRENT_USER;
GRANT "Shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__Shop".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__Shop".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".handshake() TO "l__Shop__web";
ALTER FUNCTION "__grizzle__Shop".handshake() OWNER TO "Shop__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Shop" FROM "Shop__internals";
REVOKE "Shop__internals" FROM CURRENT_USER;
GRANT "Shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__Shop".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
REVOKE ALL ON FUNCTION "__grizzle__Shop".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".cache_probe_bump() TO "l__Shop__web";
ALTER FUNCTION "__grizzle__Shop".cache_probe_bump() OWNER TO "Shop__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Shop" FROM "Shop__internals";
REVOKE "Shop__internals" FROM CURRENT_USER;
GRANT "Shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__Shop".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
REVOKE ALL ON FUNCTION "__grizzle__Shop".record_plan_verdict(text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".record_plan_verdict(text, text, text, text[]) TO "l__Shop__web";
ALTER FUNCTION "__grizzle__Shop".record_plan_verdict(text, text, text, text[]) OWNER TO "Shop__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Shop" FROM "Shop__internals";
REVOKE "Shop__internals" FROM CURRENT_USER;
CREATE FUNCTION "__grizzle__Shop".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY INVOKER AS E'BEGIN\n\tUPDATE "__grizzle__Shop".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".transition(text, text) FROM PUBLIC;
CREATE VIEW "__grizzle__Shop".call_gate WITH (security_barrier = true) AS SELECT true FROM "__grizzle__Shop".accepted_contract AS g__0 WHERE false;
GRANT USAGE ON SCHEMA "__grizzle__Shop" TO "l__Shop__web";
GRANT SELECT (n) ON TABLE "__grizzle__Shop".cache_probe TO "l__Shop__web";
GRANT SELECT ON TABLE "__grizzle__Shop".call_gate TO "l__Shop__web";
-- statements
lock		LOCK TABLE "__grizzle__Shop".migration_history, "__grizzle__Shop".generation, "__grizzle__Shop".contract, "__grizzle__Shop".contract_member, "__grizzle__Shop".installation, "__grizzle__Shop".accepted_contract, "__grizzle__Shop".binding_lease IN SHARE ROW EXCLUSIVE MODE NOWAIT
revokeConnect		DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''REVOKE CONNECT ON DATABASE %I FROM %I'', pg_catalog.current_database(), E''l__Shop__web''); IF pg_catalog.has_database_privilege(E''l__Shop__web'', pg_catalog.current_database(), ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''the login still holds CONNECT on the database''; END IF; END;'
handshake		SELECT CASE WHEN coalesce(current_setting(E'pg_plan_advice.feedback_warnings', true), E'') = E'' THEN E'Off' ELSE E'On' END AS mode, g__0.recorded AS recorded, current_setting(E'server_version_num')::int4 AS server_version_num, current_setting(E'plan_cache_mode') AS plan_cache_mode, current_setting(E'jit')::bool AS jit, current_setting(E'geqo')::bool AS geqo, current_setting(E'geqo_threshold')::int4 AS geqo_threshold, current_setting(E'join_collapse_limit')::int4 AS join_collapse_limit, current_setting(E'from_collapse_limit')::int4 AS from_collapse_limit, coalesce(current_setting(E'pg_stash_advice.stash_name', true), E'') AS stash, current_setting(E'max_locks_per_transaction')::int4 AS max_locks_per_transaction FROM "__grizzle__Shop".handshake() AS g__0
callGate		LOCK TABLE "__grizzle__Shop".call_gate IN ACCESS SHARE MODE
retirementLock		LOCK TABLE "__grizzle__Shop".accepted_contract, "__grizzle__Shop".binding_lease IN ACCESS EXCLUSIVE MODE NOWAIT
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
cacheProbeRead		SELECT g__0.n FROM "__grizzle__Shop".cache_probe AS g__0
cacheProbeBump		SELECT "__grizzle__Shop".cache_probe_bump()
recordVerdict	text,text,text,text[]	SELECT "__grizzle__Shop".record_plan_verdict($1::text, $2::text, $3::text, $4::text[])
applied		SELECT g__0.folder AS folder, g__0.file AS file, g__0.digest AS digest FROM "__grizzle__Shop".migration_history AS g__0 ORDER BY g__0.ordinal
receipt	int8,text,text,bytea	INSERT INTO "__grizzle__Shop".migration_history AS g__0 (ordinal, folder, file, digest) VALUES ($1, $2, $3, $4)
install	text	WITH q__1 AS (INSERT INTO "__grizzle__Shop".cache_probe AS g__0 (id, n) VALUES (true, 0)) INSERT INTO "__grizzle__Shop".installation AS g__0 (id, state, advice_mode) VALUES (true, E'ready', $1)
fence		SELECT "__grizzle__Shop".transition(E'ready', E'migrating')
rollback		SELECT "__grizzle__Shop".transition(E'migrating', E'ready')
serveFromReady		SELECT "__grizzle__Shop".transition(E'ready', E'ready')
serveRetry		SELECT "__grizzle__Shop".transition(E'migrating', E'ready')
adviceMode	text	UPDATE "__grizzle__Shop".installation AS g__0 SET advice_mode = $1
withdraw		DELETE FROM "__grizzle__Shop".accepted_contract AS g__0
accept	bytea	INSERT INTO "__grizzle__Shop".accepted_contract AS g__0 (contract) VALUES ($1) ON CONFLICT (contract) DO NOTHING
contract	bytea	INSERT INTO "__grizzle__Shop".contract AS g__0 (id) VALUES ($1) ON CONFLICT (id) DO NOTHING
member	bytea,text,bytea	INSERT INTO "__grizzle__Shop".contract_member AS g__0 (contract, login, member) VALUES ($1, $2, $3) ON CONFLICT (contract, login) DO NOTHING
generation	int8,text,bytea	INSERT INTO "__grizzle__Shop".generation AS g__0 (ordinal, folder, contract) VALUES ($1, $2, $3)
live		SELECT g__0.deployment AS deployment, g__0.login AS login, g__0.member AS member FROM "__grizzle__Shop".binding_lease AS g__0 ORDER BY g__0.deployment, g__0.login, g__0.member
drain	text	DELETE FROM "__grizzle__Shop".binding_lease AS g__0 WHERE g__0.deployment = $1
connectGrantable		SELECT pg_catalog.has_database_privilege(pg_catalog.current_database(), E'CONNECT WITH GRANT OPTION') AS g__0
installation		SELECT g__0.state AS state, g__0.advice_mode AS advice_mode FROM "__grizzle__Shop".installation AS g__0
accepted		SELECT g__0.contract AS contract FROM "__grizzle__Shop".accepted_contract AS g__0 ORDER BY g__0.contract
generations		SELECT g__0.contract AS contract, g__0.folder AS folder, g__0.ordinal AS ordinal FROM "__grizzle__Shop".generation AS g__0 ORDER BY g__0.ordinal
members		SELECT g__0.contract AS contract, g__0.login AS login, g__0.member AS member FROM "__grizzle__Shop".contract_member AS g__0 ORDER BY g__0.contract, g__0.login
fixture	A	459e5dc6b2c36d82473a0be742cb67cc97d5d55ec87d2f7a582235e13105ee89	l__Shop__web	9aa07e66ed352e3ecb85f251233820b7ef59046fca56c553dcc2d78b0452ab70
fixture	C	00a39497afdb177c17f80ef7e9d1f8a916fbfa3dcdffef44612ddc236f829f43	l__Shop__web	c610cf339bdcb4c7c28039030f03882594dd30cf858f05d35f22f8c4d74c380f
fixture	D	0af74883a0db713150709b37979e4bedefe66c7f36f664dcd840fed101806add	l__Shop__web	5f5992ef774180413e277d4442d424f5cd710a7777c901ffab64958c8467db9d
fixture	W	0fa2e8cc3b90518b73b14945b06be3ff14ee7e0930a3aff6a6c23baf9040ccae	l__Shop__web	8c0c86703ba50ec470d6f527b4e8eba6817a3654860a004b901941eaf0dddca7
fixture	Q	1c00161731711edb891e0e2dcd85c9d3b3597634e2d3a0f310a0da8d1f2939d4	l__Shop__web	08064fd2b0a8103bdf81371c2f2af23a76f31ecab4988a2518a6a1eb1c7e8e33
fixture	X	0bb3a977b46b19da006c5586cd7faa9cd374285682bd97386eb15c1a6a6be629	l__Shop__other	351ea8e5195357fad0ca8cbde90192bd5fcda1a4a400328dd3b36d2d800c2c4f
vector	empty		e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
vector	multibyte	6c5f5f53686f705f5f77c3a962e29c93,9aa07e66ed352e3ecb85f251233820b7ef59046fca56c553dcc2d78b0452ab70	7e8b4f634ef21e7170baf7c6d8dc6e84b684d2b6f0c4e0cc5cecd2fbe5d85aa1
vector	contract	6c5f5f53686f705f5f6f74686572,c610cf339bdcb4c7c28039030f03882594dd30cf858f05d35f22f8c4d74c380f,6c5f5f53686f705f5f776562,9aa07e66ed352e3ecb85f251233820b7ef59046fca56c553dcc2d78b0452ab70	841ddaced5c3acc25c46c16ca0a4857c7129e363c0175820036214c67b6068fe
