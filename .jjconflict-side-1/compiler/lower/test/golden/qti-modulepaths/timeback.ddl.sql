CREATE ROLE "r__TimebackLists__timeback_reader_app_reader" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__TimebackLists__timeback_reader_app_reader" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "r__TimebackLists__timeback_writer_app_writer" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__TimebackLists__timeback_writer_app_writer" NOLOGIN NOINHERIT NOBYPASSRLS;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE ROLE "l__TimebackLists__timeback_writer_app" LOGIN NOINHERIT NOBYPASSRLS;
=======
CREATE ROLE "l__TimebackLists__timeback_writer_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 24;
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
CREATE ROLE "l__TimebackLists__timeback_writer_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 24;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CREATE ROLE "l__TimebackLists__timeback_writer_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 24;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
CREATE ROLE "l__TimebackLists__timeback_writer_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 24;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ALTER ROLE "l__TimebackLists__timeback_writer_app" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__TimebackLists__timeback_writer_app" SET TimeZone = 'UTC';
ALTER ROLE "l__TimebackLists__timeback_writer_app" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__TimebackLists__timeback_writer_app" SET IntervalStyle = 'postgres';
ALTER ROLE "l__TimebackLists__timeback_writer_app" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__TimebackLists__timeback_writer_app''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__TimebackLists__timeback_writer_app'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
GRANT "r__TimebackLists__timeback_writer_app_writer" TO "l__TimebackLists__timeback_writer_app" WITH INHERIT FALSE, SET TRUE;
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
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".fence(bytea) TO "l__TimebackLists__timeback_writer_app";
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
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".lease_binding(text, bytea) TO "l__TimebackLists__timeback_writer_app";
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
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".diagnose(bytea) TO "l__TimebackLists__timeback_writer_app";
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
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".handshake() TO "l__TimebackLists__timeback_writer_app";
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
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".cache_probe_bump() TO "l__TimebackLists__timeback_writer_app";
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
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".record_plan_verdict(text, text, text, text[]) TO "l__TimebackLists__timeback_writer_app";
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".record_plan_verdict(text, text, text, text[]) TO "l__TimebackLists__timeback_reader_app";
ALTER FUNCTION "__grizzle__TimebackLists".record_plan_verdict(text, text, text, text[]) OWNER TO "TimebackLists__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE FUNCTION "__grizzle__TimebackLists".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tUPDATE "__grizzle__TimebackLists".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__TimebackLists".transition(text, text) FROM PUBLIC;
ALTER FUNCTION "__grizzle__TimebackLists".transition(text, text) OWNER TO "TimebackLists__internals";
GRANT USAGE ON SCHEMA "__grizzle__TimebackLists" TO "l__TimebackLists__timeback_writer_app";
GRANT SELECT (n) ON TABLE "__grizzle__TimebackLists".cache_probe TO "l__TimebackLists__timeback_writer_app";
GRANT USAGE ON SCHEMA "__grizzle__TimebackLists" TO "l__TimebackLists__timeback_reader_app";
GRANT SELECT (n) ON TABLE "__grizzle__TimebackLists".cache_probe TO "l__TimebackLists__timeback_reader_app";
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
GRANT USAGE ON SCHEMA "__grizzle__TimebackLists" TO "l__TimebackLists__timeback_writer_app";
GRANT SELECT (n) ON TABLE "__grizzle__TimebackLists".cache_probe TO "l__TimebackLists__timeback_writer_app";
GRANT SELECT ON TABLE "__grizzle__TimebackLists".call_gate TO "l__TimebackLists__timeback_writer_app";
GRANT USAGE ON SCHEMA "__grizzle__TimebackLists" TO "l__TimebackLists__timeback_reader_app";
GRANT SELECT (n) ON TABLE "__grizzle__TimebackLists".cache_probe TO "l__TimebackLists__timeback_reader_app";
GRANT SELECT ON TABLE "__grizzle__TimebackLists".call_gate TO "l__TimebackLists__timeback_reader_app";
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
CREATE SCHEMA "Rubrics";
CREATE SCHEMA "TimebackStored";
CREATE SCHEMA "Timeback";
CREATE SCHEMA "TimebackLists";
CREATE TABLE "TimebackStored"."ModulePath" ("configDigest" bytea CONSTRAINT "configDigest__not_null" NOT NULL, "module" text CONSTRAINT "module__not_null" NOT NULL, "path" text CONSTRAINT "path__not_null" NOT NULL, CONSTRAINT "ModulePath__pkey" PRIMARY KEY ("configDigest", "module"), CONSTRAINT "configDigest__sha256__check" CHECK (pg_catalog.octet_length("configDigest") = 32), CONSTRAINT "module__bytes__check" CHECK (pg_catalog.octet_length("module") <= 256), CONSTRAINT "module__nfc__check" CHECK ("module" IS NFC NORMALIZED), CONSTRAINT "path__bytes__check" CHECK (pg_catalog.octet_length("path") <= 2048), CONSTRAINT "path__nfc__check" CHECK ("path" IS NFC NORMALIZED)) USING heap;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE TABLE "TimebackStored"."MediaFile" ("extension" text CONSTRAINT "extension__not_null" NOT NULL, "mediaDigest" bytea CONSTRAINT "mediaDigest__not_null" NOT NULL, CONSTRAINT "MediaFile__pkey" PRIMARY KEY ("mediaDigest"), CONSTRAINT "extension__bytes__check" CHECK (pg_catalog.octet_length("extension") <= 16), CONSTRAINT "extension__nfc__check" CHECK ("extension" IS NFC NORMALIZED), CONSTRAINT "extension__pattern__check" CHECK ("extension" ~ E'^[\\u0030-\\u0039\\u0061-\\u007A]+$'), CONSTRAINT "mediaDigest__sha256__check" CHECK (pg_catalog.octet_length("mediaDigest") = 32)) USING heap;
=======
CREATE TABLE "TimebackStored"."MediaFile" ("extension" text CONSTRAINT "extension__not_null" NOT NULL, "mediaDigest" bytea CONSTRAINT "mediaDigest__not_null" NOT NULL, CONSTRAINT "MediaFile__pkey" PRIMARY KEY ("mediaDigest"), CONSTRAINT "extension__bytes__check" CHECK (pg_catalog.octet_length("extension") <= 16), CONSTRAINT "extension__pattern__check" CHECK ("extension" ~ E'^[\\u0030-\\u0039\\u0061-\\u007A]+$'), CONSTRAINT "mediaDigest__sha256__check" CHECK (pg_catalog.octet_length("mediaDigest") = 32)) USING heap;
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
CREATE TABLE "TimebackStored"."MediaFile" ("extension" text CONSTRAINT "extension__not_null" NOT NULL, "mediaDigest" bytea CONSTRAINT "mediaDigest__not_null" NOT NULL, CONSTRAINT "MediaFile__pkey" PRIMARY KEY ("mediaDigest"), CONSTRAINT "extension__bytes__check" CHECK (pg_catalog.octet_length("extension") <= 16), CONSTRAINT "extension__pattern__check" CHECK ("extension" ~ E'^[\\u0030-\\u0039\\u0061-\\u007A]+$'), CONSTRAINT "mediaDigest__sha256__check" CHECK (pg_catalog.octet_length("mediaDigest") = 32)) USING heap;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CREATE TABLE "TimebackStored"."MediaFile" ("extension" text CONSTRAINT "extension__not_null" NOT NULL, "mediaDigest" bytea CONSTRAINT "mediaDigest__not_null" NOT NULL, CONSTRAINT "MediaFile__pkey" PRIMARY KEY ("mediaDigest"), CONSTRAINT "extension__bytes__check" CHECK (pg_catalog.octet_length("extension") <= 16), CONSTRAINT "extension__pattern__check" CHECK ("extension" ~ E'^[\\u0030-\\u0039\\u0061-\\u007A]+$'), CONSTRAINT "mediaDigest__sha256__check" CHECK (pg_catalog.octet_length("mediaDigest") = 32)) USING heap;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
CREATE TABLE "TimebackStored"."MediaFile" ("extension" text CONSTRAINT "extension__not_null" NOT NULL, "mediaDigest" bytea CONSTRAINT "mediaDigest__not_null" NOT NULL, CONSTRAINT "MediaFile__pkey" PRIMARY KEY ("mediaDigest"), CONSTRAINT "extension__bytes__check" CHECK (pg_catalog.octet_length("extension") <= 16), CONSTRAINT "extension__pattern__check" CHECK ("extension" ~ E'^[\\u0030-\\u0039\\u0061-\\u007A]+$'), CONSTRAINT "mediaDigest__sha256__check" CHECK (pg_catalog.octet_length("mediaDigest") = 32)) USING heap;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ALTER TABLE "TimebackStored"."ModulePath" ADD CONSTRAINT "TimebackStored_in_ModulePath_112" FOREIGN KEY ("configDigest") REFERENCES "TimebackStored"."MediaFile" ("mediaDigest");
ALTER TABLE "TimebackStored"."MediaFile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TimebackStored"."ModulePath" ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA "TimebackStored" TO "r__TimebackLists__timeback_reader_app_reader";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
GRANT USAGE ON SCHEMA "TimebackStored" TO "w__TimebackLists__timeback_reader_app_reader";
GRANT USAGE ON SCHEMA "TimebackStored" TO "r__TimebackLists__timeback_writer_app_writer";
GRANT USAGE ON SCHEMA "TimebackStored" TO "w__TimebackLists__timeback_writer_app_writer";
GRANT SELECT ("extension") ON TABLE "TimebackStored"."MediaFile" TO "r__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("extension") ON TABLE "TimebackStored"."MediaFile" TO "w__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("mediaDigest") ON TABLE "TimebackStored"."MediaFile" TO "r__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("mediaDigest") ON TABLE "TimebackStored"."MediaFile" TO "w__TimebackLists__timeback_reader_app_reader";
CREATE POLICY "timeback_reader_app_reader__select__policy" ON "TimebackStored"."MediaFile" AS PERMISSIVE FOR SELECT TO "r__TimebackLists__timeback_reader_app_reader" USING (true);
CREATE POLICY "timeback_reader_app_reader__writer_select__policy" ON "TimebackStored"."MediaFile" AS PERMISSIVE FOR SELECT TO "w__TimebackLists__timeback_reader_app_reader" USING (true);
GRANT SELECT ("configDigest") ON TABLE "TimebackStored"."ModulePath" TO "r__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("configDigest") ON TABLE "TimebackStored"."ModulePath" TO "w__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("module") ON TABLE "TimebackStored"."ModulePath" TO "r__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("module") ON TABLE "TimebackStored"."ModulePath" TO "w__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("path") ON TABLE "TimebackStored"."ModulePath" TO "r__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("path") ON TABLE "TimebackStored"."ModulePath" TO "w__TimebackLists__timeback_reader_app_reader";
CREATE POLICY "timeback_reader_app_reader__select__policy" ON "TimebackStored"."ModulePath" AS PERMISSIVE FOR SELECT TO "r__TimebackLists__timeback_reader_app_reader" USING (true);
CREATE POLICY "timeback_reader_app_reader__writer_select__policy" ON "TimebackStored"."ModulePath" AS PERMISSIVE FOR SELECT TO "w__TimebackLists__timeback_reader_app_reader" USING (true);
GRANT SELECT ("extension") ON TABLE "TimebackStored"."MediaFile" TO "r__TimebackLists__timeback_writer_app_writer";
GRANT SELECT ("extension") ON TABLE "TimebackStored"."MediaFile" TO "w__TimebackLists__timeback_writer_app_writer";
GRANT SELECT ("mediaDigest") ON TABLE "TimebackStored"."MediaFile" TO "r__TimebackLists__timeback_writer_app_writer";
GRANT SELECT ("mediaDigest") ON TABLE "TimebackStored"."MediaFile" TO "w__TimebackLists__timeback_writer_app_writer";
CREATE POLICY "timeback_writer_app_writer__select__policy" ON "TimebackStored"."MediaFile" AS PERMISSIVE FOR SELECT TO "r__TimebackLists__timeback_writer_app_writer" USING (true);
CREATE POLICY "timeback_writer_app_writer__writer_select__policy" ON "TimebackStored"."MediaFile" AS PERMISSIVE FOR SELECT TO "w__TimebackLists__timeback_writer_app_writer" USING (true);
GRANT INSERT ("extension") ON TABLE "TimebackStored"."MediaFile" TO "w__TimebackLists__timeback_writer_app_writer";
GRANT INSERT ("mediaDigest") ON TABLE "TimebackStored"."MediaFile" TO "w__TimebackLists__timeback_writer_app_writer";
CREATE POLICY "timeback_writer_app_writer__insert__policy" ON "TimebackStored"."MediaFile" AS PERMISSIVE FOR INSERT TO "w__TimebackLists__timeback_writer_app_writer" WITH CHECK (true);
GRANT SELECT ("configDigest") ON TABLE "TimebackStored"."ModulePath" TO "r__TimebackLists__timeback_writer_app_writer";
GRANT SELECT ("configDigest") ON TABLE "TimebackStored"."ModulePath" TO "w__TimebackLists__timeback_writer_app_writer";
GRANT SELECT ("module") ON TABLE "TimebackStored"."ModulePath" TO "r__TimebackLists__timeback_writer_app_writer";
GRANT SELECT ("module") ON TABLE "TimebackStored"."ModulePath" TO "w__TimebackLists__timeback_writer_app_writer";
GRANT SELECT ("path") ON TABLE "TimebackStored"."ModulePath" TO "r__TimebackLists__timeback_writer_app_writer";
GRANT SELECT ("path") ON TABLE "TimebackStored"."ModulePath" TO "w__TimebackLists__timeback_writer_app_writer";
CREATE POLICY "timeback_writer_app_writer__select__policy" ON "TimebackStored"."ModulePath" AS PERMISSIVE FOR SELECT TO "r__TimebackLists__timeback_writer_app_writer" USING (true);
CREATE POLICY "timeback_writer_app_writer__writer_select__policy" ON "TimebackStored"."ModulePath" AS PERMISSIVE FOR SELECT TO "w__TimebackLists__timeback_writer_app_writer" USING (true);
GRANT INSERT ("configDigest") ON TABLE "TimebackStored"."ModulePath" TO "w__TimebackLists__timeback_writer_app_writer";
GRANT INSERT ("module") ON TABLE "TimebackStored"."ModulePath" TO "w__TimebackLists__timeback_writer_app_writer";
GRANT INSERT ("path") ON TABLE "TimebackStored"."ModulePath" TO "w__TimebackLists__timeback_writer_app_writer";
CREATE POLICY "timeback_writer_app_writer__insert__policy" ON "TimebackStored"."ModulePath" AS PERMISSIVE FOR INSERT TO "w__TimebackLists__timeback_writer_app_writer" WITH CHECK (true);
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT USAGE ON SCHEMA "TimebackStored" TO "r__TimebackLists__timeback_writer_app_writer";
GRANT SELECT ("extension") ON TABLE "TimebackStored"."MediaFile" TO "r__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("mediaDigest") ON TABLE "TimebackStored"."MediaFile" TO "r__TimebackLists__timeback_reader_app_reader";
CREATE POLICY "timeback_reader_app_reader__select__policy" ON "TimebackStored"."MediaFile" AS PERMISSIVE FOR SELECT TO "r__TimebackLists__timeback_reader_app_reader" USING (true);
GRANT SELECT ("configDigest") ON TABLE "TimebackStored"."ModulePath" TO "r__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("module") ON TABLE "TimebackStored"."ModulePath" TO "r__TimebackLists__timeback_reader_app_reader";
GRANT SELECT ("path") ON TABLE "TimebackStored"."ModulePath" TO "r__TimebackLists__timeback_reader_app_reader";
CREATE POLICY "timeback_reader_app_reader__select__policy" ON "TimebackStored"."ModulePath" AS PERMISSIVE FOR SELECT TO "r__TimebackLists__timeback_reader_app_reader" USING (true);
GRANT SELECT ("extension") ON TABLE "TimebackStored"."MediaFile" TO "r__TimebackLists__timeback_writer_app_writer";
GRANT SELECT ("mediaDigest") ON TABLE "TimebackStored"."MediaFile" TO "r__TimebackLists__timeback_writer_app_writer";
CREATE POLICY "timeback_writer_app_writer__select__policy" ON "TimebackStored"."MediaFile" AS PERMISSIVE FOR SELECT TO "r__TimebackLists__timeback_writer_app_writer" USING (true);
GRANT SELECT ("configDigest") ON TABLE "TimebackStored"."ModulePath" TO "r__TimebackLists__timeback_writer_app_writer";
GRANT SELECT ("module") ON TABLE "TimebackStored"."ModulePath" TO "r__TimebackLists__timeback_writer_app_writer";
GRANT SELECT ("path") ON TABLE "TimebackStored"."ModulePath" TO "r__TimebackLists__timeback_writer_app_writer";
CREATE POLICY "timeback_writer_app_writer__select__policy" ON "TimebackStored"."ModulePath" AS PERMISSIVE FOR SELECT TO "r__TimebackLists__timeback_writer_app_writer" USING (true);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CREATE TYPE "__grizzle__TimebackLists".t__qrvknja4itpcuacvpevbbwfgcrxyxq5k6h7rpdlle5hgmrbe4ajq AS ("configDigest" bytea);
GRANT USAGE ON SCHEMA "__grizzle__TimebackLists" TO "r__TimebackLists__timeback_reader_app_reader";
GRANT USAGE ON SCHEMA "__grizzle__TimebackLists" TO "r__TimebackLists__timeback_writer_app_writer";
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
CREATE TYPE "__grizzle__TimebackLists".t__qrvknja4itpcuacvpevbbwfgcrxyxq5k6h7rpdlle5hgmrbe4ajq AS ("configDigest" bytea);
GRANT USAGE ON SCHEMA "__grizzle__TimebackLists" TO "r__TimebackLists__timeback_reader_app_reader";
GRANT USAGE ON SCHEMA "__grizzle__TimebackLists" TO "r__TimebackLists__timeback_writer_app_writer";
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
