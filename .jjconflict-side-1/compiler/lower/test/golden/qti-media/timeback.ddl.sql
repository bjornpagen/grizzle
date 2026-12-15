CREATE ROLE "r__TimebackLists__timeback_loader_app_loader" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__TimebackLists__timeback_loader_app_loader" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "r__TimebackLists__timeback_reader_app_reader" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__TimebackLists__timeback_reader_app_reader" NOLOGIN NOINHERIT NOBYPASSRLS;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE ROLE "l__TimebackLists__timeback_loader_app" LOGIN NOINHERIT NOBYPASSRLS;
=======
CREATE ROLE "l__TimebackLists__timeback_loader_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 16;
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
CREATE ROLE "l__TimebackLists__timeback_loader_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 16;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CREATE ROLE "l__TimebackLists__timeback_loader_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 16;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
CREATE ROLE "l__TimebackLists__timeback_loader_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 16;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ALTER ROLE "l__TimebackLists__timeback_loader_app" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__TimebackLists__timeback_loader_app" SET TimeZone = 'UTC';
ALTER ROLE "l__TimebackLists__timeback_loader_app" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__TimebackLists__timeback_loader_app" SET IntervalStyle = 'postgres';
ALTER ROLE "l__TimebackLists__timeback_loader_app" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__TimebackLists__timeback_loader_app''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__TimebackLists__timeback_loader_app'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
GRANT "r__TimebackLists__timeback_loader_app_loader" TO "l__TimebackLists__timeback_loader_app" WITH INHERIT FALSE, SET TRUE;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE ROLE "l__TimebackLists__timeback_reader_app" LOGIN NOINHERIT NOBYPASSRLS;
=======
CREATE ROLE "l__TimebackLists__timeback_reader_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 48;
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
CREATE ROLE "l__TimebackLists__timeback_reader_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 48;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CREATE ROLE "l__TimebackLists__timeback_reader_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 48;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
CREATE ROLE "l__TimebackLists__timeback_reader_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 48;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ALTER ROLE "l__TimebackLists__timeback_reader_app" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__TimebackLists__timeback_reader_app" SET TimeZone = 'UTC';
ALTER ROLE "l__TimebackLists__timeback_reader_app" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__TimebackLists__timeback_reader_app" SET IntervalStyle = 'postgres';
ALTER ROLE "l__TimebackLists__timeback_reader_app" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__TimebackLists__timeback_reader_app''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__TimebackLists__timeback_reader_app'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
GRANT "r__TimebackLists__timeback_reader_app_reader" TO "l__TimebackLists__timeback_reader_app" WITH INHERIT FALSE, SET TRUE;
CREATE SCHEMA "__grizzle__TimebackLists";
CREATE ROLE "TimebackLists__internals" NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA "__grizzle__TimebackLists" TO "TimebackLists__internals";
CREATE TABLE "__grizzle__TimebackLists".contract (id bytea CONSTRAINT id__not_null NOT NULL, CONSTRAINT contract__pkey PRIMARY KEY (id), CONSTRAINT contract__id__check CHECK (pg_catalog.octet_length(id) = 32)) USING heap;
CREATE TABLE "__grizzle__TimebackLists".contract_member (contract bytea CONSTRAINT contract__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT contract_member__pkey PRIMARY KEY (contract, login), CONSTRAINT contract_member__member__check CHECK (pg_catalog.octet_length(member) = 32)) USING heap;
CREATE TABLE "__grizzle__TimebackLists".generation (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT generation__pkey PRIMARY KEY (ordinal), CONSTRAINT generation__folder__key UNIQUE (folder), CONSTRAINT generation__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__TimebackLists".migration_history (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, file text CONSTRAINT file__not_null NOT NULL, digest bytea CONSTRAINT digest__not_null NOT NULL, CONSTRAINT migration_history__pkey PRIMARY KEY (ordinal), CONSTRAINT migration_history__folder__file__key UNIQUE (folder, file), CONSTRAINT migration_history__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__TimebackLists".installation (id bool CONSTRAINT id__not_null NOT NULL, state text CONSTRAINT state__not_null NOT NULL, advice_mode text CONSTRAINT advice_mode__not_null NOT NULL, CONSTRAINT installation__pkey PRIMARY KEY (id), CONSTRAINT installation__id__check CHECK (id), CONSTRAINT installation__state__check CHECK (state IN (E'ready', E'migrating')), CONSTRAINT installation__advice_mode__check CHECK (advice_mode IN (E'Off', E'On'))) USING heap;
CREATE TABLE "__grizzle__TimebackLists".accepted_contract (contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT accepted_contract__pkey PRIMARY KEY (contract)) USING heap;
CREATE TABLE "__grizzle__TimebackLists".binding_lease (deployment text CONSTRAINT deployment__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT binding_lease__pkey PRIMARY KEY (deployment, login, member)) USING heap;
CREATE TABLE "__grizzle__TimebackLists".plan_verdict (mode text CONSTRAINT mode__not_null NOT NULL, statement text CONSTRAINT statement__not_null NOT NULL, verdict text CONSTRAINT verdict__not_null NOT NULL, notes text[] CONSTRAINT notes__not_null NOT NULL, CONSTRAINT plan_verdict__pkey PRIMARY KEY (mode, statement)) USING heap;
CREATE TABLE "__grizzle__TimebackLists".cache_probe (id bool CONSTRAINT id__not_null NOT NULL, n int8 CONSTRAINT n__not_null NOT NULL, CONSTRAINT cache_probe__pkey PRIMARY KEY (id), CONSTRAINT cache_probe__id__check CHECK (id)) USING heap;
ALTER TABLE "__grizzle__TimebackLists".contract_member ADD CONSTRAINT contract_member__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__TimebackLists".contract (id);
ALTER TABLE "__grizzle__TimebackLists".generation ADD CONSTRAINT generation__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__TimebackLists".contract (id);
ALTER TABLE "__grizzle__TimebackLists".migration_history ADD CONSTRAINT migration_history__folder__fkey FOREIGN KEY (folder) REFERENCES "__grizzle__TimebackLists".generation (folder);
ALTER TABLE "__grizzle__TimebackLists".accepted_contract ADD CONSTRAINT accepted_contract__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__TimebackLists".contract (id);
GRANT SELECT (state) ON TABLE "__grizzle__TimebackLists".installation TO "TimebackLists__internals";
GRANT SELECT (advice_mode) ON TABLE "__grizzle__TimebackLists".installation TO "TimebackLists__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__TimebackLists".accepted_contract TO "TimebackLists__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__TimebackLists".contract_member TO "TimebackLists__internals";
GRANT SELECT (login) ON TABLE "__grizzle__TimebackLists".contract_member TO "TimebackLists__internals";
GRANT SELECT (member) ON TABLE "__grizzle__TimebackLists".contract_member TO "TimebackLists__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__TimebackLists".generation TO "TimebackLists__internals";
GRANT SELECT (deployment) ON TABLE "__grizzle__TimebackLists".binding_lease TO "TimebackLists__internals";
GRANT SELECT (login) ON TABLE "__grizzle__TimebackLists".binding_lease TO "TimebackLists__internals";
GRANT SELECT (member) ON TABLE "__grizzle__TimebackLists".binding_lease TO "TimebackLists__internals";
GRANT INSERT (deployment) ON TABLE "__grizzle__TimebackLists".binding_lease TO "TimebackLists__internals";
GRANT INSERT (login) ON TABLE "__grizzle__TimebackLists".binding_lease TO "TimebackLists__internals";
GRANT INSERT (member) ON TABLE "__grizzle__TimebackLists".binding_lease TO "TimebackLists__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
GRANT UPDATE (state) ON TABLE "__grizzle__TimebackLists".installation TO "TimebackLists__internals";
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT SELECT (n) ON TABLE "__grizzle__TimebackLists".cache_probe TO "TimebackLists__internals";
GRANT UPDATE (n) ON TABLE "__grizzle__TimebackLists".cache_probe TO "TimebackLists__internals";
GRANT SELECT (mode) ON TABLE "__grizzle__TimebackLists".plan_verdict TO "TimebackLists__internals";
GRANT SELECT (statement) ON TABLE "__grizzle__TimebackLists".plan_verdict TO "TimebackLists__internals";
GRANT SELECT (verdict) ON TABLE "__grizzle__TimebackLists".plan_verdict TO "TimebackLists__internals";
GRANT SELECT (notes) ON TABLE "__grizzle__TimebackLists".plan_verdict TO "TimebackLists__internals";
GRANT INSERT (mode) ON TABLE "__grizzle__TimebackLists".plan_verdict TO "TimebackLists__internals";
GRANT INSERT (statement) ON TABLE "__grizzle__TimebackLists".plan_verdict TO "TimebackLists__internals";
GRANT INSERT (verdict) ON TABLE "__grizzle__TimebackLists".plan_verdict TO "TimebackLists__internals";
GRANT INSERT (notes) ON TABLE "__grizzle__TimebackLists".plan_verdict TO "TimebackLists__internals";
GRANT UPDATE (verdict) ON TABLE "__grizzle__TimebackLists".plan_verdict TO "TimebackLists__internals";
GRANT UPDATE (notes) ON TABLE "__grizzle__TimebackLists".plan_verdict TO "TimebackLists__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE FUNCTION "__grizzle__TimebackLists".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__TimebackLists".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__TimebackLists".accepted_contract AS g__1, "__grizzle__TimebackLists".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
=======
GRANT "TimebackLists__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__TimebackLists" TO "TimebackLists__internals";
CREATE FUNCTION "__grizzle__TimebackLists".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__TimebackLists".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__TimebackLists".accepted_contract AS g__1, "__grizzle__TimebackLists".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
GRANT "TimebackLists__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__TimebackLists" TO "TimebackLists__internals";
CREATE FUNCTION "__grizzle__TimebackLists".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__TimebackLists".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__TimebackLists".accepted_contract AS g__1, "__grizzle__TimebackLists".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
GRANT "TimebackLists__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__TimebackLists" TO "TimebackLists__internals";
CREATE FUNCTION "__grizzle__TimebackLists".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__TimebackLists".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__TimebackLists".accepted_contract AS g__1, "__grizzle__TimebackLists".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
GRANT "TimebackLists__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__TimebackLists" TO "TimebackLists__internals";
CREATE FUNCTION "__grizzle__TimebackLists".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__TimebackLists".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__TimebackLists".accepted_contract AS g__1, "__grizzle__TimebackLists".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE ALL ON FUNCTION "__grizzle__TimebackLists".fence(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".fence(bytea) TO "l__TimebackLists__timeback_loader_app";
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".fence(bytea) TO "l__TimebackLists__timeback_reader_app";
ALTER FUNCTION "__grizzle__TimebackLists".fence(bytea) OWNER TO "TimebackLists__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE FUNCTION "__grizzle__TimebackLists".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__TimebackLists".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__TimebackLists".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__TimebackLists".accepted_contract AS g__1, "__grizzle__TimebackLists".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__TimebackLists" FROM "TimebackLists__internals";
REVOKE "TimebackLists__internals" FROM CURRENT_USER;
GRANT "TimebackLists__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__TimebackLists" TO "TimebackLists__internals";
CREATE FUNCTION "__grizzle__TimebackLists".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__TimebackLists".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__TimebackLists".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__TimebackLists".accepted_contract AS g__1, "__grizzle__TimebackLists".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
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
REVOKE ALL ON FUNCTION "__grizzle__TimebackLists".lease_binding(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".lease_binding(text, bytea) TO "l__TimebackLists__timeback_loader_app";
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".lease_binding(text, bytea) TO "l__TimebackLists__timeback_reader_app";
ALTER FUNCTION "__grizzle__TimebackLists".lease_binding(text, bytea) OWNER TO "TimebackLists__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE FUNCTION "__grizzle__TimebackLists".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN EXISTS (SELECT true FROM "__grizzle__TimebackLists".accepted_contract AS g__1, "__grizzle__TimebackLists".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) THEN E''Behind'' WHEN EXISTS (SELECT true FROM "__grizzle__TimebackLists".generation AS g__1, "__grizzle__TimebackLists".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__TimebackLists".installation AS g__0';
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__TimebackLists" FROM "TimebackLists__internals";
REVOKE "TimebackLists__internals" FROM CURRENT_USER;
GRANT "TimebackLists__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__TimebackLists" TO "TimebackLists__internals";
CREATE FUNCTION "__grizzle__TimebackLists".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN g__3.c__0 THEN E''Behind'' WHEN g__4.c__0 THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__TimebackLists".installation AS g__0, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__TimebackLists".accepted_contract AS g__1, "__grizzle__TimebackLists".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__3, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__TimebackLists".generation AS g__1, "__grizzle__TimebackLists".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__4';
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
REVOKE ALL ON FUNCTION "__grizzle__TimebackLists".diagnose(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".diagnose(bytea) TO "l__TimebackLists__timeback_loader_app";
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".diagnose(bytea) TO "l__TimebackLists__timeback_reader_app";
ALTER FUNCTION "__grizzle__TimebackLists".diagnose(bytea) OWNER TO "TimebackLists__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE FUNCTION "__grizzle__TimebackLists".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__TimebackLists".installation AS g__0';
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__TimebackLists" FROM "TimebackLists__internals";
REVOKE "TimebackLists__internals" FROM CURRENT_USER;
GRANT "TimebackLists__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__TimebackLists" TO "TimebackLists__internals";
CREATE FUNCTION "__grizzle__TimebackLists".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__TimebackLists".installation AS g__0';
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
REVOKE ALL ON FUNCTION "__grizzle__TimebackLists".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".handshake() TO "l__TimebackLists__timeback_loader_app";
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".handshake() TO "l__TimebackLists__timeback_reader_app";
ALTER FUNCTION "__grizzle__TimebackLists".handshake() OWNER TO "TimebackLists__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE FUNCTION "__grizzle__TimebackLists".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__TimebackLists".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__TimebackLists" FROM "TimebackLists__internals";
REVOKE "TimebackLists__internals" FROM CURRENT_USER;
GRANT "TimebackLists__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__TimebackLists" TO "TimebackLists__internals";
CREATE FUNCTION "__grizzle__TimebackLists".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__TimebackLists".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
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
REVOKE ALL ON FUNCTION "__grizzle__TimebackLists".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".cache_probe_bump() TO "l__TimebackLists__timeback_loader_app";
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".cache_probe_bump() TO "l__TimebackLists__timeback_reader_app";
ALTER FUNCTION "__grizzle__TimebackLists".cache_probe_bump() OWNER TO "TimebackLists__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE FUNCTION "__grizzle__TimebackLists".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__TimebackLists".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__TimebackLists" FROM "TimebackLists__internals";
REVOKE "TimebackLists__internals" FROM CURRENT_USER;
GRANT "TimebackLists__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__TimebackLists" TO "TimebackLists__internals";
CREATE FUNCTION "__grizzle__TimebackLists".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__TimebackLists".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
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
REVOKE ALL ON FUNCTION "__grizzle__TimebackLists".record_plan_verdict(text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".record_plan_verdict(text, text, text, text[]) TO "l__TimebackLists__timeback_loader_app";
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".record_plan_verdict(text, text, text, text[]) TO "l__TimebackLists__timeback_reader_app";
ALTER FUNCTION "__grizzle__TimebackLists".record_plan_verdict(text, text, text, text[]) OWNER TO "TimebackLists__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE FUNCTION "__grizzle__TimebackLists".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tUPDATE "__grizzle__TimebackLists".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__TimebackLists".transition(text, text) FROM PUBLIC;
ALTER FUNCTION "__grizzle__TimebackLists".transition(text, text) OWNER TO "TimebackLists__internals";
GRANT USAGE ON SCHEMA "__grizzle__TimebackLists" TO "l__TimebackLists__timeback_loader_app";
GRANT SELECT (n) ON TABLE "__grizzle__TimebackLists".cache_probe TO "l__TimebackLists__timeback_loader_app";
GRANT USAGE ON SCHEMA "__grizzle__TimebackLists" TO "l__TimebackLists__timeback_reader_app";
GRANT SELECT (n) ON TABLE "__grizzle__TimebackLists".cache_probe TO "l__TimebackLists__timeback_reader_app";
CREATE SCHEMA "TimebackLists";
CREATE TABLE "TimebackLists"."ModulePath" ("configDigest" bytea CONSTRAINT "configDigest__not_null" NOT NULL, "module" text CONSTRAINT "module__not_null" NOT NULL, "path" text CONSTRAINT "path__not_null" NOT NULL, CONSTRAINT "ModulePath__pkey" PRIMARY KEY ("configDigest", "module"), CONSTRAINT "configDigest__sha256__check" CHECK (pg_catalog.octet_length("configDigest") = 32), CONSTRAINT "module__bytes__check" CHECK (pg_catalog.octet_length("module") <= 256), CONSTRAINT "module__nfc__check" CHECK ("module" IS NFC NORMALIZED), CONSTRAINT "path__bytes__check" CHECK (pg_catalog.octet_length("path") <= 2048), CONSTRAINT "path__nfc__check" CHECK ("path" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "TimebackLists"."MediaFile" ("extension" text CONSTRAINT "extension__not_null" NOT NULL, "mediaDigest" bytea CONSTRAINT "mediaDigest__not_null" NOT NULL, CONSTRAINT "MediaFile__pkey" PRIMARY KEY ("mediaDigest"), CONSTRAINT "extension__bytes__check" CHECK (pg_catalog.octet_length("extension") <= 16), CONSTRAINT "extension__nfc__check" CHECK ("extension" IS NFC NORMALIZED), CONSTRAINT "extension__pattern__check" CHECK ("extension" ~ E'^[\\u0030-\\u0039\\u0061-\\u007A]+$'), CONSTRAINT "mediaDigest__sha256__check" CHECK (pg_catalog.octet_length("mediaDigest") = 32)) USING heap;
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__TimebackLists" FROM "TimebackLists__internals";
REVOKE "TimebackLists__internals" FROM CURRENT_USER;
CREATE FUNCTION "__grizzle__TimebackLists".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY INVOKER AS E'BEGIN\n\tUPDATE "__grizzle__TimebackLists".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__TimebackLists".transition(text, text) FROM PUBLIC;
CREATE VIEW "__grizzle__TimebackLists".call_gate WITH (security_barrier = true) AS SELECT true FROM "__grizzle__TimebackLists".accepted_contract AS g__0 WHERE false;
GRANT USAGE ON SCHEMA "__grizzle__TimebackLists" TO "l__TimebackLists__timeback_loader_app";
GRANT SELECT (n) ON TABLE "__grizzle__TimebackLists".cache_probe TO "l__TimebackLists__timeback_loader_app";
GRANT SELECT ON TABLE "__grizzle__TimebackLists".call_gate TO "l__TimebackLists__timeback_loader_app";
GRANT USAGE ON SCHEMA "__grizzle__TimebackLists" TO "l__TimebackLists__timeback_reader_app";
GRANT SELECT (n) ON TABLE "__grizzle__TimebackLists".cache_probe TO "l__TimebackLists__timeback_reader_app";
GRANT SELECT ON TABLE "__grizzle__TimebackLists".call_gate TO "l__TimebackLists__timeback_reader_app";
CREATE SCHEMA "TimebackLists";
CREATE TABLE "TimebackLists"."ModulePath" ("configDigest" bytea CONSTRAINT "configDigest__not_null" NOT NULL, "module" text CONSTRAINT "module__not_null" NOT NULL, "path" text CONSTRAINT "path__not_null" NOT NULL, CONSTRAINT "ModulePath__pkey" PRIMARY KEY ("configDigest", "module"), CONSTRAINT "configDigest__sha256__check" CHECK (pg_catalog.octet_length("configDigest") = 32), CONSTRAINT "module__bytes__check" CHECK (pg_catalog.octet_length("module") <= 256), CONSTRAINT "module__nfc__check" CHECK ("module" IS NFC NORMALIZED), CONSTRAINT "path__bytes__check" CHECK (pg_catalog.octet_length("path") <= 2048), CONSTRAINT "path__nfc__check" CHECK ("path" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "TimebackLists"."MediaFile" ("extension" text CONSTRAINT "extension__not_null" NOT NULL, "mediaDigest" bytea CONSTRAINT "mediaDigest__not_null" NOT NULL, CONSTRAINT "MediaFile__pkey" PRIMARY KEY ("mediaDigest"), CONSTRAINT "extension__bytes__check" CHECK (pg_catalog.octet_length("extension") <= 16), CONSTRAINT "extension__pattern__check" CHECK ("extension" ~ E'^[\\u0030-\\u0039\\u0061-\\u007A]+$'), CONSTRAINT "mediaDigest__sha256__check" CHECK (pg_catalog.octet_length("mediaDigest") = 32)) USING heap;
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
ALTER TABLE "TimebackLists"."ModulePath" ADD CONSTRAINT "TimebackStored_in_ModulePath_112" FOREIGN KEY ("configDigest") REFERENCES "TimebackLists"."MediaFile" ("mediaDigest");
ALTER TABLE "TimebackLists"."MediaFile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TimebackLists"."ModulePath" ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA "TimebackLists" TO "r__TimebackLists__timeback_loader_app_loader";
GRANT USAGE ON SCHEMA "TimebackLists" TO "w__TimebackLists__timeback_loader_app_loader";
GRANT USAGE ON SCHEMA "TimebackLists" TO "r__TimebackLists__timeback_reader_app_reader";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
GRANT USAGE ON SCHEMA "TimebackLists" TO "w__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("extension") ON TABLE "TimebackLists"."MediaFile" TO "r__TimebackLists__timeback_loader_app_loader";
GRANT SELECT ("extension") ON TABLE "TimebackLists"."MediaFile" TO "w__TimebackLists__timeback_loader_app_loader";
GRANT SELECT ("mediaDigest") ON TABLE "TimebackLists"."MediaFile" TO "r__TimebackLists__timeback_loader_app_loader";
GRANT SELECT ("mediaDigest") ON TABLE "TimebackLists"."MediaFile" TO "w__TimebackLists__timeback_loader_app_loader";
CREATE POLICY "timeback_loader_app_loader__select__policy" ON "TimebackLists"."MediaFile" AS PERMISSIVE FOR SELECT TO "r__TimebackLists__timeback_loader_app_loader" USING (true);
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT SELECT ("extension") ON TABLE "TimebackLists"."MediaFile" TO "r__TimebackLists__timeback_loader_app_loader";
GRANT SELECT ("mediaDigest") ON TABLE "TimebackLists"."MediaFile" TO "r__TimebackLists__timeback_loader_app_loader";
CREATE POLICY "timeback_loader_app_loader__select__policy" ON "TimebackLists"."MediaFile" AS PERMISSIVE FOR SELECT TO "r__TimebackLists__timeback_loader_app_loader" USING (true);
GRANT SELECT ("extension") ON TABLE "TimebackLists"."MediaFile" TO "w__TimebackLists__timeback_loader_app_loader";
GRANT SELECT ("mediaDigest") ON TABLE "TimebackLists"."MediaFile" TO "w__TimebackLists__timeback_loader_app_loader";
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
CREATE POLICY "timeback_loader_app_loader__writer_select__policy" ON "TimebackLists"."MediaFile" AS PERMISSIVE FOR SELECT TO "w__TimebackLists__timeback_loader_app_loader" USING (true);
GRANT INSERT ("extension") ON TABLE "TimebackLists"."MediaFile" TO "w__TimebackLists__timeback_loader_app_loader";
GRANT INSERT ("mediaDigest") ON TABLE "TimebackLists"."MediaFile" TO "w__TimebackLists__timeback_loader_app_loader";
CREATE POLICY "timeback_loader_app_loader__insert__policy" ON "TimebackLists"."MediaFile" AS PERMISSIVE FOR INSERT TO "w__TimebackLists__timeback_loader_app_loader" WITH CHECK (true);
GRANT SELECT ("configDigest") ON TABLE "TimebackLists"."ModulePath" TO "r__TimebackLists__timeback_loader_app_loader";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
GRANT SELECT ("configDigest") ON TABLE "TimebackLists"."ModulePath" TO "w__TimebackLists__timeback_loader_app_loader";
GRANT SELECT ("module") ON TABLE "TimebackLists"."ModulePath" TO "r__TimebackLists__timeback_loader_app_loader";
GRANT SELECT ("module") ON TABLE "TimebackLists"."ModulePath" TO "w__TimebackLists__timeback_loader_app_loader";
GRANT SELECT ("path") ON TABLE "TimebackLists"."ModulePath" TO "r__TimebackLists__timeback_loader_app_loader";
GRANT SELECT ("path") ON TABLE "TimebackLists"."ModulePath" TO "w__TimebackLists__timeback_loader_app_loader";
CREATE POLICY "timeback_loader_app_loader__select__policy" ON "TimebackLists"."ModulePath" AS PERMISSIVE FOR SELECT TO "r__TimebackLists__timeback_loader_app_loader" USING (true);
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT SELECT ("module") ON TABLE "TimebackLists"."ModulePath" TO "r__TimebackLists__timeback_loader_app_loader";
GRANT SELECT ("path") ON TABLE "TimebackLists"."ModulePath" TO "r__TimebackLists__timeback_loader_app_loader";
CREATE POLICY "timeback_loader_app_loader__select__policy" ON "TimebackLists"."ModulePath" AS PERMISSIVE FOR SELECT TO "r__TimebackLists__timeback_loader_app_loader" USING (true);
GRANT SELECT ("configDigest") ON TABLE "TimebackLists"."ModulePath" TO "w__TimebackLists__timeback_loader_app_loader";
GRANT SELECT ("module") ON TABLE "TimebackLists"."ModulePath" TO "w__TimebackLists__timeback_loader_app_loader";
GRANT SELECT ("path") ON TABLE "TimebackLists"."ModulePath" TO "w__TimebackLists__timeback_loader_app_loader";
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
CREATE POLICY "timeback_loader_app_loader__writer_select__policy" ON "TimebackLists"."ModulePath" AS PERMISSIVE FOR SELECT TO "w__TimebackLists__timeback_loader_app_loader" USING (true);
GRANT INSERT ("configDigest") ON TABLE "TimebackLists"."ModulePath" TO "w__TimebackLists__timeback_loader_app_loader";
GRANT INSERT ("module") ON TABLE "TimebackLists"."ModulePath" TO "w__TimebackLists__timeback_loader_app_loader";
GRANT INSERT ("path") ON TABLE "TimebackLists"."ModulePath" TO "w__TimebackLists__timeback_loader_app_loader";
CREATE POLICY "timeback_loader_app_loader__insert__policy" ON "TimebackLists"."ModulePath" AS PERMISSIVE FOR INSERT TO "w__TimebackLists__timeback_loader_app_loader" WITH CHECK (true);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
GRANT SELECT ("extension") ON TABLE "TimebackLists"."MediaFile" TO "r__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("extension") ON TABLE "TimebackLists"."MediaFile" TO "w__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("mediaDigest") ON TABLE "TimebackLists"."MediaFile" TO "r__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("mediaDigest") ON TABLE "TimebackLists"."MediaFile" TO "w__TimebackLists__timeback_reader_app_reader";
CREATE POLICY "timeback_reader_app_reader__select__policy" ON "TimebackLists"."MediaFile" AS PERMISSIVE FOR SELECT TO "r__TimebackLists__timeback_reader_app_reader" USING (true);
CREATE POLICY "timeback_reader_app_reader__writer_select__policy" ON "TimebackLists"."MediaFile" AS PERMISSIVE FOR SELECT TO "w__TimebackLists__timeback_reader_app_reader" USING (true);
GRANT SELECT ("configDigest") ON TABLE "TimebackLists"."ModulePath" TO "r__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("configDigest") ON TABLE "TimebackLists"."ModulePath" TO "w__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("module") ON TABLE "TimebackLists"."ModulePath" TO "r__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("module") ON TABLE "TimebackLists"."ModulePath" TO "w__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("path") ON TABLE "TimebackLists"."ModulePath" TO "r__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("path") ON TABLE "TimebackLists"."ModulePath" TO "w__TimebackLists__timeback_reader_app_reader";
CREATE POLICY "timeback_reader_app_reader__select__policy" ON "TimebackLists"."ModulePath" AS PERMISSIVE FOR SELECT TO "r__TimebackLists__timeback_reader_app_reader" USING (true);
CREATE POLICY "timeback_reader_app_reader__writer_select__policy" ON "TimebackLists"."ModulePath" AS PERMISSIVE FOR SELECT TO "w__TimebackLists__timeback_reader_app_reader" USING (true);
GRANT USAGE ON SCHEMA "__grizzle__TimebackLists" TO "r__TimebackLists__timeback_loader_app_loader";
CREATE FUNCTION "__grizzle__TimebackLists".w__7sy5mejxfptlfce6gesclbo5v2cn3p42amxcyrqfpqryp45pmx4a(p__1 text[], p__2 bytea[], p__3 bytea[], p__4 text[], p__5 text[]) RETURNS xid8 LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__constraint text;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__3), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__3) <> cardinality(p__3) OR EXISTS (SELECT FROM pg_catalog.unnest(p__3) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__4), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__4) <> cardinality(p__3) OR EXISTS (SELECT FROM pg_catalog.unnest(p__4) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__5), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__5) <> cardinality(p__3) OR EXISTS (SELECT FROM pg_catalog.unnest(p__5) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0)'';\n\tINSERT INTO "TimebackLists"."MediaFile" AS g__1 ("extension", "mediaDigest") SELECT g__0."extension" AS "extension", g__0."mediaDigest" AS "mediaDigest" FROM unnest($1, $2) AS g__0("extension", "mediaDigest") ORDER BY g__0."mediaDigest" ON CONFLICT ("mediaDigest") DO NOTHING;\n\tBEGIN\n\t\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0)'';\n\t\tINSERT INTO "TimebackLists"."ModulePath" AS g__1 ("configDigest", "module", "path") SELECT g__0."configDigest" AS "configDigest", g__0."module" AS "module", g__0."path" AS "path" FROM unnest($3, $4, $5) AS g__0("configDigest", "module", "path") ORDER BY g__0."configDigest", g__0."module" ON CONFLICT ("configDigest", "module") DO NOTHING;\n\tEXCEPTION WHEN foreign_key_violation THEN\n\t\tGET STACKED DIAGNOSTICS __constraint = CONSTRAINT_NAME;\n\t\tIF __constraint = E''TimebackStored_in_ModulePath_112'' THEN\n\t\t\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0 g__1) NO_GATHER(g__0) INDEX_SCAN(g__1 "TimebackLists"."MediaFile__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1)'';\n\t\t\tSELECT coalesce(array_agg(DISTINCT ROW(__v."configDigest", __v."module")::text ORDER BY ROW(__v."configDigest", __v."module")::text), ''{}'') INTO __keys FROM (SELECT g__0."configDigest" AS "configDigest", g__0."module" AS "module" FROM unnest($3, $4, $5) AS g__0("configDigest", "module", "path") WHERE NOT EXISTS (SELECT 1 FROM "TimebackLists"."MediaFile" AS g__1 WHERE g__1."mediaDigest" = g__0."configDigest")) AS __v;\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''23503'', CONSTRAINT = E''TimebackStored_in_ModulePath_112'', MESSAGE = E''TimebackStored_in_ModulePath_112'', DETAIL = __keys::text;\n\t\tEND IF;\n\t\tRAISE;\n\tEND;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0 g__1) NO_GATHER(g__0) INDEX_SCAN(g__1 "TimebackLists"."MediaFile__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1) SEMIJOIN_NON_UNIQUE(g__1)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."mediaDigest")::text ORDER BY ROW(__v."mediaDigest")::text), ''{}'') INTO __keys FROM (SELECT g__0."mediaDigest" AS "mediaDigest" FROM unnest($1, $2) AS g__0("extension", "mediaDigest") WHERE EXISTS (SELECT 1 FROM "TimebackLists"."MediaFile" AS g__1 WHERE g__1."mediaDigest" = g__0."mediaDigest" AND g__1."extension" <> g__0."extension")) AS __v;\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''MediaFile__pkey'', MESSAGE = E''MediaFile__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0 g__1) NO_GATHER(g__0) INDEX_SCAN(g__1 "TimebackLists"."ModulePath__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1) SEMIJOIN_NON_UNIQUE(g__1)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."configDigest", __v."module")::text ORDER BY ROW(__v."configDigest", __v."module")::text), ''{}'') INTO __keys FROM (SELECT g__0."configDigest" AS "configDigest", g__0."module" AS "module" FROM unnest($3, $4, $5) AS g__0("configDigest", "module", "path") WHERE EXISTS (SELECT 1 FROM "TimebackLists"."ModulePath" AS g__1 WHERE g__1."configDigest" = g__0."configDigest" AND g__1."module" = g__0."module" AND g__1."path" <> g__0."path")) AS __v;\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''ModulePath__pkey'', MESSAGE = E''ModulePath__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\tRETURN pg_catalog.pg_current_xact_id();\nEND';
REVOKE ALL ON FUNCTION "__grizzle__TimebackLists".w__7sy5mejxfptlfce6gesclbo5v2cn3p42amxcyrqfpqryp45pmx4a(text[], bytea[], bytea[], text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".w__7sy5mejxfptlfce6gesclbo5v2cn3p42amxcyrqfpqryp45pmx4a(text[], bytea[], bytea[], text[], text[]) TO "r__TimebackLists__timeback_loader_app_loader";
ALTER FUNCTION "__grizzle__TimebackLists".w__7sy5mejxfptlfce6gesclbo5v2cn3p42amxcyrqfpqryp45pmx4a(text[], bytea[], bytea[], text[], text[]) OWNER TO "w__TimebackLists__timeback_loader_app_loader";
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT SELECT ("configDigest") ON TABLE "TimebackLists"."ModulePath" TO "r__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("module") ON TABLE "TimebackLists"."ModulePath" TO "r__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("path") ON TABLE "TimebackLists"."ModulePath" TO "r__TimebackLists__timeback_reader_app_reader";
CREATE POLICY "timeback_reader_app_reader__select__policy" ON "TimebackLists"."ModulePath" AS PERMISSIVE FOR SELECT TO "r__TimebackLists__timeback_reader_app_reader" USING (true);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
GRANT USAGE ON SCHEMA "__grizzle__TimebackLists" TO "r__TimebackLists__timeback_loader_app_loader";
GRANT "w__TimebackLists__timeback_loader_app_loader" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__TimebackLists" TO "w__TimebackLists__timeback_loader_app_loader";
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
CREATE FUNCTION "__grizzle__TimebackLists".w__i6kj5a2wl7l6ofnayv5s3r5eaz7gd4wkpjdx7jh74mxcjyiiuieq(p__1 text[], p__2 bytea[], p__3 bytea[], p__4 text[], p__5 text[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__constraint text;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__3), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__3) <> cardinality(p__3) OR EXISTS (SELECT FROM pg_catalog.unnest(p__3) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__4), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__4) <> cardinality(p__3) OR EXISTS (SELECT FROM pg_catalog.unnest(p__4) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__5), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__5) <> cardinality(p__3) OR EXISTS (SELECT FROM pg_catalog.unnest(p__5) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0)'';\n\tINSERT INTO "TimebackLists"."MediaFile" AS g__1 ("extension", "mediaDigest") SELECT g__0."extension" AS "extension", g__0."mediaDigest" AS "mediaDigest" FROM unnest($1, $2) AS g__0("extension", "mediaDigest") ORDER BY g__0."mediaDigest" ON CONFLICT ("mediaDigest") DO NOTHING;\n\tBEGIN\n\t\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0)'';\n\t\tINSERT INTO "TimebackLists"."ModulePath" AS g__1 ("configDigest", "module", "path") SELECT g__0."configDigest" AS "configDigest", g__0."module" AS "module", g__0."path" AS "path" FROM unnest($3, $4, $5) AS g__0("configDigest", "module", "path") ORDER BY g__0."configDigest", g__0."module" ON CONFLICT ("configDigest", "module") DO NOTHING;\n\tEXCEPTION WHEN foreign_key_violation THEN\n\t\tGET STACKED DIAGNOSTICS __constraint = CONSTRAINT_NAME;\n\t\tIF __constraint = E''TimebackStored_in_ModulePath_112'' THEN\n\t\t\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0 g__1) NO_GATHER(g__0) INDEX_SCAN(g__1 "TimebackLists"."MediaFile__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1)'';\n\t\t\tSELECT coalesce(array_agg(DISTINCT ROW(__v."configDigest", __v."module")::text ORDER BY ROW(__v."configDigest", __v."module")::text), ''{}'') INTO __keys FROM (SELECT g__0."configDigest" AS "configDigest", g__0."module" AS "module" FROM unnest($3, $4, $5) AS g__0("configDigest", "module", "path") WHERE NOT EXISTS (SELECT 1 FROM "TimebackLists"."MediaFile" AS g__1 WHERE g__1."mediaDigest" = g__0."configDigest")) AS __v;\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''23503'', CONSTRAINT = E''TimebackStored_in_ModulePath_112'', MESSAGE = E''TimebackStored_in_ModulePath_112'', DETAIL = __keys::text;\n\t\tEND IF;\n\t\tRAISE;\n\tEND;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0 g__1) NO_GATHER(g__0) INDEX_SCAN(g__1 "TimebackLists"."MediaFile__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."mediaDigest")::text ORDER BY ROW(__v."mediaDigest")::text), ''{}'') INTO __keys FROM (SELECT g__0."mediaDigest" AS "mediaDigest" FROM unnest($1, $2) AS g__0("extension", "mediaDigest") JOIN "TimebackLists"."MediaFile" AS g__1 ON g__1."mediaDigest" = g__0."mediaDigest" AND g__1."extension" <> g__0."extension") AS __v;\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''MediaFile__pkey'', MESSAGE = E''MediaFile__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0 g__1) NO_GATHER(g__0) INDEX_SCAN(g__1 "TimebackLists"."ModulePath__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."configDigest", __v."module")::text ORDER BY ROW(__v."configDigest", __v."module")::text), ''{}'') INTO __keys FROM (SELECT g__0."configDigest" AS "configDigest", g__0."module" AS "module" FROM unnest($3, $4, $5) AS g__0("configDigest", "module", "path") JOIN "TimebackLists"."ModulePath" AS g__1 ON g__1."configDigest" = g__0."configDigest" AND g__1."module" = g__0."module" AND g__1."path" <> g__0."path") AS __v;\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''ModulePath__pkey'', MESSAGE = E''ModulePath__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__TimebackLists".w__i6kj5a2wl7l6ofnayv5s3r5eaz7gd4wkpjdx7jh74mxcjyiiuieq(text[], bytea[], bytea[], text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".w__i6kj5a2wl7l6ofnayv5s3r5eaz7gd4wkpjdx7jh74mxcjyiiuieq(text[], bytea[], bytea[], text[], text[]) TO "r__TimebackLists__timeback_loader_app_loader";
ALTER FUNCTION "__grizzle__TimebackLists".w__i6kj5a2wl7l6ofnayv5s3r5eaz7gd4wkpjdx7jh74mxcjyiiuieq(text[], bytea[], bytea[], text[], text[]) OWNER TO "w__TimebackLists__timeback_loader_app_loader";
REVOKE CREATE ON SCHEMA "__grizzle__TimebackLists" FROM "w__TimebackLists__timeback_loader_app_loader";
REVOKE "w__TimebackLists__timeback_loader_app_loader" FROM CURRENT_USER;
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
CREATE FUNCTION "__grizzle__TimebackLists".w__svg3mnxjphaeuxogg63n3ffud7qgy3pawvv5zm2sno254avikoja(p__1 text[], p__2 bytea[], p__3 bytea[], p__4 text[], p__5 text[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__constraint text;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__3), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__3) <> cardinality(p__3) OR EXISTS (SELECT FROM pg_catalog.unnest(p__3) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__4), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__4) <> cardinality(p__3) OR EXISTS (SELECT FROM pg_catalog.unnest(p__4) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__5), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__5) <> cardinality(p__3) OR EXISTS (SELECT FROM pg_catalog.unnest(p__5) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "TimebackLists"."MediaFile" AS g__1 ("extension", "mediaDigest") SELECT * FROM (SELECT g__0."extension" AS "extension", g__0."mediaDigest" AS "mediaDigest" FROM unnest($1, $2) AS g__0("extension", "mediaDigest") ORDER BY g__0."mediaDigest" OFFSET 0) AS q__2 ON CONFLICT ("mediaDigest") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tBEGIN\n\t\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\t\tINSERT INTO "TimebackLists"."ModulePath" AS g__1 ("configDigest", "module", "path") SELECT * FROM (SELECT g__0."configDigest" AS "configDigest", g__0."module" AS "module", g__0."path" AS "path" FROM unnest($3, $4, $5) AS g__0("configDigest", "module", "path") ORDER BY g__0."configDigest", g__0."module" OFFSET 0) AS q__2 ON CONFLICT ("configDigest", "module") DO NOTHING;\n\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\tEXCEPTION WHEN foreign_key_violation THEN\n\t\tGET STACKED DIAGNOSTICS __constraint = CONSTRAINT_NAME;\n\t\tIF __constraint = E''TimebackStored_in_ModulePath_112'' THEN\n\t\t\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "TimebackLists"."MediaFile__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\t\t\tSELECT coalesce(array_agg(DISTINCT ROW(__v."configDigest", __v."module")::text ORDER BY ROW(__v."configDigest", __v."module")::text), ''{}'') INTO __keys FROM (SELECT g__0."configDigest" AS "configDigest", g__0."module" AS "module" FROM unnest($3, $4, $5) AS g__0("configDigest", "module", "path") WHERE NOT EXISTS (SELECT 1 FROM "TimebackLists"."MediaFile" AS g__1 WHERE g__1."mediaDigest" = g__0."configDigest") OFFSET 0) AS __v;\n\t\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''23503'', CONSTRAINT = E''TimebackStored_in_ModulePath_112'', MESSAGE = E''TimebackStored_in_ModulePath_112'', DETAIL = __keys::text;\n\t\tEND IF;\n\t\tRAISE;\n\tEND;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "TimebackLists"."MediaFile__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."mediaDigest")::text ORDER BY ROW(__v."mediaDigest")::text), ''{}'') INTO __keys FROM (SELECT g__0."mediaDigest" AS "mediaDigest" FROM unnest($1, $2) AS g__0("extension", "mediaDigest") JOIN "TimebackLists"."MediaFile" AS g__1 ON g__1."mediaDigest" = g__0."mediaDigest" AND g__1."extension" <> g__0."extension" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''MediaFile__pkey'', MESSAGE = E''MediaFile__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "TimebackLists"."ModulePath__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."configDigest", __v."module")::text ORDER BY ROW(__v."configDigest", __v."module")::text), ''{}'') INTO __keys FROM (SELECT g__0."configDigest" AS "configDigest", g__0."module" AS "module" FROM unnest($3, $4, $5) AS g__0("configDigest", "module", "path") JOIN "TimebackLists"."ModulePath" AS g__1 ON g__1."configDigest" = g__0."configDigest" AND g__1."module" = g__0."module" AND g__1."path" <> g__0."path" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''ModulePath__pkey'', MESSAGE = E''ModulePath__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__TimebackLists".w__svg3mnxjphaeuxogg63n3ffud7qgy3pawvv5zm2sno254avikoja(text[], bytea[], bytea[], text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".w__svg3mnxjphaeuxogg63n3ffud7qgy3pawvv5zm2sno254avikoja(text[], bytea[], bytea[], text[], text[]) TO "r__TimebackLists__timeback_loader_app_loader";
ALTER FUNCTION "__grizzle__TimebackLists".w__svg3mnxjphaeuxogg63n3ffud7qgy3pawvv5zm2sno254avikoja(text[], bytea[], bytea[], text[], text[]) OWNER TO "w__TimebackLists__timeback_loader_app_loader";
REVOKE CREATE ON SCHEMA "__grizzle__TimebackLists" FROM "w__TimebackLists__timeback_loader_app_loader";
REVOKE "w__TimebackLists__timeback_loader_app_loader" FROM CURRENT_USER;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE TYPE "__grizzle__TimebackLists".t__qrvknja4itpcuacvpevbbwfgcrxyxq5k6h7rpdlle5hgmrbe4ajq AS ("configDigest" bytea);
CREATE TYPE "__grizzle__TimebackLists".t__e7fnoeun5gwirovrtna3hpyheflohw7ds736nyigm5wwquxmgcca AS ("extension" text, "mediaDigest" bytea);
CREATE TYPE "__grizzle__TimebackLists".t__2odjtihfh6ooe63e6jctys3m2v36gyoatie4fvvcvuafphvw5hxa AS ("configDigest" bytea, "module" text, "path" text);
GRANT USAGE ON SCHEMA "__grizzle__TimebackLists" TO "r__TimebackLists__timeback_loader_app_loader";
GRANT USAGE ON SCHEMA "__grizzle__TimebackLists" TO "r__TimebackLists__timeback_reader_app_reader";
GRANT "w__TimebackLists__timeback_loader_app_loader" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__TimebackLists" TO "w__TimebackLists__timeback_loader_app_loader";
CREATE FUNCTION "__grizzle__TimebackLists".w__qpspfwc4cl2ghqeog5m3ezvpxrpbwazyf3ltcma6ddogrna5hk2q(p__1 "__grizzle__TimebackLists".t__e7fnoeun5gwirovrtna3hpyheflohw7ds736nyigm5wwquxmgcca[], p__2 "__grizzle__TimebackLists".t__2odjtihfh6ooe63e6jctys3m2v36gyoatie4fvvcvuafphvw5hxa[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__constraint text;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "TimebackLists"."MediaFile" AS g__1 ("extension", "mediaDigest") SELECT * FROM (SELECT g__0."extension" AS "extension", g__0."mediaDigest" AS "mediaDigest" FROM unnest($1) AS g__0("extension", "mediaDigest") ORDER BY g__0."mediaDigest" OFFSET 0) AS q__2 ON CONFLICT ("mediaDigest") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tBEGIN\n\t\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\t\tINSERT INTO "TimebackLists"."ModulePath" AS g__1 ("configDigest", "module", "path") SELECT * FROM (SELECT g__0."configDigest" AS "configDigest", g__0."module" AS "module", g__0."path" AS "path" FROM unnest($2) AS g__0("configDigest", "module", "path") ORDER BY g__0."configDigest", g__0."module" OFFSET 0) AS q__2 ON CONFLICT ("configDigest", "module") DO NOTHING;\n\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\tEXCEPTION WHEN foreign_key_violation THEN\n\t\tGET STACKED DIAGNOSTICS __constraint = CONSTRAINT_NAME;\n\t\tIF __constraint = E''TimebackStored_in_ModulePath_112'' THEN\n\t\t\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "TimebackLists"."MediaFile__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\t\t\tSELECT coalesce(array_agg(DISTINCT ROW(__v."configDigest", __v."module")::text ORDER BY ROW(__v."configDigest", __v."module")::text), ''{}'') INTO __keys FROM (SELECT g__0."configDigest" AS "configDigest", g__0."module" AS "module" FROM unnest($2) AS g__0("configDigest", "module", "path") WHERE NOT EXISTS (SELECT 1 FROM "TimebackLists"."MediaFile" AS g__1 WHERE g__1."mediaDigest" = g__0."configDigest") OFFSET 0) AS __v;\n\t\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''23503'', CONSTRAINT = E''TimebackStored_in_ModulePath_112'', MESSAGE = E''TimebackStored_in_ModulePath_112'', DETAIL = __keys::text;\n\t\tEND IF;\n\t\tRAISE;\n\tEND;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "TimebackLists"."MediaFile__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."mediaDigest")::text ORDER BY ROW(__v."mediaDigest")::text), ''{}'') INTO __keys FROM (SELECT g__0."mediaDigest" AS "mediaDigest" FROM unnest($1) AS g__0("extension", "mediaDigest") JOIN "TimebackLists"."MediaFile" AS g__1 ON g__1."mediaDigest" = g__0."mediaDigest" AND g__1."extension" <> g__0."extension" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''MediaFile__pkey'', MESSAGE = E''MediaFile__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "TimebackLists"."ModulePath__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."configDigest", __v."module")::text ORDER BY ROW(__v."configDigest", __v."module")::text), ''{}'') INTO __keys FROM (SELECT g__0."configDigest" AS "configDigest", g__0."module" AS "module" FROM unnest($2) AS g__0("configDigest", "module", "path") JOIN "TimebackLists"."ModulePath" AS g__1 ON g__1."configDigest" = g__0."configDigest" AND g__1."module" = g__0."module" AND g__1."path" <> g__0."path" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''ModulePath__pkey'', MESSAGE = E''ModulePath__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__TimebackLists".w__qpspfwc4cl2ghqeog5m3ezvpxrpbwazyf3ltcma6ddogrna5hk2q("__grizzle__TimebackLists".t__e7fnoeun5gwirovrtna3hpyheflohw7ds736nyigm5wwquxmgcca[], "__grizzle__TimebackLists".t__2odjtihfh6ooe63e6jctys3m2v36gyoatie4fvvcvuafphvw5hxa[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".w__qpspfwc4cl2ghqeog5m3ezvpxrpbwazyf3ltcma6ddogrna5hk2q("__grizzle__TimebackLists".t__e7fnoeun5gwirovrtna3hpyheflohw7ds736nyigm5wwquxmgcca[], "__grizzle__TimebackLists".t__2odjtihfh6ooe63e6jctys3m2v36gyoatie4fvvcvuafphvw5hxa[]) TO "r__TimebackLists__timeback_loader_app_loader";
ALTER FUNCTION "__grizzle__TimebackLists".w__qpspfwc4cl2ghqeog5m3ezvpxrpbwazyf3ltcma6ddogrna5hk2q("__grizzle__TimebackLists".t__e7fnoeun5gwirovrtna3hpyheflohw7ds736nyigm5wwquxmgcca[], "__grizzle__TimebackLists".t__2odjtihfh6ooe63e6jctys3m2v36gyoatie4fvvcvuafphvw5hxa[]) OWNER TO "w__TimebackLists__timeback_loader_app_loader";
REVOKE CREATE ON SCHEMA "__grizzle__TimebackLists" FROM "w__TimebackLists__timeback_loader_app_loader";
REVOKE "w__TimebackLists__timeback_loader_app_loader" FROM CURRENT_USER;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
