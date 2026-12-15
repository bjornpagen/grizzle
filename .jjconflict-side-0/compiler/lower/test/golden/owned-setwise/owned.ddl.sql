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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
CREATE TABLE "Owned"."EntryOwner" ("identifier" text CONSTRAINT "identifier__not_null" NOT NULL, "kind" int8 CONSTRAINT "kind__not_null" NOT NULL, "owner" text CONSTRAINT "owner__not_null" NOT NULL, CONSTRAINT "EntryOwner__pkey" PRIMARY KEY ("identifier"), CONSTRAINT "identifier__bytes__check" CHECK (pg_catalog.octet_length("identifier") <= 256), CONSTRAINT "identifier__nfc__check" CHECK ("identifier" IS NFC NORMALIZED), CONSTRAINT "owner__bytes__check" CHECK (pg_catalog.octet_length("owner") <= 256), CONSTRAINT "owner__nfc__check" CHECK ("owner" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "Owned"."Note" ("identifier" text CONSTRAINT "identifier__not_null" NOT NULL, CONSTRAINT "Note__pkey" PRIMARY KEY ("identifier"), CONSTRAINT "identifier__bytes__check" CHECK (pg_catalog.octet_length("identifier") <= 256), CONSTRAINT "identifier__nfc__check" CHECK ("identifier" IS NFC NORMALIZED)) USING heap;
CREATE INDEX "Entry__kind__identifier__idx" ON "Owned"."Entry" USING btree ("kind", "identifier");
CREATE INDEX "Entry__kind__flagged__identifier__idx" ON "Owned"."Entry" USING btree ("kind", "flagged", "identifier");
CREATE INDEX "EntryOwner__kind__owner__identifier__idx" ON "Owned"."EntryOwner" USING btree ("kind", "owner", "identifier");
ALTER TABLE "Owned"."Entry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Owned"."EntryOwner" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Owned"."Note" ENABLE ROW LEVEL SECURITY;
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE TABLE "Owned"."OwnerClaim" ("identifier" text CONSTRAINT "identifier__not_null" NOT NULL, "kind" int8 CONSTRAINT "kind__not_null" NOT NULL, "owner" text CONSTRAINT "owner__not_null" NOT NULL, CONSTRAINT "OwnerClaim__pkey" PRIMARY KEY ("identifier"), CONSTRAINT "identifier__bytes__check" CHECK (pg_catalog.octet_length("identifier") <= 256), CONSTRAINT "identifier__nfc__check" CHECK ("identifier" IS NFC NORMALIZED), CONSTRAINT "owner__bytes__check" CHECK (pg_catalog.octet_length("owner") <= 256), CONSTRAINT "owner__nfc__check" CHECK ("owner" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "Owned"."Note" ("identifier" text CONSTRAINT "identifier__not_null" NOT NULL, CONSTRAINT "Note__pkey" PRIMARY KEY ("identifier"), CONSTRAINT "identifier__bytes__check" CHECK (pg_catalog.octet_length("identifier") <= 256), CONSTRAINT "identifier__nfc__check" CHECK ("identifier" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "Owned"."OwnerReleased" ("identifier" text CONSTRAINT "identifier__not_null" NOT NULL, CONSTRAINT "OwnerReleased__pkey" PRIMARY KEY ("identifier"), CONSTRAINT "identifier__bytes__check" CHECK (pg_catalog.octet_length("identifier") <= 256), CONSTRAINT "identifier__nfc__check" CHECK ("identifier" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "Owned"."LiveOwner" ("identifier" text CONSTRAINT "identifier__not_null" NOT NULL, "kind" int8 CONSTRAINT "kind__not_null" NOT NULL, "owner" text CONSTRAINT "owner__not_null" NOT NULL, CONSTRAINT "LiveOwner__pkey" PRIMARY KEY ("identifier"), CONSTRAINT "identifier__bytes__check" CHECK (pg_catalog.octet_length("identifier") <= 256), CONSTRAINT "identifier__nfc__check" CHECK ("identifier" IS NFC NORMALIZED), CONSTRAINT "owner__bytes__check" CHECK (pg_catalog.octet_length("owner") <= 256), CONSTRAINT "owner__nfc__check" CHECK ("owner" IS NFC NORMALIZED)) USING heap;
INSERT INTO "Owned"."LiveOwner" ("identifier", "kind", "owner") SELECT g__0."identifier" AS "identifier", g__0."kind" AS "kind", g__0."owner" AS "owner" FROM "Owned"."OwnerClaim" AS g__0 WHERE NOT EXISTS (SELECT 1 FROM "Owned"."OwnerReleased" AS g__1 WHERE g__1."identifier" = g__0."identifier");
CREATE INDEX "Entry__kind__identifier__idx" ON "Owned"."Entry" USING btree ("kind", "identifier");
CREATE INDEX "Entry__kind__flagged__identifier__idx" ON "Owned"."Entry" USING btree ("kind", "flagged", "identifier");
CREATE INDEX "LiveOwner__kind__owner__identifier__idx" ON "Owned"."LiveOwner" USING btree ("kind", "owner", "identifier");
ALTER TABLE "Owned"."Entry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Owned"."LiveOwner" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Owned"."Note" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Owned"."OwnerClaim" ENABLE ROW LEVEL SECURITY;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT USAGE ON SCHEMA "Owned" TO "r__Owned__owned_reader_app_reader";
GRANT USAGE ON SCHEMA "Owned" TO "w__Owned__owned_reader_app_reader";
GRANT SELECT ("flagged") ON TABLE "Owned"."Entry" TO "r__Owned__owned_reader_app_reader";
GRANT SELECT ("identifier") ON TABLE "Owned"."Entry" TO "r__Owned__owned_reader_app_reader";
GRANT SELECT ("kind") ON TABLE "Owned"."Entry" TO "r__Owned__owned_reader_app_reader";
CREATE POLICY "owned_reader_app_reader__select__policy" ON "Owned"."Entry" AS PERMISSIVE FOR SELECT TO "r__Owned__owned_reader_app_reader" USING (true);
GRANT SELECT ("flagged") ON TABLE "Owned"."Entry" TO "w__Owned__owned_reader_app_reader";
GRANT SELECT ("identifier") ON TABLE "Owned"."Entry" TO "w__Owned__owned_reader_app_reader";
GRANT SELECT ("kind") ON TABLE "Owned"."Entry" TO "w__Owned__owned_reader_app_reader";
CREATE POLICY "owned_reader_app_reader__writer_select__policy" ON "Owned"."Entry" AS PERMISSIVE FOR SELECT TO "w__Owned__owned_reader_app_reader" USING (true);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
GRANT SELECT ("identifier") ON TABLE "Owned"."EntryOwner" TO "r__Owned__owned_reader_app_reader";
GRANT SELECT ("kind") ON TABLE "Owned"."EntryOwner" TO "r__Owned__owned_reader_app_reader";
GRANT SELECT ("owner") ON TABLE "Owned"."EntryOwner" TO "r__Owned__owned_reader_app_reader";
CREATE POLICY "owned_reader_app_reader__select__policy" ON "Owned"."EntryOwner" AS PERMISSIVE FOR SELECT TO "r__Owned__owned_reader_app_reader" USING (true);
GRANT SELECT ("identifier") ON TABLE "Owned"."EntryOwner" TO "w__Owned__owned_reader_app_reader";
GRANT SELECT ("owner") ON TABLE "Owned"."EntryOwner" TO "w__Owned__owned_reader_app_reader";
GRANT SELECT ("kind") ON TABLE "Owned"."EntryOwner" TO "w__Owned__owned_reader_app_reader";
CREATE POLICY "owned_reader_app_reader__writer_select__policy" ON "Owned"."EntryOwner" AS PERMISSIVE FOR SELECT TO "w__Owned__owned_reader_app_reader" USING (true);
GRANT INSERT ("identifier") ON TABLE "Owned"."EntryOwner" TO "w__Owned__owned_reader_app_reader";
GRANT INSERT ("kind") ON TABLE "Owned"."EntryOwner" TO "w__Owned__owned_reader_app_reader";
GRANT INSERT ("owner") ON TABLE "Owned"."EntryOwner" TO "w__Owned__owned_reader_app_reader";
CREATE POLICY "owned_reader_app_reader__insert__policy" ON "Owned"."EntryOwner" AS PERMISSIVE FOR INSERT TO "w__Owned__owned_reader_app_reader" WITH CHECK (true);
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT SELECT ("identifier") ON TABLE "Owned"."LiveOwner" TO "r__Owned__owned_reader_app_reader";
GRANT SELECT ("kind") ON TABLE "Owned"."LiveOwner" TO "r__Owned__owned_reader_app_reader";
GRANT SELECT ("owner") ON TABLE "Owned"."LiveOwner" TO "r__Owned__owned_reader_app_reader";
CREATE POLICY "owned_reader_app_reader__select__policy" ON "Owned"."LiveOwner" AS PERMISSIVE FOR SELECT TO "r__Owned__owned_reader_app_reader" USING (true);
GRANT SELECT ("identifier") ON TABLE "Owned"."LiveOwner" TO "w__Owned__owned_reader_app_reader";
GRANT SELECT ("owner") ON TABLE "Owned"."LiveOwner" TO "w__Owned__owned_reader_app_reader";
CREATE POLICY "owned_reader_app_reader__writer_select__policy" ON "Owned"."LiveOwner" AS PERMISSIVE FOR SELECT TO "w__Owned__owned_reader_app_reader" USING (true);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT SELECT ("identifier") ON TABLE "Owned"."Note" TO "w__Owned__owned_reader_app_reader";
CREATE POLICY "owned_reader_app_reader__writer_select__policy" ON "Owned"."Note" AS PERMISSIVE FOR SELECT TO "w__Owned__owned_reader_app_reader" USING (true);
GRANT INSERT ("identifier") ON TABLE "Owned"."Note" TO "w__Owned__owned_reader_app_reader";
CREATE POLICY "owned_reader_app_reader__insert__policy" ON "Owned"."Note" AS PERMISSIVE FOR INSERT TO "w__Owned__owned_reader_app_reader" WITH CHECK (true);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
GRANT "Owned__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Owned" TO "Owned__internals";
<<<<<<< 60de2421193d6abcb91077c81923bc8b88e699db:.jjconflict-side-0/compiler/lower/test/golden/owned-setwise/owned.ddl.sql
CREATE FUNCTION "__grizzle__Owned".j__cyaacj4guxoxa45plt6kll2autuximgm6lzqa53au6b3vrmsnjfa(p__1 int8, p__2 text, p__3 text[], p__4 int8[], p__5 text[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0 g__1) NO_GATHER(g__0) INDEX_SCAN(g__1 "Owned"."Entry__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."identifier")::text ORDER BY ROW(__v."identifier")::text), ''{}'') INTO __keys FROM (SELECT g__0."identifier" AS "identifier" FROM unnest($3, $4, $5) AS g__0("identifier", "kind", "owner") WHERE NOT EXISTS (SELECT 1 FROM "Owned"."Entry" AS g__1 WHERE g__1."identifier" = g__0."identifier" AND g__1."kind" = g__0."kind")) AS __v;\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Owned".j__cyaacj4guxoxa45plt6kll2autuximgm6lzqa53au6b3vrmsnjfa(int8, text, text[], int8[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Owned".j__cyaacj4guxoxa45plt6kll2autuximgm6lzqa53au6b3vrmsnjfa(int8, text, text[], int8[], text[]) TO "w__Owned__owned_reader_app_reader";
ALTER FUNCTION "__grizzle__Owned".j__cyaacj4guxoxa45plt6kll2autuximgm6lzqa53au6b3vrmsnjfa(int8, text, text[], int8[], text[]) OWNER TO "Owned__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Owned" FROM "Owned__internals";
REVOKE "Owned__internals" FROM CURRENT_USER;
=======
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT SELECT ("identifier") ON TABLE "Owned"."OwnerClaim" TO "w__Owned__owned_reader_app_reader";
GRANT SELECT ("kind") ON TABLE "Owned"."OwnerClaim" TO "w__Owned__owned_reader_app_reader";
GRANT SELECT ("owner") ON TABLE "Owned"."OwnerClaim" TO "w__Owned__owned_reader_app_reader";
CREATE POLICY "owned_reader_app_reader__writer_select__policy" ON "Owned"."OwnerClaim" AS PERMISSIVE FOR SELECT TO "w__Owned__owned_reader_app_reader" USING (true);
GRANT INSERT ("identifier") ON TABLE "Owned"."OwnerClaim" TO "w__Owned__owned_reader_app_reader";
GRANT INSERT ("kind") ON TABLE "Owned"."OwnerClaim" TO "w__Owned__owned_reader_app_reader";
GRANT INSERT ("owner") ON TABLE "Owned"."OwnerClaim" TO "w__Owned__owned_reader_app_reader";
CREATE POLICY "owned_reader_app_reader__insert__policy" ON "Owned"."OwnerClaim" AS PERMISSIVE FOR INSERT TO "w__Owned__owned_reader_app_reader" WITH CHECK (true);
CREATE TYPE "__grizzle__Owned".t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea AS ("identifier" text, "kind" int8, "owner" text);
CREATE TYPE "__grizzle__Owned".t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa AS ("identifier" text);
GRANT "Owned__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Owned" TO "Owned__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Owned".w__v6zkr6sm4xekvwzdo5dkywfxtjin37nii43r6diorxnuipnc2adq(p__0 text[]) RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__n bigint;\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSELECT count(*) INTO __n FROM (SELECT pg_catalog.pg_advisory_xact_lock(g__1.c__0) FROM (SELECT DISTINCT pg_catalog.hashtextextended(E''Owned.LiveOwner'' || ROW(g__0."identifier")::text, 0) AS c__0 FROM unnest($1) AS g__0("identifier")) AS g__1 ORDER BY g__1.c__0 OFFSET 0) AS __c;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@q__4 (g__1@q__4 g__2@q__4)) NO_GATHER(g__0@q__4) INDEX_SCAN(g__1@q__4 "Owned"."OwnerClaim__pkey") NO_GATHER(g__1@q__4) INDEX_SCAN(g__2@q__4 "Owned"."OwnerReleased__pkey") NO_GATHER(g__2@q__4) NESTED_LOOP_PLAIN(g__2@q__4) NESTED_LOOP_PLAIN((g__1@q__4 g__2@q__4)) JOIN_ORDER(q__4 g__3) NESTED_LOOP_PLAIN(g__3) INDEX_SCAN(g__3 "Owned"."LiveOwner__pkey") NO_GATHER(q__4) NO_GATHER(g__3)'';\n\tDELETE FROM "Owned"."LiveOwner" AS g__3 USING (SELECT g__0."identifier" AS "identifier" FROM unnest($1) AS g__0("identifier") WHERE NOT EXISTS (SELECT 1 FROM "Owned"."OwnerClaim" AS g__1 WHERE NOT EXISTS (SELECT 1 FROM "Owned"."OwnerReleased" AS g__2 WHERE g__2."identifier" = g__1."identifier") AND g__1."identifier" = g__0."identifier") OFFSET 0) AS q__4 WHERE g__3."identifier" = q__4."identifier";\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@q__4 g__1@q__4 g__2@q__4) NO_GATHER(g__0@q__4) INDEX_SCAN(g__1@q__4 "Owned"."OwnerClaim__pkey") NO_GATHER(g__1@q__4) NESTED_LOOP_PLAIN(g__1@q__4) INDEX_SCAN(g__2@q__4 "Owned"."OwnerReleased__pkey") NO_GATHER(g__2@q__4) NESTED_LOOP_PLAIN(g__2@q__4) JOIN_ORDER(q__4 g__3) NESTED_LOOP_PLAIN(g__3) INDEX_SCAN(g__3 "Owned"."LiveOwner__pkey") NO_GATHER(q__4) NO_GATHER(g__3)'';\n\tUPDATE "Owned"."LiveOwner" AS g__3 SET "kind" = q__4."kind", "owner" = q__4."owner" FROM (SELECT g__1."identifier" AS "identifier", g__1."kind" AS "kind", g__1."owner" AS "owner" FROM unnest($1) AS g__0("identifier") JOIN "Owned"."OwnerClaim" AS g__1 ON g__0."identifier" = g__1."identifier" WHERE NOT EXISTS (SELECT 1 FROM "Owned"."OwnerReleased" AS g__2 WHERE g__2."identifier" = g__1."identifier") OFFSET 0) AS q__4 WHERE g__3."identifier" = q__4."identifier" AND pg_catalog.record_image_ne(ROW(g__3."kind", g__3."owner"), ROW(q__4."kind", q__4."owner"));\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@q__5 g__1@q__5 g__2@q__5 g__3@q__5) NO_GATHER(g__0@q__5) INDEX_SCAN(g__1@q__5 "Owned"."OwnerClaim__pkey") NO_GATHER(g__1@q__5) NESTED_LOOP_PLAIN(g__1@q__5) INDEX_SCAN(g__2@q__5 "Owned"."OwnerReleased__pkey") NO_GATHER(g__2@q__5) NESTED_LOOP_PLAIN(g__2@q__5) INDEX_SCAN(g__3@q__5 "Owned"."LiveOwner__pkey") NO_GATHER(g__3@q__5) NESTED_LOOP_PLAIN(g__3@q__5) NO_GATHER(q__5)'';\n\tINSERT INTO "Owned"."LiveOwner" AS g__4 ("identifier", "kind", "owner") SELECT * FROM (SELECT g__1."identifier" AS "identifier", g__1."kind" AS "kind", g__1."owner" AS "owner" FROM unnest($1) AS g__0("identifier") JOIN "Owned"."OwnerClaim" AS g__1 ON g__0."identifier" = g__1."identifier" WHERE NOT EXISTS (SELECT 1 FROM "Owned"."OwnerReleased" AS g__2 WHERE g__2."identifier" = g__1."identifier") AND NOT EXISTS (SELECT 1 FROM "Owned"."LiveOwner" AS g__3 WHERE g__3."identifier" = g__1."identifier") OFFSET 0) AS q__5;\n\tSET LOCAL pg_plan_advice.advice = E'''';\nEXCEPTION WHEN OTHERS THEN\n\tRAISE EXCEPTION USING ERRCODE = SQLSTATE, MESSAGE = ''grizzle: a stored relation''''s maintenance failed'';\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Owned".w__v6zkr6sm4xekvwzdo5dkywfxtjin37nii43r6diorxnuipnc2adq(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Owned".w__v6zkr6sm4xekvwzdo5dkywfxtjin37nii43r6diorxnuipnc2adq(text[]) TO "w__Owned__owned_reader_app_reader";
ALTER FUNCTION "__grizzle__Owned".w__v6zkr6sm4xekvwzdo5dkywfxtjin37nii43r6diorxnuipnc2adq(text[]) OWNER TO "Owned__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Owned" FROM "Owned__internals";
REVOKE "Owned__internals" FROM CURRENT_USER;
GRANT "Owned__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Owned" TO "Owned__internals";
CREATE FUNCTION "__grizzle__Owned".j__hjnibc4qo66tqdv5lg2rvq7z6g3f7fm4ekc2twffqehdmbp47moq(p__3 "__grizzle__Owned".t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v g__2@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Owned"."OwnerReleased__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) INDEX_SCAN(g__2@__v "Owned"."Entry__pkey") NO_GATHER(g__2@__v) NESTED_LOOP_PLAIN(g__2@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."identifier")::text ORDER BY ROW(__v."identifier")::text), ''{}'') INTO __keys FROM (SELECT g__0."identifier" AS "identifier" FROM unnest($1) AS g__0("identifier", "kind", "owner") WHERE NOT EXISTS (SELECT 1 FROM "Owned"."OwnerReleased" AS g__1 WHERE g__1."identifier" = g__0."identifier") AND NOT EXISTS (SELECT 1 FROM "Owned"."Entry" AS g__2 WHERE g__2."identifier" = g__0."identifier" AND g__2."kind" = g__0."kind") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Owned".j__hjnibc4qo66tqdv5lg2rvq7z6g3f7fm4ekc2twffqehdmbp47moq("__grizzle__Owned".t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Owned".j__hjnibc4qo66tqdv5lg2rvq7z6g3f7fm4ekc2twffqehdmbp47moq("__grizzle__Owned".t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea[]) TO "w__Owned__owned_reader_app_reader";
ALTER FUNCTION "__grizzle__Owned".j__hjnibc4qo66tqdv5lg2rvq7z6g3f7fm4ekc2twffqehdmbp47moq("__grizzle__Owned".t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea[]) OWNER TO "Owned__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Owned" FROM "Owned__internals";
REVOKE "Owned__internals" FROM CURRENT_USER;
GRANT USAGE ON SCHEMA "__grizzle__Owned" TO "w__Owned__owned_reader_app_reader";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> da0fb6baac62ab82a6212d525dbbaa3b8d8d18d5:compiler/lower/test/golden/owned-setwise/owned.ddl.sql
GRANT USAGE ON SCHEMA "Owned" TO "Owned__internals";
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT USAGE ON SCHEMA "Owned" TO "Owned__internals";
GRANT SELECT ("identifier") ON TABLE "Owned"."LiveOwner" TO "Owned__internals";
GRANT SELECT ("kind") ON TABLE "Owned"."LiveOwner" TO "Owned__internals";
GRANT SELECT ("owner") ON TABLE "Owned"."LiveOwner" TO "Owned__internals";
CREATE POLICY "internals__maintain_select__policy" ON "Owned"."LiveOwner" AS PERMISSIVE FOR SELECT TO "Owned__internals" USING (true);
GRANT SELECT ("identifier") ON TABLE "Owned"."OwnerClaim" TO "Owned__internals";
GRANT SELECT ("kind") ON TABLE "Owned"."OwnerClaim" TO "Owned__internals";
GRANT SELECT ("owner") ON TABLE "Owned"."OwnerClaim" TO "Owned__internals";
CREATE POLICY "internals__maintain_select__policy" ON "Owned"."OwnerClaim" AS PERMISSIVE FOR SELECT TO "Owned__internals" USING (true);
GRANT SELECT ("identifier") ON TABLE "Owned"."OwnerReleased" TO "Owned__internals";
GRANT INSERT ("identifier") ON TABLE "Owned"."LiveOwner" TO "Owned__internals";
GRANT INSERT ("kind") ON TABLE "Owned"."LiveOwner" TO "Owned__internals";
GRANT INSERT ("owner") ON TABLE "Owned"."LiveOwner" TO "Owned__internals";
GRANT UPDATE ("kind") ON TABLE "Owned"."LiveOwner" TO "Owned__internals";
GRANT UPDATE ("owner") ON TABLE "Owned"."LiveOwner" TO "Owned__internals";
GRANT DELETE ON TABLE "Owned"."LiveOwner" TO "Owned__internals";
CREATE POLICY "internals__maintain_insert__policy" ON "Owned"."LiveOwner" AS PERMISSIVE FOR INSERT TO "Owned__internals" WITH CHECK (true);
CREATE POLICY "internals__maintain_update__policy" ON "Owned"."LiveOwner" AS PERMISSIVE FOR UPDATE TO "Owned__internals" USING (true) WITH CHECK (true);
CREATE POLICY "internals__maintain_delete__policy" ON "Owned"."LiveOwner" AS PERMISSIVE FOR DELETE TO "Owned__internals" USING (true);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT SELECT ("flagged") ON TABLE "Owned"."Entry" TO "Owned__internals";
GRANT SELECT ("identifier") ON TABLE "Owned"."Entry" TO "Owned__internals";
GRANT SELECT ("kind") ON TABLE "Owned"."Entry" TO "Owned__internals";
CREATE POLICY "internals__maintain_select__policy" ON "Owned"."Entry" AS PERMISSIVE FOR SELECT TO "Owned__internals" USING (true);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
GRANT USAGE ON SCHEMA "__grizzle__Owned" TO "w__Owned__owned_reader_app_reader";
GRANT USAGE ON SCHEMA "__grizzle__Owned" TO "r__Owned__owned_reader_app_reader";
GRANT "w__Owned__owned_reader_app_reader" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Owned" TO "w__Owned__owned_reader_app_reader";
<<<<<<< b2786255986217be40918c801099ad0c28f91159:.jjconflict-side-0/compiler/lower/test/golden/owned-setwise/owned.ddl.sql
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/owned-setwise/owned.ddl.sql
<<<<<<< 60de2421193d6abcb91077c81923bc8b88e699db:.jjconflict-side-0/compiler/lower/test/golden/owned-setwise/owned.ddl.sql
CREATE FUNCTION "__grizzle__Owned".w__ki5tsjuvi4zckc63zqlvczkinkcd5llwq67vefju6oshghdignqa(p__1 int8, p__2 text, p__3 text[], p__4 int8[], p__5 text[], OUT o__0 xid8, OUT o__1 text[]) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__r record;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__3), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__3) <> cardinality(p__3) OR EXISTS (SELECT FROM pg_catalog.unnest(p__3) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__4), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__4) <> cardinality(p__3) OR EXISTS (SELECT FROM pg_catalog.unnest(p__4) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__5), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__5) <> cardinality(p__3) OR EXISTS (SELECT FROM pg_catalog.unnest(p__5) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tFOR __lock IN SELECT __d.__id, __d.__x, count(*) OVER () AS __ns FROM (SELECT DISTINCT ON (__k.__id) __k.__id, __k.__x FROM (SELECT __l.__id AS __id, true AS __x FROM (SELECT 590367052237234975::int8) AS __l(__id)) AS __k ORDER BY __k.__id, __k.__x DESC) AS __d ORDER BY __d.__id LOOP\n\t\tIF __lock.__ns + 3 > current_setting(''max_locks_per_transaction'')::int4 THEN\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''GZ005'', MESSAGE = ''grizzle: the call''''s locks pass its transaction''''s share of the lock table'', DETAIL = (__lock.__ns + 3)::text;\n\t\tEND IF;\n\t\tIF __lock.__x THEN PERFORM pg_advisory_xact_lock(__lock.__id); ELSE PERFORM pg_advisory_xact_lock_shared(__lock.__id); END IF;\n\tEND LOOP;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0)'';\n\tINSERT INTO "Owned"."EntryOwner" AS g__1 ("identifier", "kind", "owner") SELECT g__0."identifier" AS "identifier", g__0."kind" AS "kind", g__0."owner" AS "owner" FROM unnest($3, $4, $5) AS g__0("identifier", "kind", "owner") ORDER BY g__0."identifier" ON CONFLICT ("identifier") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0 g__1) NO_GATHER(g__0) INDEX_SCAN(g__1 "Owned"."EntryOwner__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."identifier")::text ORDER BY ROW(__v."identifier")::text), ''{}'') INTO __keys FROM (SELECT g__0."identifier" AS "identifier" FROM unnest($3, $4, $5) AS g__0("identifier", "kind", "owner") JOIN "Owned"."EntryOwner" AS g__1 ON g__1."identifier" = g__0."identifier" AND (g__1."kind" <> g__0."kind" OR g__1."owner" <> g__0."owner")) AS __v;\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''EntryOwner__pkey'', MESSAGE = E''EntryOwner__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__Owned".j__cyaacj4guxoxa45plt6kll2autuximgm6lzqa53au6b3vrmsnjfa($1, $2, $3, $4, $5);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''ownedEntryOfItsKind'', MESSAGE = E''ownedEntryOfItsKind'', DETAIL = __keys::text;\n\tEND IF;\n\to__1 := ''{}'';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0 g__1) INDEX_SCAN(g__0 "Owned"."Entry__kind__identifier__idx") NO_GATHER(g__0) INDEX_SCAN(g__1 "Owned"."EntryOwner__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1)'';\n\tFOR __r IN SELECT g__0."identifier" AS "identifier" FROM "Owned"."Entry" AS g__0 JOIN "Owned"."EntryOwner" AS g__1 ON g__1."identifier" = g__0."identifier" AND g__1."owner" = $2 WHERE g__0."kind" = $1 ORDER BY g__0."identifier" LIMIT 3::int8 LOOP\n\t\to__1 := o__1 || __r."identifier";\n\tEND LOOP;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Owned".w__ki5tsjuvi4zckc63zqlvczkinkcd5llwq67vefju6oshghdignqa(int8, text, text[], int8[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Owned".w__ki5tsjuvi4zckc63zqlvczkinkcd5llwq67vefju6oshghdignqa(int8, text, text[], int8[], text[]) TO "r__Owned__owned_reader_app_reader";
ALTER FUNCTION "__grizzle__Owned".w__ki5tsjuvi4zckc63zqlvczkinkcd5llwq67vefju6oshghdignqa(int8, text, text[], int8[], text[]) OWNER TO "w__Owned__owned_reader_app_reader";
=======
=======
GRANT USAGE ON SCHEMA "__grizzle__Owned" TO "r__Owned__owned_reader_app_reader";
GRANT "w__Owned__owned_reader_app_reader" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Owned" TO "w__Owned__owned_reader_app_reader";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
CREATE FUNCTION "__grizzle__Owned".w__3ywjeix7eablq63g62pujx452ueisglmg3gwlhthsdpfr6grbs7a(p__1 int8, p__2 text, p__3 text[], p__4 int8[], p__5 text[], OUT o__0 xid8, OUT o__1 text[]) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__r record;\n\t__p pg_catalog.refcursor;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__3), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__3) <> cardinality(p__3) OR EXISTS (SELECT FROM pg_catalog.unnest(p__3) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__4), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__4) <> cardinality(p__3) OR EXISTS (SELECT FROM pg_catalog.unnest(p__4) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__5), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__5) <> cardinality(p__3) OR EXISTS (SELECT FROM pg_catalog.unnest(p__5) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tFOR __lock IN SELECT __d.__id, __d.__x, count(*) OVER () AS __ns FROM (SELECT DISTINCT ON (__k.__id) __k.__id, __k.__x FROM (SELECT __l.__id AS __id, true AS __x FROM (SELECT (-698201596551720685)::int8) AS __l(__id)) AS __k ORDER BY __k.__id, __k.__x DESC) AS __d ORDER BY __d.__id LOOP\n\t\tIF __lock.__ns + 3 > current_setting(''max_locks_per_transaction'')::int4 THEN\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''GZ005'', MESSAGE = ''grizzle: the call''''s locks pass its transaction''''s share of the lock table'', DETAIL = (__lock.__ns + 3)::text;\n\t\tEND IF;\n\t\tIF __lock.__x THEN PERFORM pg_advisory_xact_lock(__lock.__id); ELSE PERFORM pg_advisory_xact_lock_shared(__lock.__id); END IF;\n\tEND LOOP;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Owned"."OwnerClaim" AS g__1 ("identifier", "kind", "owner") SELECT * FROM (SELECT g__0."identifier" AS "identifier", g__0."kind" AS "kind", g__0."owner" AS "owner" FROM unnest($3, $4, $5) AS g__0("identifier", "kind", "owner") ORDER BY g__0."identifier" OFFSET 0) AS q__2 ON CONFLICT ("identifier") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(g__1@__c) NO_GATHER(__c)'';\n\tWITH q__2 AS MATERIALIZED (SELECT DISTINCT g__0."identifier" AS "identifier" FROM unnest($3, $4, $5) AS g__0("identifier", "kind", "owner")) SELECT count(*) INTO __n FROM (SELECT "__grizzle__Owned".w__v6zkr6sm4xekvwzdo5dkywfxtjin37nii43r6diorxnuipnc2adq(coalesce(array_agg(g__1."identifier" ORDER BY g__1."identifier"), ''{}''::text[])) FROM q__2 AS g__1 OFFSET 0) AS __c;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Owned"."OwnerClaim__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."identifier")::text ORDER BY ROW(__v."identifier")::text), ''{}'') INTO __keys FROM (SELECT g__0."identifier" AS "identifier" FROM unnest($3, $4, $5) AS g__0("identifier", "kind", "owner") JOIN "Owned"."OwnerClaim" AS g__1 ON g__1."identifier" = g__0."identifier" AND (g__1."kind" <> g__0."kind" OR g__1."owner" <> g__0."owner") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''OwnerClaim__pkey'', MESSAGE = E''OwnerClaim__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__Owned".j__oyhwexdrhlaomfhdowjtdjidg3c6nv6kbzkeugoysqpkinpvlqyq($1, $2, $3, $4, $5);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''ownedEntryOfItsKind'', MESSAGE = E''ownedEntryOfItsKind'', DETAIL = __keys::text;\n\tEND IF;\n\to__1 := ''{}'';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0 g__1) INDEX_SCAN(g__0 "Owned"."Entry__kind__identifier__idx") NO_GATHER(g__0) INDEX_SCAN(g__1 "Owned"."LiveOwner__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1) SEMIJOIN_NON_UNIQUE(g__1)'';\n\tOPEN __p NO SCROLL FOR SELECT g__0."identifier" AS "identifier" FROM "Owned"."Entry" AS g__0 WHERE g__0."kind" = $1 AND EXISTS (SELECT 1 FROM "Owned"."LiveOwner" AS g__1 WHERE g__1."identifier" = g__0."identifier" AND g__1."owner" = $2) ORDER BY g__0."identifier" LIMIT 3::int8;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tLOOP\n\t\tFETCH __p INTO __r;\n\t\tEXIT WHEN NOT FOUND;\n\t\to__1 := o__1 || __r."identifier";\n\tEND LOOP;\n\tCLOSE __p;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Owned".w__3ywjeix7eablq63g62pujx452ueisglmg3gwlhthsdpfr6grbs7a(int8, text, text[], int8[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Owned".w__3ywjeix7eablq63g62pujx452ueisglmg3gwlhthsdpfr6grbs7a(int8, text, text[], int8[], text[]) TO "r__Owned__owned_reader_app_reader";
ALTER FUNCTION "__grizzle__Owned".w__3ywjeix7eablq63g62pujx452ueisglmg3gwlhthsdpfr6grbs7a(int8, text, text[], int8[], text[]) OWNER TO "w__Owned__owned_reader_app_reader";
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> da0fb6baac62ab82a6212d525dbbaa3b8d8d18d5:compiler/lower/test/golden/owned-setwise/owned.ddl.sql
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
GRANT USAGE ON SCHEMA "__grizzle__Owned" TO "r__Owned__owned_reader_app_reader";
GRANT "w__Owned__owned_reader_app_reader" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Owned" TO "w__Owned__owned_reader_app_reader";
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
GRANT USAGE ON SCHEMA "__grizzle__Owned" TO "r__Owned__owned_reader_app_reader";
GRANT "w__Owned__owned_reader_app_reader" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Owned" TO "w__Owned__owned_reader_app_reader";
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Owned".w__xvajm533326ayfirgzog2qbflthgrmvupblhnqzj4wsv5m7y3ika(p__1 int8, p__2 text, p__3 "__grizzle__Owned".t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea[], OUT o__0 xid8, OUT o__1 text[]) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__r record;\n\t__p pg_catalog.refcursor;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__3), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__3) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tFOR __lock IN SELECT __d.__id, __d.__x, count(*) OVER () AS __ns FROM (SELECT DISTINCT ON (__k.__id) __k.__id, __k.__x FROM (SELECT __l.__id AS __id, true AS __x FROM (SELECT (-698201596551720685)::int8) AS __l(__id)) AS __k ORDER BY __k.__id, __k.__x DESC) AS __d ORDER BY __d.__id LOOP\n\t\tIF __lock.__ns + 3 > current_setting(''max_locks_per_transaction'')::int4 THEN\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''GZ005'', MESSAGE = ''grizzle: the call''''s locks pass its transaction''''s share of the lock table'', DETAIL = (__lock.__ns + 3)::text;\n\t\tEND IF;\n\t\tIF __lock.__x THEN PERFORM pg_advisory_xact_lock(__lock.__id); ELSE PERFORM pg_advisory_xact_lock_shared(__lock.__id); END IF;\n\tEND LOOP;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Owned"."OwnerClaim" AS g__1 ("identifier", "kind", "owner") SELECT * FROM (SELECT g__0."identifier" AS "identifier", g__0."kind" AS "kind", g__0."owner" AS "owner" FROM unnest($3) AS g__0("identifier", "kind", "owner") ORDER BY g__0."identifier" OFFSET 0) AS q__2 ON CONFLICT ("identifier") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(g__1@__c) NO_GATHER(__c)'';\n\tWITH q__2 AS MATERIALIZED (SELECT DISTINCT g__0."identifier" AS "identifier" FROM unnest($3) AS g__0("identifier", "kind", "owner")) SELECT count(*) INTO __n FROM (SELECT "__grizzle__Owned".w__v6zkr6sm4xekvwzdo5dkywfxtjin37nii43r6diorxnuipnc2adq(coalesce(array_agg(g__1."identifier" ORDER BY g__1."identifier"), ''{}''::text[])) FROM q__2 AS g__1 OFFSET 0) AS __c;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Owned"."OwnerClaim__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."identifier")::text ORDER BY ROW(__v."identifier")::text), ''{}'') INTO __keys FROM (SELECT g__0."identifier" AS "identifier" FROM unnest($3) AS g__0("identifier", "kind", "owner") JOIN "Owned"."OwnerClaim" AS g__1 ON g__1."identifier" = g__0."identifier" AND (g__1."kind" <> g__0."kind" OR g__1."owner" <> g__0."owner") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''OwnerClaim__pkey'', MESSAGE = E''OwnerClaim__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__Owned".j__hjnibc4qo66tqdv5lg2rvq7z6g3f7fm4ekc2twffqehdmbp47moq($3);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''ownedEntryOfItsKind'', MESSAGE = E''ownedEntryOfItsKind'', DETAIL = __keys::text;\n\tEND IF;\n\to__1 := ''{}'';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0 g__1) INDEX_SCAN(g__0 "Owned"."Entry__kind__identifier__idx") NO_GATHER(g__0) INDEX_SCAN(g__1 "Owned"."LiveOwner__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1) SEMIJOIN_NON_UNIQUE(g__1)'';\n\tOPEN __p NO SCROLL FOR SELECT g__0."identifier" AS "identifier" FROM "Owned"."Entry" AS g__0 WHERE g__0."kind" = $1 AND EXISTS (SELECT 1 FROM "Owned"."LiveOwner" AS g__1 WHERE g__1."identifier" = g__0."identifier" AND g__1."owner" = $2) ORDER BY g__0."identifier" LIMIT 3::int8;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tLOOP\n\t\tFETCH __p INTO __r;\n\t\tEXIT WHEN NOT FOUND;\n\t\to__1 := o__1 || __r."identifier";\n\tEND LOOP;\n\tCLOSE __p;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Owned".w__xvajm533326ayfirgzog2qbflthgrmvupblhnqzj4wsv5m7y3ika(int8, text, "__grizzle__Owned".t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Owned".w__xvajm533326ayfirgzog2qbflthgrmvupblhnqzj4wsv5m7y3ika(int8, text, "__grizzle__Owned".t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea[]) TO "r__Owned__owned_reader_app_reader";
ALTER FUNCTION "__grizzle__Owned".w__xvajm533326ayfirgzog2qbflthgrmvupblhnqzj4wsv5m7y3ika(int8, text, "__grizzle__Owned".t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea[]) OWNER TO "w__Owned__owned_reader_app_reader";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/owned-setwise/owned.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
=======
CREATE FUNCTION "__grizzle__Owned".w__bmjhjpt2qukdqqy7y4ehzukpbulk3couv3c2nlmolv3w35l5zy3a(p__1 int8, p__2 text, p__3 "__grizzle__Owned".t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea[], OUT o__0 xid8, OUT o__1 text[]) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__r record;\n\t__p pg_catalog.refcursor;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__3), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__3) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tFOR __lock IN SELECT __d.__id, __d.__x, count(*) OVER () AS __ns FROM (SELECT DISTINCT ON (__k.__id) __k.__id, __k.__x FROM (SELECT __l.__id AS __id, true AS __x FROM (SELECT (-698201596551720685)::int8) AS __l(__id)) AS __k ORDER BY __k.__id, __k.__x DESC) AS __d ORDER BY __d.__id LOOP\n\t\tIF __lock.__ns + 3 > current_setting(''max_locks_per_transaction'')::int4 THEN\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''GZ005'', MESSAGE = ''grizzle: the call''''s locks pass its transaction''''s share of the lock table'', DETAIL = (__lock.__ns + 3)::text;\n\t\tEND IF;\n\t\tIF __lock.__x THEN PERFORM pg_advisory_xact_lock(__lock.__id); ELSE PERFORM pg_advisory_xact_lock_shared(__lock.__id); END IF;\n\tEND LOOP;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Owned"."OwnerClaim" AS g__1 ("identifier", "kind", "owner") SELECT * FROM (SELECT g__0."identifier" AS "identifier", g__0."kind" AS "kind", g__0."owner" AS "owner" FROM unnest($3) AS g__0("identifier", "kind", "owner") ORDER BY g__0."identifier" OFFSET 0) AS q__2 ON CONFLICT DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(g__1@__c) NO_GATHER(__c)'';\n\tWITH q__2 AS MATERIALIZED (SELECT DISTINCT g__0."identifier" AS "identifier" FROM unnest($3) AS g__0("identifier", "kind", "owner")) SELECT count(*) INTO __n FROM (SELECT "__grizzle__Owned".w__v6zkr6sm4xekvwzdo5dkywfxtjin37nii43r6diorxnuipnc2adq(coalesce(array_agg(g__1."identifier" ORDER BY g__1."identifier"), ''{}''::text[])) FROM q__2 AS g__1 OFFSET 0) AS __c;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Owned"."OwnerClaim__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."identifier")::text ORDER BY ROW(__v."identifier")::text), ''{}'') INTO __keys FROM (SELECT g__0."identifier" AS "identifier" FROM unnest($3) AS g__0("identifier", "kind", "owner") JOIN "Owned"."OwnerClaim" AS g__1 ON g__1."identifier" = g__0."identifier" AND (g__1."kind" <> g__0."kind" OR g__1."owner" <> g__0."owner") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''OwnerClaim__pkey'', MESSAGE = E''OwnerClaim__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__Owned".j__hjnibc4qo66tqdv5lg2rvq7z6g3f7fm4ekc2twffqehdmbp47moq($3);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''ownedEntryOfItsKind'', MESSAGE = E''ownedEntryOfItsKind'', DETAIL = __keys::text;\n\tEND IF;\n\to__1 := ''{}'';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0 g__1) INDEX_SCAN(g__0 "Owned"."Entry__kind__identifier__idx") NO_GATHER(g__0) INDEX_SCAN(g__1 "Owned"."LiveOwner__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1) SEMIJOIN_NON_UNIQUE(g__1)'';\n\tOPEN __p NO SCROLL FOR SELECT g__0."identifier" AS "identifier" FROM "Owned"."Entry" AS g__0 WHERE g__0."kind" = $1 AND EXISTS (SELECT 1 FROM "Owned"."LiveOwner" AS g__1 WHERE g__1."identifier" = g__0."identifier" AND g__1."owner" = $2) ORDER BY g__0."identifier" LIMIT 3::int8;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tLOOP\n\t\tFETCH __p INTO __r;\n\t\tEXIT WHEN NOT FOUND;\n\t\to__1 := o__1 || __r."identifier";\n\tEND LOOP;\n\tCLOSE __p;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Owned".w__bmjhjpt2qukdqqy7y4ehzukpbulk3couv3c2nlmolv3w35l5zy3a(int8, text, "__grizzle__Owned".t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Owned".w__bmjhjpt2qukdqqy7y4ehzukpbulk3couv3c2nlmolv3w35l5zy3a(int8, text, "__grizzle__Owned".t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea[]) TO "r__Owned__owned_reader_app_reader";
ALTER FUNCTION "__grizzle__Owned".w__bmjhjpt2qukdqqy7y4ehzukpbulk3couv3c2nlmolv3w35l5zy3a(int8, text, "__grizzle__Owned".t__loamrxwqcypflt4frm2uceav6zkicxxdxhljwm5fmsmjojlyjtea[]) OWNER TO "w__Owned__owned_reader_app_reader";
>>>>>>> 2ef411545a0ae1f33b9dbb2e937f4e5bfa48be86:compiler/lower/test/golden/owned-setwise/owned.ddl.sql
REVOKE CREATE ON SCHEMA "__grizzle__Owned" FROM "w__Owned__owned_reader_app_reader";
REVOKE "w__Owned__owned_reader_app_reader" FROM CURRENT_USER;
GRANT "w__Owned__owned_reader_app_reader" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Owned" TO "w__Owned__owned_reader_app_reader";
<<<<<<< b2786255986217be40918c801099ad0c28f91159:.jjconflict-side-0/compiler/lower/test/golden/owned-setwise/owned.ddl.sql
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/owned-setwise/owned.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 60de2421193d6abcb91077c81923bc8b88e699db:.jjconflict-side-0/compiler/lower/test/golden/owned-setwise/owned.ddl.sql
CREATE FUNCTION "__grizzle__Owned".w__ozyqk2hez6bagr6i6dm26dy5kkr7mglbsacl4vu5bdkwpnvbiadq(p__1 int8, p__2 text[], p__3 text, OUT o__0 xid8, OUT o__1 text[]) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__r record;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__2) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tFOR __lock IN SELECT __d.__id, __d.__x, count(*) OVER () AS __ns FROM (SELECT DISTINCT ON (__k.__id) __k.__id, __k.__x FROM (SELECT __l.__id AS __id, false AS __x FROM (SELECT 590367052237234975::int8) AS __l(__id)) AS __k ORDER BY __k.__id, __k.__x DESC) AS __d ORDER BY __d.__id LOOP\n\t\tIF __lock.__ns + 3 > current_setting(''max_locks_per_transaction'')::int4 THEN\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''GZ005'', MESSAGE = ''grizzle: the call''''s locks pass its transaction''''s share of the lock table'', DETAIL = (__lock.__ns + 3)::text;\n\t\tEND IF;\n\t\tIF __lock.__x THEN PERFORM pg_advisory_xact_lock(__lock.__id); ELSE PERFORM pg_advisory_xact_lock_shared(__lock.__id); END IF;\n\tEND LOOP;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0)'';\n\tINSERT INTO "Owned"."Note" AS g__1 ("identifier") SELECT g__0."identifier" AS "identifier" FROM unnest($2) AS g__0("identifier") ORDER BY g__0."identifier" ON CONFLICT ("identifier") DO NOTHING;\n\to__1 := ''{}'';\n\tSET LOCAL pg_plan_advice.advice = E''INDEX_SCAN(g__0 "Owned"."EntryOwner__kind__owner__identifier__idx") NO_GATHER(g__0)'';\n\tFOR __r IN SELECT g__0."identifier" AS "identifier" FROM "Owned"."EntryOwner" AS g__0 WHERE g__0."kind" = $1 AND g__0."owner" = $3 ORDER BY g__0."identifier" LIMIT 3::int8 LOOP\n\t\to__1 := o__1 || __r."identifier";\n\tEND LOOP;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Owned".w__ozyqk2hez6bagr6i6dm26dy5kkr7mglbsacl4vu5bdkwpnvbiadq(int8, text[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Owned".w__ozyqk2hez6bagr6i6dm26dy5kkr7mglbsacl4vu5bdkwpnvbiadq(int8, text[], text) TO "r__Owned__owned_reader_app_reader";
ALTER FUNCTION "__grizzle__Owned".w__ozyqk2hez6bagr6i6dm26dy5kkr7mglbsacl4vu5bdkwpnvbiadq(int8, text[], text) OWNER TO "w__Owned__owned_reader_app_reader";
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
CREATE FUNCTION "__grizzle__Owned".w__fq3qtenuftypfzwixmo4ksdyww7snbe7pv47r63rbeo3s2hmuafq(p__1 int8, p__2 text[], p__3 text, OUT o__0 xid8, OUT o__1 text[]) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__r record;\n\t__p pg_catalog.refcursor;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__2) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Owned"."Note" AS g__1 ("identifier") SELECT * FROM (SELECT g__0."identifier" AS "identifier" FROM unnest($2) AS g__0("identifier") ORDER BY g__0."identifier" OFFSET 0) AS q__2 ON CONFLICT ("identifier") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\to__1 := ''{}'';\n\tSET LOCAL pg_plan_advice.advice = E''INDEX_SCAN(g__0 "Owned"."LiveOwner__kind__owner__identifier__idx") NO_GATHER(g__0)'';\n\tOPEN __p NO SCROLL FOR SELECT g__0."identifier" AS "identifier" FROM "Owned"."LiveOwner" AS g__0 WHERE g__0."kind" = $1 AND g__0."owner" = $3 ORDER BY g__0."identifier" LIMIT 3::int8;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tLOOP\n\t\tFETCH __p INTO __r;\n\t\tEXIT WHEN NOT FOUND;\n\t\to__1 := o__1 || __r."identifier";\n\tEND LOOP;\n\tCLOSE __p;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Owned".w__fq3qtenuftypfzwixmo4ksdyww7snbe7pv47r63rbeo3s2hmuafq(int8, text[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Owned".w__fq3qtenuftypfzwixmo4ksdyww7snbe7pv47r63rbeo3s2hmuafq(int8, text[], text) TO "r__Owned__owned_reader_app_reader";
ALTER FUNCTION "__grizzle__Owned".w__fq3qtenuftypfzwixmo4ksdyww7snbe7pv47r63rbeo3s2hmuafq(int8, text[], text) OWNER TO "w__Owned__owned_reader_app_reader";
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> da0fb6baac62ab82a6212d525dbbaa3b8d8d18d5:compiler/lower/test/golden/owned-setwise/owned.ddl.sql
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Owned".w__3capsthi7bp74voobsgq4utlpwxsnn7kh4xnwo7x6dr4jc5vwp6a(p__1 int8, p__2 "__grizzle__Owned".t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa[], p__3 text, OUT o__0 xid8, OUT o__1 text[]) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__r record;\n\t__p pg_catalog.refcursor;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Owned"."Note" AS g__1 ("identifier") SELECT * FROM (SELECT g__0."identifier" AS "identifier" FROM unnest($2) AS g__0("identifier") ORDER BY g__0."identifier" OFFSET 0) AS q__2 ON CONFLICT ("identifier") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\to__1 := ''{}'';\n\tSET LOCAL pg_plan_advice.advice = E''INDEX_SCAN(g__0 "Owned"."LiveOwner__kind__owner__identifier__idx") NO_GATHER(g__0)'';\n\tOPEN __p NO SCROLL FOR SELECT g__0."identifier" AS "identifier" FROM "Owned"."LiveOwner" AS g__0 WHERE g__0."kind" = $1 AND g__0."owner" = $3 ORDER BY g__0."identifier" LIMIT 3::int8;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tLOOP\n\t\tFETCH __p INTO __r;\n\t\tEXIT WHEN NOT FOUND;\n\t\to__1 := o__1 || __r."identifier";\n\tEND LOOP;\n\tCLOSE __p;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Owned".w__3capsthi7bp74voobsgq4utlpwxsnn7kh4xnwo7x6dr4jc5vwp6a(int8, "__grizzle__Owned".t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Owned".w__3capsthi7bp74voobsgq4utlpwxsnn7kh4xnwo7x6dr4jc5vwp6a(int8, "__grizzle__Owned".t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa[], text) TO "r__Owned__owned_reader_app_reader";
ALTER FUNCTION "__grizzle__Owned".w__3capsthi7bp74voobsgq4utlpwxsnn7kh4xnwo7x6dr4jc5vwp6a(int8, "__grizzle__Owned".t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa[], text) OWNER TO "w__Owned__owned_reader_app_reader";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/owned-setwise/owned.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
=======
CREATE FUNCTION "__grizzle__Owned".w__y7awxwnwczwlgi2uwk3ykcaeabfdm27mz2lom6suqctzhmymay5q(p__1 int8, p__2 "__grizzle__Owned".t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa[], p__3 text, OUT o__0 xid8, OUT o__1 text[]) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__r record;\n\t__p pg_catalog.refcursor;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Owned"."Note" AS g__1 ("identifier") SELECT * FROM (SELECT g__0."identifier" AS "identifier" FROM unnest($2) AS g__0("identifier") ORDER BY g__0."identifier" OFFSET 0) AS q__2 ON CONFLICT DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\to__1 := ''{}'';\n\tSET LOCAL pg_plan_advice.advice = E''INDEX_SCAN(g__0 "Owned"."LiveOwner__kind__owner__identifier__idx") NO_GATHER(g__0)'';\n\tOPEN __p NO SCROLL FOR SELECT g__0."identifier" AS "identifier" FROM "Owned"."LiveOwner" AS g__0 WHERE g__0."kind" = $1 AND g__0."owner" = $3 ORDER BY g__0."identifier" LIMIT 3::int8;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tLOOP\n\t\tFETCH __p INTO __r;\n\t\tEXIT WHEN NOT FOUND;\n\t\to__1 := o__1 || __r."identifier";\n\tEND LOOP;\n\tCLOSE __p;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Owned".w__y7awxwnwczwlgi2uwk3ykcaeabfdm27mz2lom6suqctzhmymay5q(int8, "__grizzle__Owned".t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Owned".w__y7awxwnwczwlgi2uwk3ykcaeabfdm27mz2lom6suqctzhmymay5q(int8, "__grizzle__Owned".t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa[], text) TO "r__Owned__owned_reader_app_reader";
ALTER FUNCTION "__grizzle__Owned".w__y7awxwnwczwlgi2uwk3ykcaeabfdm27mz2lom6suqctzhmymay5q(int8, "__grizzle__Owned".t__li3i5q35ulay6gtyydt5zelz6q2m7pumolz3ibkc5am666zwhcpa[], text) OWNER TO "w__Owned__owned_reader_app_reader";
>>>>>>> 2ef411545a0ae1f33b9dbb2e937f4e5bfa48be86:compiler/lower/test/golden/owned-setwise/owned.ddl.sql
REVOKE CREATE ON SCHEMA "__grizzle__Owned" FROM "w__Owned__owned_reader_app_reader";
REVOKE "w__Owned__owned_reader_app_reader" FROM CURRENT_USER;
