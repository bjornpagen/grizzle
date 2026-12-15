CREATE ROLE "r__Owned__owned_reader_app_reader" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__Owned__owned_reader_app_reader" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "l__Owned__owned_reader_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 8;
ALTER ROLE "l__Owned__owned_reader_app" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__Owned__owned_reader_app" SET TimeZone = 'UTC';
ALTER ROLE "l__Owned__owned_reader_app" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__Owned__owned_reader_app" SET IntervalStyle = 'postgres';
ALTER ROLE "l__Owned__owned_reader_app" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__Owned__owned_reader_app''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__Owned__owned_reader_app'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
GRANT "r__Owned__owned_reader_app_reader" TO "l__Owned__owned_reader_app" WITH INHERIT FALSE, SET TRUE;
CREATE SCHEMA "__grizzle__Owned";
CREATE ROLE "Owned__internals" NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA "__grizzle__Owned" TO "Owned__internals";
CREATE TABLE "__grizzle__Owned".contract (id bytea CONSTRAINT id__not_null NOT NULL, CONSTRAINT contract__pkey PRIMARY KEY (id), CONSTRAINT contract__id__check CHECK (pg_catalog.octet_length(id) = 32)) USING heap;
CREATE TABLE "__grizzle__Owned".contract_member (contract bytea CONSTRAINT contract__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT contract_member__pkey PRIMARY KEY (contract, login), CONSTRAINT contract_member__member__check CHECK (pg_catalog.octet_length(member) = 32)) USING heap;
CREATE TABLE "__grizzle__Owned".generation (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT generation__pkey PRIMARY KEY (ordinal), CONSTRAINT generation__folder__key UNIQUE (folder), CONSTRAINT generation__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Owned".migration_history (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, file text CONSTRAINT file__not_null NOT NULL, digest bytea CONSTRAINT digest__not_null NOT NULL, CONSTRAINT migration_history__pkey PRIMARY KEY (ordinal), CONSTRAINT migration_history__folder__file__key UNIQUE (folder, file), CONSTRAINT migration_history__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Owned".installation (id bool CONSTRAINT id__not_null NOT NULL, state text CONSTRAINT state__not_null NOT NULL, advice_mode text CONSTRAINT advice_mode__not_null NOT NULL, CONSTRAINT installation__pkey PRIMARY KEY (id), CONSTRAINT installation__id__check CHECK (id), CONSTRAINT installation__state__check CHECK (state IN (E'ready', E'migrating')), CONSTRAINT installation__advice_mode__check CHECK (advice_mode IN (E'Off', E'On'))) USING heap;
CREATE TABLE "__grizzle__Owned".accepted_contract (contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT accepted_contract__pkey PRIMARY KEY (contract)) USING heap;
CREATE TABLE "__grizzle__Owned".binding_lease (deployment text CONSTRAINT deployment__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT binding_lease__pkey PRIMARY KEY (deployment, login, member)) USING heap;
CREATE TABLE "__grizzle__Owned".plan_verdict (mode text CONSTRAINT mode__not_null NOT NULL, statement text CONSTRAINT statement__not_null NOT NULL, verdict text CONSTRAINT verdict__not_null NOT NULL, notes text[] CONSTRAINT notes__not_null NOT NULL, CONSTRAINT plan_verdict__pkey PRIMARY KEY (mode, statement)) USING heap;
CREATE TABLE "__grizzle__Owned".cache_probe (id bool CONSTRAINT id__not_null NOT NULL, n int8 CONSTRAINT n__not_null NOT NULL, CONSTRAINT cache_probe__pkey PRIMARY KEY (id), CONSTRAINT cache_probe__id__check CHECK (id)) USING heap;
ALTER TABLE "__grizzle__Owned".contract_member ADD CONSTRAINT contract_member__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Owned".contract (id);
ALTER TABLE "__grizzle__Owned".generation ADD CONSTRAINT generation__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Owned".contract (id);
ALTER TABLE "__grizzle__Owned".migration_history ADD CONSTRAINT migration_history__folder__fkey FOREIGN KEY (folder) REFERENCES "__grizzle__Owned".generation (folder);
ALTER TABLE "__grizzle__Owned".accepted_contract ADD CONSTRAINT accepted_contract__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Owned".contract (id);
GRANT SELECT (state) ON TABLE "__grizzle__Owned".installation TO "Owned__internals";
GRANT SELECT (advice_mode) ON TABLE "__grizzle__Owned".installation TO "Owned__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Owned".accepted_contract TO "Owned__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Owned".contract_member TO "Owned__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Owned".contract_member TO "Owned__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Owned".contract_member TO "Owned__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Owned".generation TO "Owned__internals";
GRANT SELECT (deployment) ON TABLE "__grizzle__Owned".binding_lease TO "Owned__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Owned".binding_lease TO "Owned__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Owned".binding_lease TO "Owned__internals";
GRANT INSERT (deployment) ON TABLE "__grizzle__Owned".binding_lease TO "Owned__internals";
GRANT INSERT (login) ON TABLE "__grizzle__Owned".binding_lease TO "Owned__internals";
GRANT INSERT (member) ON TABLE "__grizzle__Owned".binding_lease TO "Owned__internals";
GRANT SELECT (n) ON TABLE "__grizzle__Owned".cache_probe TO "Owned__internals";
GRANT UPDATE (n) ON TABLE "__grizzle__Owned".cache_probe TO "Owned__internals";
GRANT SELECT (mode) ON TABLE "__grizzle__Owned".plan_verdict TO "Owned__internals";
GRANT SELECT (statement) ON TABLE "__grizzle__Owned".plan_verdict TO "Owned__internals";
GRANT SELECT (verdict) ON TABLE "__grizzle__Owned".plan_verdict TO "Owned__internals";
GRANT SELECT (notes) ON TABLE "__grizzle__Owned".plan_verdict TO "Owned__internals";
GRANT INSERT (mode) ON TABLE "__grizzle__Owned".plan_verdict TO "Owned__internals";
GRANT INSERT (statement) ON TABLE "__grizzle__Owned".plan_verdict TO "Owned__internals";
GRANT INSERT (verdict) ON TABLE "__grizzle__Owned".plan_verdict TO "Owned__internals";
GRANT INSERT (notes) ON TABLE "__grizzle__Owned".plan_verdict TO "Owned__internals";
GRANT UPDATE (verdict) ON TABLE "__grizzle__Owned".plan_verdict TO "Owned__internals";
GRANT UPDATE (notes) ON TABLE "__grizzle__Owned".plan_verdict TO "Owned__internals";
GRANT "Owned__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Owned" TO "Owned__internals";
CREATE FUNCTION "__grizzle__Owned".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Owned".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Owned".accepted_contract AS g__1, "__grizzle__Owned".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Owned".fence(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Owned".fence(bytea) TO "l__Owned__owned_reader_app";
ALTER FUNCTION "__grizzle__Owned".fence(bytea) OWNER TO "Owned__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Owned" FROM "Owned__internals";
REVOKE "Owned__internals" FROM CURRENT_USER;
GRANT "Owned__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Owned" TO "Owned__internals";
CREATE FUNCTION "__grizzle__Owned".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__Owned".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Owned".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Owned".accepted_contract AS g__1, "__grizzle__Owned".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Owned".lease_binding(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Owned".lease_binding(text, bytea) TO "l__Owned__owned_reader_app";
ALTER FUNCTION "__grizzle__Owned".lease_binding(text, bytea) OWNER TO "Owned__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Owned" FROM "Owned__internals";
REVOKE "Owned__internals" FROM CURRENT_USER;
GRANT "Owned__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Owned" TO "Owned__internals";
CREATE FUNCTION "__grizzle__Owned".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN g__3.c__0 THEN E''Behind'' WHEN g__4.c__0 THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__Owned".installation AS g__0, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Owned".accepted_contract AS g__1, "__grizzle__Owned".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__3, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Owned".generation AS g__1, "__grizzle__Owned".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__4';
REVOKE ALL ON FUNCTION "__grizzle__Owned".diagnose(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Owned".diagnose(bytea) TO "l__Owned__owned_reader_app";
ALTER FUNCTION "__grizzle__Owned".diagnose(bytea) OWNER TO "Owned__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Owned" FROM "Owned__internals";
REVOKE "Owned__internals" FROM CURRENT_USER;
GRANT "Owned__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Owned" TO "Owned__internals";
CREATE FUNCTION "__grizzle__Owned".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__Owned".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__Owned".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Owned".handshake() TO "l__Owned__owned_reader_app";
ALTER FUNCTION "__grizzle__Owned".handshake() OWNER TO "Owned__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Owned" FROM "Owned__internals";
REVOKE "Owned__internals" FROM CURRENT_USER;
GRANT "Owned__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Owned" TO "Owned__internals";
CREATE FUNCTION "__grizzle__Owned".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__Owned".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
REVOKE ALL ON FUNCTION "__grizzle__Owned".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Owned".cache_probe_bump() TO "l__Owned__owned_reader_app";
ALTER FUNCTION "__grizzle__Owned".cache_probe_bump() OWNER TO "Owned__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Owned" FROM "Owned__internals";
REVOKE "Owned__internals" FROM CURRENT_USER;
GRANT "Owned__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Owned" TO "Owned__internals";
CREATE FUNCTION "__grizzle__Owned".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__Owned".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
REVOKE ALL ON FUNCTION "__grizzle__Owned".record_plan_verdict(text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Owned".record_plan_verdict(text, text, text, text[]) TO "l__Owned__owned_reader_app";
ALTER FUNCTION "__grizzle__Owned".record_plan_verdict(text, text, text, text[]) OWNER TO "Owned__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Owned" FROM "Owned__internals";
REVOKE "Owned__internals" FROM CURRENT_USER;
CREATE FUNCTION "__grizzle__Owned".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY INVOKER AS E'BEGIN\n\tUPDATE "__grizzle__Owned".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Owned".transition(text, text) FROM PUBLIC;
CREATE VIEW "__grizzle__Owned".call_gate WITH (security_barrier = true) AS SELECT true FROM "__grizzle__Owned".accepted_contract AS g__0 WHERE false;
GRANT USAGE ON SCHEMA "__grizzle__Owned" TO "l__Owned__owned_reader_app";
GRANT SELECT (n) ON TABLE "__grizzle__Owned".cache_probe TO "l__Owned__owned_reader_app";
GRANT SELECT ON TABLE "__grizzle__Owned".call_gate TO "l__Owned__owned_reader_app";
CREATE SCHEMA "Owned";
CREATE TABLE "Owned"."Entry" ("flagged" bool CONSTRAINT "flagged__not_null" NOT NULL, "identifier" text CONSTRAINT "identifier__not_null" NOT NULL, "kind" int8 CONSTRAINT "kind__not_null" NOT NULL, CONSTRAINT "Entry__pkey" PRIMARY KEY ("identifier"), CONSTRAINT "identifier__bytes__check" CHECK (pg_catalog.octet_length("identifier") <= 256), CONSTRAINT "identifier__nfc__check" CHECK ("identifier" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "Owned"."EntryOwner" ("identifier" text CONSTRAINT "identifier__not_null" NOT NULL, "owner" text CONSTRAINT "owner__not_null" NOT NULL, CONSTRAINT "EntryOwner__pkey" PRIMARY KEY ("identifier"), CONSTRAINT "identifier__bytes__check" CHECK (pg_catalog.octet_length("identifier") <= 256), CONSTRAINT "identifier__nfc__check" CHECK ("identifier" IS NFC NORMALIZED), CONSTRAINT "owner__bytes__check" CHECK (pg_catalog.octet_length("owner") <= 256), CONSTRAINT "owner__nfc__check" CHECK ("owner" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "Owned"."Blocked" ("identifier" text CONSTRAINT "identifier__not_null" NOT NULL, CONSTRAINT "Blocked__pkey" PRIMARY KEY ("identifier"), CONSTRAINT "identifier__bytes__check" CHECK (pg_catalog.octet_length("identifier") <= 256), CONSTRAINT "identifier__nfc__check" CHECK ("identifier" IS NFC NORMALIZED)) USING heap;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
CREATE INDEX "Entry__flagged__idx" ON "Owned"."Entry" USING btree ("flagged");
CREATE INDEX "Entry__kind__idx" ON "Owned"."Entry" USING btree ("kind");
CREATE INDEX "EntryOwner__owner__idx" ON "Owned"."EntryOwner" USING btree ("owner");
=======
CREATE INDEX "Entry__kind__idx" ON "Owned"."Entry" USING btree ("kind");
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CREATE INDEX "Entry__kind__idx" ON "Owned"."Entry" USING btree ("kind");
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
CREATE INDEX "Entry__kind__idx" ON "Owned"."Entry" USING btree ("kind");
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ALTER TABLE "Owned"."Blocked" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Owned"."Entry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Owned"."EntryOwner" ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA "Owned" TO "r__Owned__owned_reader_app_reader";
GRANT SELECT ("identifier") ON TABLE "Owned"."Blocked" TO "r__Owned__owned_reader_app_reader";
CREATE POLICY "owned_reader_app_reader__select__policy" ON "Owned"."Blocked" AS PERMISSIVE FOR SELECT TO "r__Owned__owned_reader_app_reader" USING (true);
GRANT SELECT ("flagged") ON TABLE "Owned"."Entry" TO "r__Owned__owned_reader_app_reader";
GRANT SELECT ("identifier") ON TABLE "Owned"."Entry" TO "r__Owned__owned_reader_app_reader";
GRANT SELECT ("kind") ON TABLE "Owned"."Entry" TO "r__Owned__owned_reader_app_reader";
CREATE POLICY "owned_reader_app_reader__select__policy" ON "Owned"."Entry" AS PERMISSIVE FOR SELECT TO "r__Owned__owned_reader_app_reader" USING (true);
GRANT SELECT ("identifier") ON TABLE "Owned"."EntryOwner" TO "r__Owned__owned_reader_app_reader";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
GRANT SELECT ("owner") ON TABLE "Owned"."EntryOwner" TO "r__Owned__owned_reader_app_reader";
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE POLICY "owned_reader_app_reader__select__policy" ON "Owned"."EntryOwner" AS PERMISSIVE FOR SELECT TO "r__Owned__owned_reader_app_reader" USING (true);
