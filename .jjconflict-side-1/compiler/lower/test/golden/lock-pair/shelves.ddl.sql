CREATE ROLE "r__Shelves__clerk" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__Shelves__clerk" NOLOGIN NOINHERIT NOBYPASSRLS;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE ROLE "l__Shelves__till" LOGIN NOINHERIT NOBYPASSRLS;
=======
CREATE ROLE "l__Shelves__till" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 10;
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
CREATE ROLE "l__Shelves__till" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 10;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CREATE ROLE "l__Shelves__till" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 10;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
CREATE ROLE "l__Shelves__till" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 10;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ALTER ROLE "l__Shelves__till" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__Shelves__till" SET TimeZone = 'UTC';
ALTER ROLE "l__Shelves__till" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__Shelves__till" SET IntervalStyle = 'postgres';
ALTER ROLE "l__Shelves__till" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__Shelves__till''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__Shelves__till'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
GRANT "r__Shelves__clerk" TO "l__Shelves__till" WITH INHERIT FALSE, SET TRUE;
CREATE SCHEMA "__grizzle__Shelves";
CREATE ROLE "Shelves__internals" NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA "__grizzle__Shelves" TO "Shelves__internals";
CREATE TABLE "__grizzle__Shelves".contract (id bytea CONSTRAINT id__not_null NOT NULL, CONSTRAINT contract__pkey PRIMARY KEY (id), CONSTRAINT contract__id__check CHECK (pg_catalog.octet_length(id) = 32)) USING heap;
CREATE TABLE "__grizzle__Shelves".contract_member (contract bytea CONSTRAINT contract__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT contract_member__pkey PRIMARY KEY (contract, login), CONSTRAINT contract_member__member__check CHECK (pg_catalog.octet_length(member) = 32)) USING heap;
CREATE TABLE "__grizzle__Shelves".generation (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT generation__pkey PRIMARY KEY (ordinal), CONSTRAINT generation__folder__key UNIQUE (folder), CONSTRAINT generation__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Shelves".migration_history (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, file text CONSTRAINT file__not_null NOT NULL, digest bytea CONSTRAINT digest__not_null NOT NULL, CONSTRAINT migration_history__pkey PRIMARY KEY (ordinal), CONSTRAINT migration_history__folder__file__key UNIQUE (folder, file), CONSTRAINT migration_history__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Shelves".installation (id bool CONSTRAINT id__not_null NOT NULL, state text CONSTRAINT state__not_null NOT NULL, advice_mode text CONSTRAINT advice_mode__not_null NOT NULL, CONSTRAINT installation__pkey PRIMARY KEY (id), CONSTRAINT installation__id__check CHECK (id), CONSTRAINT installation__state__check CHECK (state IN (E'ready', E'migrating')), CONSTRAINT installation__advice_mode__check CHECK (advice_mode IN (E'Off', E'On'))) USING heap;
CREATE TABLE "__grizzle__Shelves".accepted_contract (contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT accepted_contract__pkey PRIMARY KEY (contract)) USING heap;
CREATE TABLE "__grizzle__Shelves".binding_lease (deployment text CONSTRAINT deployment__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT binding_lease__pkey PRIMARY KEY (deployment, login, member)) USING heap;
CREATE TABLE "__grizzle__Shelves".plan_verdict (mode text CONSTRAINT mode__not_null NOT NULL, statement text CONSTRAINT statement__not_null NOT NULL, verdict text CONSTRAINT verdict__not_null NOT NULL, notes text[] CONSTRAINT notes__not_null NOT NULL, CONSTRAINT plan_verdict__pkey PRIMARY KEY (mode, statement)) USING heap;
CREATE TABLE "__grizzle__Shelves".cache_probe (id bool CONSTRAINT id__not_null NOT NULL, n int8 CONSTRAINT n__not_null NOT NULL, CONSTRAINT cache_probe__pkey PRIMARY KEY (id), CONSTRAINT cache_probe__id__check CHECK (id)) USING heap;
ALTER TABLE "__grizzle__Shelves".contract_member ADD CONSTRAINT contract_member__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Shelves".contract (id);
ALTER TABLE "__grizzle__Shelves".generation ADD CONSTRAINT generation__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Shelves".contract (id);
ALTER TABLE "__grizzle__Shelves".migration_history ADD CONSTRAINT migration_history__folder__fkey FOREIGN KEY (folder) REFERENCES "__grizzle__Shelves".generation (folder);
ALTER TABLE "__grizzle__Shelves".accepted_contract ADD CONSTRAINT accepted_contract__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Shelves".contract (id);
GRANT SELECT (state) ON TABLE "__grizzle__Shelves".installation TO "Shelves__internals";
GRANT SELECT (advice_mode) ON TABLE "__grizzle__Shelves".installation TO "Shelves__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Shelves".accepted_contract TO "Shelves__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Shelves".contract_member TO "Shelves__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Shelves".contract_member TO "Shelves__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Shelves".contract_member TO "Shelves__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Shelves".generation TO "Shelves__internals";
GRANT SELECT (deployment) ON TABLE "__grizzle__Shelves".binding_lease TO "Shelves__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Shelves".binding_lease TO "Shelves__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Shelves".binding_lease TO "Shelves__internals";
GRANT INSERT (deployment) ON TABLE "__grizzle__Shelves".binding_lease TO "Shelves__internals";
GRANT INSERT (login) ON TABLE "__grizzle__Shelves".binding_lease TO "Shelves__internals";
GRANT INSERT (member) ON TABLE "__grizzle__Shelves".binding_lease TO "Shelves__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
GRANT UPDATE (state) ON TABLE "__grizzle__Shelves".installation TO "Shelves__internals";
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT SELECT (n) ON TABLE "__grizzle__Shelves".cache_probe TO "Shelves__internals";
GRANT UPDATE (n) ON TABLE "__grizzle__Shelves".cache_probe TO "Shelves__internals";
GRANT SELECT (mode) ON TABLE "__grizzle__Shelves".plan_verdict TO "Shelves__internals";
GRANT SELECT (statement) ON TABLE "__grizzle__Shelves".plan_verdict TO "Shelves__internals";
GRANT SELECT (verdict) ON TABLE "__grizzle__Shelves".plan_verdict TO "Shelves__internals";
GRANT SELECT (notes) ON TABLE "__grizzle__Shelves".plan_verdict TO "Shelves__internals";
GRANT INSERT (mode) ON TABLE "__grizzle__Shelves".plan_verdict TO "Shelves__internals";
GRANT INSERT (statement) ON TABLE "__grizzle__Shelves".plan_verdict TO "Shelves__internals";
GRANT INSERT (verdict) ON TABLE "__grizzle__Shelves".plan_verdict TO "Shelves__internals";
GRANT INSERT (notes) ON TABLE "__grizzle__Shelves".plan_verdict TO "Shelves__internals";
GRANT UPDATE (verdict) ON TABLE "__grizzle__Shelves".plan_verdict TO "Shelves__internals";
GRANT UPDATE (notes) ON TABLE "__grizzle__Shelves".plan_verdict TO "Shelves__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE FUNCTION "__grizzle__Shelves".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Shelves".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Shelves".accepted_contract AS g__1, "__grizzle__Shelves".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".fence(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".fence(bytea) TO "l__Shelves__till";
ALTER FUNCTION "__grizzle__Shelves".fence(bytea) OWNER TO "Shelves__internals";
CREATE FUNCTION "__grizzle__Shelves".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__Shelves".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Shelves".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Shelves".accepted_contract AS g__1, "__grizzle__Shelves".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".lease_binding(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".lease_binding(text, bytea) TO "l__Shelves__till";
ALTER FUNCTION "__grizzle__Shelves".lease_binding(text, bytea) OWNER TO "Shelves__internals";
CREATE FUNCTION "__grizzle__Shelves".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN EXISTS (SELECT true FROM "__grizzle__Shelves".accepted_contract AS g__1, "__grizzle__Shelves".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) THEN E''Behind'' WHEN EXISTS (SELECT true FROM "__grizzle__Shelves".generation AS g__1, "__grizzle__Shelves".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__Shelves".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".diagnose(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".diagnose(bytea) TO "l__Shelves__till";
ALTER FUNCTION "__grizzle__Shelves".diagnose(bytea) OWNER TO "Shelves__internals";
CREATE FUNCTION "__grizzle__Shelves".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__Shelves".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".handshake() TO "l__Shelves__till";
ALTER FUNCTION "__grizzle__Shelves".handshake() OWNER TO "Shelves__internals";
CREATE FUNCTION "__grizzle__Shelves".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__Shelves".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".cache_probe_bump() TO "l__Shelves__till";
ALTER FUNCTION "__grizzle__Shelves".cache_probe_bump() OWNER TO "Shelves__internals";
CREATE FUNCTION "__grizzle__Shelves".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__Shelves".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".record_plan_verdict(text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".record_plan_verdict(text, text, text, text[]) TO "l__Shelves__till";
ALTER FUNCTION "__grizzle__Shelves".record_plan_verdict(text, text, text, text[]) OWNER TO "Shelves__internals";
CREATE FUNCTION "__grizzle__Shelves".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tUPDATE "__grizzle__Shelves".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".transition(text, text) FROM PUBLIC;
ALTER FUNCTION "__grizzle__Shelves".transition(text, text) OWNER TO "Shelves__internals";
GRANT USAGE ON SCHEMA "__grizzle__Shelves" TO "l__Shelves__till";
GRANT SELECT (n) ON TABLE "__grizzle__Shelves".cache_probe TO "l__Shelves__till";
CREATE SCHEMA "Shelves";
CREATE TABLE "Shelves"."Stock" ("shelf" text CONSTRAINT "shelf__not_null" NOT NULL, "sku" text CONSTRAINT "sku__not_null" NOT NULL, CONSTRAINT "Stock__pkey" PRIMARY KEY ("shelf", "sku"), CONSTRAINT "shelf__bytes__check" CHECK (pg_catalog.octet_length("shelf") <= 32), CONSTRAINT "shelf__nfc__check" CHECK ("shelf" IS NFC NORMALIZED), CONSTRAINT "sku__bytes__check" CHECK (pg_catalog.octet_length("sku") <= 32), CONSTRAINT "sku__nfc__check" CHECK ("sku" IS NFC NORMALIZED)) USING heap;
ALTER TABLE "Shelves"."Stock" ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA "Shelves" TO "r__Shelves__clerk";
GRANT USAGE ON SCHEMA "Shelves" TO "w__Shelves__clerk";
GRANT SELECT ("shelf") ON TABLE "Shelves"."Stock" TO "r__Shelves__clerk";
GRANT SELECT ("shelf") ON TABLE "Shelves"."Stock" TO "w__Shelves__clerk";
GRANT SELECT ("sku") ON TABLE "Shelves"."Stock" TO "r__Shelves__clerk";
GRANT SELECT ("sku") ON TABLE "Shelves"."Stock" TO "w__Shelves__clerk";
CREATE POLICY "clerk__select__policy" ON "Shelves"."Stock" AS PERMISSIVE FOR SELECT TO "r__Shelves__clerk" USING (true);
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT "Shelves__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shelves" TO "Shelves__internals";
CREATE FUNCTION "__grizzle__Shelves".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Shelves".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Shelves".accepted_contract AS g__1, "__grizzle__Shelves".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".fence(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".fence(bytea) TO "l__Shelves__till";
ALTER FUNCTION "__grizzle__Shelves".fence(bytea) OWNER TO "Shelves__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Shelves" FROM "Shelves__internals";
REVOKE "Shelves__internals" FROM CURRENT_USER;
GRANT "Shelves__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shelves" TO "Shelves__internals";
CREATE FUNCTION "__grizzle__Shelves".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__Shelves".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Shelves".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Shelves".accepted_contract AS g__1, "__grizzle__Shelves".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".lease_binding(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".lease_binding(text, bytea) TO "l__Shelves__till";
ALTER FUNCTION "__grizzle__Shelves".lease_binding(text, bytea) OWNER TO "Shelves__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Shelves" FROM "Shelves__internals";
REVOKE "Shelves__internals" FROM CURRENT_USER;
GRANT "Shelves__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shelves" TO "Shelves__internals";
CREATE FUNCTION "__grizzle__Shelves".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN g__3.c__0 THEN E''Behind'' WHEN g__4.c__0 THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__Shelves".installation AS g__0, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Shelves".accepted_contract AS g__1, "__grizzle__Shelves".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__3, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Shelves".generation AS g__1, "__grizzle__Shelves".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__4';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".diagnose(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".diagnose(bytea) TO "l__Shelves__till";
ALTER FUNCTION "__grizzle__Shelves".diagnose(bytea) OWNER TO "Shelves__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Shelves" FROM "Shelves__internals";
REVOKE "Shelves__internals" FROM CURRENT_USER;
GRANT "Shelves__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shelves" TO "Shelves__internals";
CREATE FUNCTION "__grizzle__Shelves".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__Shelves".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".handshake() TO "l__Shelves__till";
ALTER FUNCTION "__grizzle__Shelves".handshake() OWNER TO "Shelves__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Shelves" FROM "Shelves__internals";
REVOKE "Shelves__internals" FROM CURRENT_USER;
GRANT "Shelves__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shelves" TO "Shelves__internals";
CREATE FUNCTION "__grizzle__Shelves".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__Shelves".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".cache_probe_bump() TO "l__Shelves__till";
ALTER FUNCTION "__grizzle__Shelves".cache_probe_bump() OWNER TO "Shelves__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Shelves" FROM "Shelves__internals";
REVOKE "Shelves__internals" FROM CURRENT_USER;
GRANT "Shelves__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shelves" TO "Shelves__internals";
CREATE FUNCTION "__grizzle__Shelves".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__Shelves".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".record_plan_verdict(text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".record_plan_verdict(text, text, text, text[]) TO "l__Shelves__till";
ALTER FUNCTION "__grizzle__Shelves".record_plan_verdict(text, text, text, text[]) OWNER TO "Shelves__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Shelves" FROM "Shelves__internals";
REVOKE "Shelves__internals" FROM CURRENT_USER;
CREATE FUNCTION "__grizzle__Shelves".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY INVOKER AS E'BEGIN\n\tUPDATE "__grizzle__Shelves".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".transition(text, text) FROM PUBLIC;
CREATE VIEW "__grizzle__Shelves".call_gate WITH (security_barrier = true) AS SELECT true FROM "__grizzle__Shelves".accepted_contract AS g__0 WHERE false;
GRANT USAGE ON SCHEMA "__grizzle__Shelves" TO "l__Shelves__till";
GRANT SELECT (n) ON TABLE "__grizzle__Shelves".cache_probe TO "l__Shelves__till";
GRANT SELECT ON TABLE "__grizzle__Shelves".call_gate TO "l__Shelves__till";
CREATE SCHEMA "Shelves";
CREATE TABLE "Shelves"."Stock" ("shelf" text CONSTRAINT "shelf__not_null" NOT NULL, "sku" text CONSTRAINT "sku__not_null" NOT NULL, CONSTRAINT "Stock__pkey" PRIMARY KEY ("shelf", "sku"), CONSTRAINT "shelf__bytes__check" CHECK (pg_catalog.octet_length("shelf") <= 32), CONSTRAINT "shelf__nfc__check" CHECK ("shelf" IS NFC NORMALIZED), CONSTRAINT "sku__bytes__check" CHECK (pg_catalog.octet_length("sku") <= 32), CONSTRAINT "sku__nfc__check" CHECK ("sku" IS NFC NORMALIZED)) USING heap;
ALTER TABLE "Shelves"."Stock" ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA "Shelves" TO "w__Shelves__clerk";
GRANT SELECT ("shelf") ON TABLE "Shelves"."Stock" TO "w__Shelves__clerk";
GRANT SELECT ("sku") ON TABLE "Shelves"."Stock" TO "w__Shelves__clerk";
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
CREATE POLICY "clerk__writer_select__policy" ON "Shelves"."Stock" AS PERMISSIVE FOR SELECT TO "w__Shelves__clerk" USING (true);
GRANT INSERT ("shelf") ON TABLE "Shelves"."Stock" TO "w__Shelves__clerk";
GRANT INSERT ("sku") ON TABLE "Shelves"."Stock" TO "w__Shelves__clerk";
CREATE POLICY "clerk__insert__policy" ON "Shelves"."Stock" AS PERMISSIVE FOR INSERT TO "w__Shelves__clerk" WITH CHECK (true);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
GRANT USAGE ON SCHEMA "__grizzle__Shelves" TO "r__Shelves__clerk";
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
CREATE FUNCTION "__grizzle__Shelves".w__kcj7ropqfovjwlgbng3sbawvfxdwpcti7dvdb6zmcoqvklmwrgfa(p__1 text[], p__2 text[]) RETURNS xid8 LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0)'';\n\tINSERT INTO "Shelves"."Stock" AS g__1 ("shelf", "sku") SELECT g__0."shelf" AS "shelf", g__0."sku" AS "sku" FROM unnest($1, $2) AS g__0("shelf", "sku") ORDER BY g__0."shelf", g__0."sku" ON CONFLICT ("shelf", "sku") DO NOTHING;\n\tRETURN pg_catalog.pg_current_xact_id();\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".w__kcj7ropqfovjwlgbng3sbawvfxdwpcti7dvdb6zmcoqvklmwrgfa(text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".w__kcj7ropqfovjwlgbng3sbawvfxdwpcti7dvdb6zmcoqvklmwrgfa(text[], text[]) TO "r__Shelves__clerk";
ALTER FUNCTION "__grizzle__Shelves".w__kcj7ropqfovjwlgbng3sbawvfxdwpcti7dvdb6zmcoqvklmwrgfa(text[], text[]) OWNER TO "w__Shelves__clerk";
CREATE FUNCTION "__grizzle__Shelves".w__vtukgbdsraigdfxxo5kstsszzkhvndvd4vx5fatej6g3tr7ijfxq(p__1 text[], p__2 text[]) RETURNS xid8 LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0)'';\n\tINSERT INTO "Shelves"."Stock" AS g__1 ("shelf", "sku") SELECT g__0."shelf" AS "shelf", g__0."sku" AS "sku" FROM unnest($1, $2) AS g__0("shelf", "sku") ORDER BY g__0."shelf", g__0."sku" ON CONFLICT ("shelf", "sku") DO NOTHING;\n\tRETURN pg_catalog.pg_current_xact_id();\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".w__vtukgbdsraigdfxxo5kstsszzkhvndvd4vx5fatej6g3tr7ijfxq(text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".w__vtukgbdsraigdfxxo5kstsszzkhvndvd4vx5fatej6g3tr7ijfxq(text[], text[]) TO "r__Shelves__clerk";
ALTER FUNCTION "__grizzle__Shelves".w__vtukgbdsraigdfxxo5kstsszzkhvndvd4vx5fatej6g3tr7ijfxq(text[], text[]) OWNER TO "w__Shelves__clerk";
=======
GRANT "w__Shelves__clerk" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shelves" TO "w__Shelves__clerk";
CREATE FUNCTION "__grizzle__Shelves".w__llgann2rwjsykeuynqua6pm54k7xflzl4u7e2erhsi3u6dz3pkka(p__1 text[], p__2 text[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0)'';\n\tINSERT INTO "Shelves"."Stock" AS g__1 ("shelf", "sku") SELECT g__0."shelf" AS "shelf", g__0."sku" AS "sku" FROM unnest($1, $2) AS g__0("shelf", "sku") ORDER BY g__0."shelf", g__0."sku" ON CONFLICT ("shelf", "sku") DO NOTHING;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".w__llgann2rwjsykeuynqua6pm54k7xflzl4u7e2erhsi3u6dz3pkka(text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".w__llgann2rwjsykeuynqua6pm54k7xflzl4u7e2erhsi3u6dz3pkka(text[], text[]) TO "r__Shelves__clerk";
ALTER FUNCTION "__grizzle__Shelves".w__llgann2rwjsykeuynqua6pm54k7xflzl4u7e2erhsi3u6dz3pkka(text[], text[]) OWNER TO "w__Shelves__clerk";
=======
GRANT "w__Shelves__clerk" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shelves" TO "w__Shelves__clerk";
CREATE FUNCTION "__grizzle__Shelves".w__edd7xewjskeyve54vdw4ntnnuvvuocelpmuazifyrxi3ezhjupbq(p__1 text[], p__2 text[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Shelves"."Stock" AS g__1 ("shelf", "sku") SELECT * FROM (SELECT g__0."shelf" AS "shelf", g__0."sku" AS "sku" FROM unnest($1, $2) AS g__0("shelf", "sku") ORDER BY g__0."shelf", g__0."sku" OFFSET 0) AS q__2 ON CONFLICT ("shelf", "sku") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".w__edd7xewjskeyve54vdw4ntnnuvvuocelpmuazifyrxi3ezhjupbq(text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".w__edd7xewjskeyve54vdw4ntnnuvvuocelpmuazifyrxi3ezhjupbq(text[], text[]) TO "r__Shelves__clerk";
ALTER FUNCTION "__grizzle__Shelves".w__edd7xewjskeyve54vdw4ntnnuvvuocelpmuazifyrxi3ezhjupbq(text[], text[]) OWNER TO "w__Shelves__clerk";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE TYPE "__grizzle__Shelves".t__536vzjwuasunyfg7q23xmco72t4ezib2w2z2p5yybvtukcc6ykra AS ("shelf" text, "sku" text);
GRANT USAGE ON SCHEMA "__grizzle__Shelves" TO "r__Shelves__clerk";
GRANT "w__Shelves__clerk" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shelves" TO "w__Shelves__clerk";
CREATE FUNCTION "__grizzle__Shelves".w__sb7qukjowdpw7tdxragdmbgn47jxrdvqgocvvpu2cglshraor57q(p__1 "__grizzle__Shelves".t__536vzjwuasunyfg7q23xmco72t4ezib2w2z2p5yybvtukcc6ykra[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Shelves"."Stock" AS g__1 ("shelf", "sku") SELECT * FROM (SELECT g__0."shelf" AS "shelf", g__0."sku" AS "sku" FROM unnest($1) AS g__0("shelf", "sku") ORDER BY g__0."shelf", g__0."sku" OFFSET 0) AS q__2 ON CONFLICT ("shelf", "sku") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".w__sb7qukjowdpw7tdxragdmbgn47jxrdvqgocvvpu2cglshraor57q("__grizzle__Shelves".t__536vzjwuasunyfg7q23xmco72t4ezib2w2z2p5yybvtukcc6ykra[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".w__sb7qukjowdpw7tdxragdmbgn47jxrdvqgocvvpu2cglshraor57q("__grizzle__Shelves".t__536vzjwuasunyfg7q23xmco72t4ezib2w2z2p5yybvtukcc6ykra[]) TO "r__Shelves__clerk";
ALTER FUNCTION "__grizzle__Shelves".w__sb7qukjowdpw7tdxragdmbgn47jxrdvqgocvvpu2cglshraor57q("__grizzle__Shelves".t__536vzjwuasunyfg7q23xmco72t4ezib2w2z2p5yybvtukcc6ykra[]) OWNER TO "w__Shelves__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Shelves" FROM "w__Shelves__clerk";
REVOKE "w__Shelves__clerk" FROM CURRENT_USER;
GRANT "w__Shelves__clerk" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shelves" TO "w__Shelves__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
CREATE FUNCTION "__grizzle__Shelves".w__ewh3taikyf55l7xallwor5xq3noj262jl5q6kglnb3quhyymxvaa(p__1 text[], p__2 text[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0)'';\n\tINSERT INTO "Shelves"."Stock" AS g__1 ("shelf", "sku") SELECT g__0."shelf" AS "shelf", g__0."sku" AS "sku" FROM unnest($1, $2) AS g__0("shelf", "sku") ORDER BY g__0."shelf", g__0."sku" ON CONFLICT ("shelf", "sku") DO NOTHING;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".w__ewh3taikyf55l7xallwor5xq3noj262jl5q6kglnb3quhyymxvaa(text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".w__ewh3taikyf55l7xallwor5xq3noj262jl5q6kglnb3quhyymxvaa(text[], text[]) TO "r__Shelves__clerk";
ALTER FUNCTION "__grizzle__Shelves".w__ewh3taikyf55l7xallwor5xq3noj262jl5q6kglnb3quhyymxvaa(text[], text[]) OWNER TO "w__Shelves__clerk";
REVOKE CREATE ON SCHEMA "__grizzle__Shelves" FROM "w__Shelves__clerk";
REVOKE "w__Shelves__clerk" FROM CURRENT_USER;
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
CREATE FUNCTION "__grizzle__Shelves".w__h6ylv4isjqv3fz66jqa3ghnn6oezfbty6ojxhjfbrkyxdm5wv4nq(p__1 text[], p__2 text[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Shelves"."Stock" AS g__1 ("shelf", "sku") SELECT * FROM (SELECT g__0."shelf" AS "shelf", g__0."sku" AS "sku" FROM unnest($1, $2) AS g__0("shelf", "sku") ORDER BY g__0."shelf", g__0."sku" OFFSET 0) AS q__2 ON CONFLICT ("shelf", "sku") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".w__h6ylv4isjqv3fz66jqa3ghnn6oezfbty6ojxhjfbrkyxdm5wv4nq(text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".w__h6ylv4isjqv3fz66jqa3ghnn6oezfbty6ojxhjfbrkyxdm5wv4nq(text[], text[]) TO "r__Shelves__clerk";
ALTER FUNCTION "__grizzle__Shelves".w__h6ylv4isjqv3fz66jqa3ghnn6oezfbty6ojxhjfbrkyxdm5wv4nq(text[], text[]) OWNER TO "w__Shelves__clerk";
REVOKE CREATE ON SCHEMA "__grizzle__Shelves" FROM "w__Shelves__clerk";
REVOKE "w__Shelves__clerk" FROM CURRENT_USER;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Shelves".w__s4zjvyl5ivkrtqmr5zt3xxazsmzbixbeqolidjeu7jru7udnyu6a(p__1 "__grizzle__Shelves".t__536vzjwuasunyfg7q23xmco72t4ezib2w2z2p5yybvtukcc6ykra[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Shelves"."Stock" AS g__1 ("shelf", "sku") SELECT * FROM (SELECT g__0."shelf" AS "shelf", g__0."sku" AS "sku" FROM unnest($1) AS g__0("shelf", "sku") ORDER BY g__0."shelf", g__0."sku" OFFSET 0) AS q__2 ON CONFLICT ("shelf", "sku") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shelves".w__s4zjvyl5ivkrtqmr5zt3xxazsmzbixbeqolidjeu7jru7udnyu6a("__grizzle__Shelves".t__536vzjwuasunyfg7q23xmco72t4ezib2w2z2p5yybvtukcc6ykra[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shelves".w__s4zjvyl5ivkrtqmr5zt3xxazsmzbixbeqolidjeu7jru7udnyu6a("__grizzle__Shelves".t__536vzjwuasunyfg7q23xmco72t4ezib2w2z2p5yybvtukcc6ykra[]) TO "r__Shelves__clerk";
ALTER FUNCTION "__grizzle__Shelves".w__s4zjvyl5ivkrtqmr5zt3xxazsmzbixbeqolidjeu7jru7udnyu6a("__grizzle__Shelves".t__536vzjwuasunyfg7q23xmco72t4ezib2w2z2p5yybvtukcc6ykra[]) OWNER TO "w__Shelves__clerk";
REVOKE CREATE ON SCHEMA "__grizzle__Shelves" FROM "w__Shelves__clerk";
REVOKE "w__Shelves__clerk" FROM CURRENT_USER;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
