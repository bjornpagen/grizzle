CREATE ROLE "r__Docs__editor" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__Docs__editor" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "l__Docs__editor_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 10;
ALTER ROLE "l__Docs__editor_app" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__Docs__editor_app" SET TimeZone = 'UTC';
ALTER ROLE "l__Docs__editor_app" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__Docs__editor_app" SET IntervalStyle = 'postgres';
ALTER ROLE "l__Docs__editor_app" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__Docs__editor_app''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__Docs__editor_app'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
GRANT "r__Docs__editor" TO "l__Docs__editor_app" WITH INHERIT FALSE, SET TRUE;
CREATE SCHEMA "__grizzle__Docs";
CREATE ROLE "Docs__internals" NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA "__grizzle__Docs" TO "Docs__internals";
CREATE TABLE "__grizzle__Docs".contract (id bytea CONSTRAINT id__not_null NOT NULL, CONSTRAINT contract__pkey PRIMARY KEY (id), CONSTRAINT contract__id__check CHECK (pg_catalog.octet_length(id) = 32)) USING heap;
CREATE TABLE "__grizzle__Docs".contract_member (contract bytea CONSTRAINT contract__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT contract_member__pkey PRIMARY KEY (contract, login), CONSTRAINT contract_member__member__check CHECK (pg_catalog.octet_length(member) = 32)) USING heap;
CREATE TABLE "__grizzle__Docs".generation (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT generation__pkey PRIMARY KEY (ordinal), CONSTRAINT generation__folder__key UNIQUE (folder), CONSTRAINT generation__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Docs".migration_history (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, file text CONSTRAINT file__not_null NOT NULL, digest bytea CONSTRAINT digest__not_null NOT NULL, CONSTRAINT migration_history__pkey PRIMARY KEY (ordinal), CONSTRAINT migration_history__folder__file__key UNIQUE (folder, file), CONSTRAINT migration_history__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Docs".installation (id bool CONSTRAINT id__not_null NOT NULL, state text CONSTRAINT state__not_null NOT NULL, advice_mode text CONSTRAINT advice_mode__not_null NOT NULL, CONSTRAINT installation__pkey PRIMARY KEY (id), CONSTRAINT installation__id__check CHECK (id), CONSTRAINT installation__state__check CHECK (state IN (E'ready', E'migrating')), CONSTRAINT installation__advice_mode__check CHECK (advice_mode IN (E'Off', E'On'))) USING heap;
CREATE TABLE "__grizzle__Docs".accepted_contract (contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT accepted_contract__pkey PRIMARY KEY (contract)) USING heap;
CREATE TABLE "__grizzle__Docs".binding_lease (deployment text CONSTRAINT deployment__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT binding_lease__pkey PRIMARY KEY (deployment, login, member)) USING heap;
CREATE TABLE "__grizzle__Docs".plan_verdict (mode text CONSTRAINT mode__not_null NOT NULL, statement text CONSTRAINT statement__not_null NOT NULL, verdict text CONSTRAINT verdict__not_null NOT NULL, notes text[] CONSTRAINT notes__not_null NOT NULL, CONSTRAINT plan_verdict__pkey PRIMARY KEY (mode, statement)) USING heap;
CREATE TABLE "__grizzle__Docs".cache_probe (id bool CONSTRAINT id__not_null NOT NULL, n int8 CONSTRAINT n__not_null NOT NULL, CONSTRAINT cache_probe__pkey PRIMARY KEY (id), CONSTRAINT cache_probe__id__check CHECK (id)) USING heap;
ALTER TABLE "__grizzle__Docs".contract_member ADD CONSTRAINT contract_member__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Docs".contract (id);
ALTER TABLE "__grizzle__Docs".generation ADD CONSTRAINT generation__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Docs".contract (id);
ALTER TABLE "__grizzle__Docs".migration_history ADD CONSTRAINT migration_history__folder__fkey FOREIGN KEY (folder) REFERENCES "__grizzle__Docs".generation (folder);
ALTER TABLE "__grizzle__Docs".accepted_contract ADD CONSTRAINT accepted_contract__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Docs".contract (id);
GRANT SELECT (state) ON TABLE "__grizzle__Docs".installation TO "Docs__internals";
GRANT SELECT (advice_mode) ON TABLE "__grizzle__Docs".installation TO "Docs__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Docs".accepted_contract TO "Docs__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Docs".contract_member TO "Docs__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Docs".contract_member TO "Docs__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Docs".contract_member TO "Docs__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Docs".generation TO "Docs__internals";
GRANT SELECT (deployment) ON TABLE "__grizzle__Docs".binding_lease TO "Docs__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Docs".binding_lease TO "Docs__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Docs".binding_lease TO "Docs__internals";
GRANT INSERT (deployment) ON TABLE "__grizzle__Docs".binding_lease TO "Docs__internals";
GRANT INSERT (login) ON TABLE "__grizzle__Docs".binding_lease TO "Docs__internals";
GRANT INSERT (member) ON TABLE "__grizzle__Docs".binding_lease TO "Docs__internals";
GRANT SELECT (n) ON TABLE "__grizzle__Docs".cache_probe TO "Docs__internals";
GRANT UPDATE (n) ON TABLE "__grizzle__Docs".cache_probe TO "Docs__internals";
GRANT SELECT (mode) ON TABLE "__grizzle__Docs".plan_verdict TO "Docs__internals";
GRANT SELECT (statement) ON TABLE "__grizzle__Docs".plan_verdict TO "Docs__internals";
GRANT SELECT (verdict) ON TABLE "__grizzle__Docs".plan_verdict TO "Docs__internals";
GRANT SELECT (notes) ON TABLE "__grizzle__Docs".plan_verdict TO "Docs__internals";
GRANT INSERT (mode) ON TABLE "__grizzle__Docs".plan_verdict TO "Docs__internals";
GRANT INSERT (statement) ON TABLE "__grizzle__Docs".plan_verdict TO "Docs__internals";
GRANT INSERT (verdict) ON TABLE "__grizzle__Docs".plan_verdict TO "Docs__internals";
GRANT INSERT (notes) ON TABLE "__grizzle__Docs".plan_verdict TO "Docs__internals";
GRANT UPDATE (verdict) ON TABLE "__grizzle__Docs".plan_verdict TO "Docs__internals";
GRANT UPDATE (notes) ON TABLE "__grizzle__Docs".plan_verdict TO "Docs__internals";
GRANT "Docs__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Docs" TO "Docs__internals";
CREATE FUNCTION "__grizzle__Docs".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Docs".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Docs".accepted_contract AS g__1, "__grizzle__Docs".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Docs".fence(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Docs".fence(bytea) TO "l__Docs__editor_app";
ALTER FUNCTION "__grizzle__Docs".fence(bytea) OWNER TO "Docs__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Docs" FROM "Docs__internals";
REVOKE "Docs__internals" FROM CURRENT_USER;
GRANT "Docs__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Docs" TO "Docs__internals";
CREATE FUNCTION "__grizzle__Docs".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__Docs".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Docs".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Docs".accepted_contract AS g__1, "__grizzle__Docs".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Docs".lease_binding(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Docs".lease_binding(text, bytea) TO "l__Docs__editor_app";
ALTER FUNCTION "__grizzle__Docs".lease_binding(text, bytea) OWNER TO "Docs__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Docs" FROM "Docs__internals";
REVOKE "Docs__internals" FROM CURRENT_USER;
GRANT "Docs__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Docs" TO "Docs__internals";
CREATE FUNCTION "__grizzle__Docs".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN g__3.c__0 THEN E''Behind'' WHEN g__4.c__0 THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__Docs".installation AS g__0, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Docs".accepted_contract AS g__1, "__grizzle__Docs".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__3, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Docs".generation AS g__1, "__grizzle__Docs".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__4';
REVOKE ALL ON FUNCTION "__grizzle__Docs".diagnose(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Docs".diagnose(bytea) TO "l__Docs__editor_app";
ALTER FUNCTION "__grizzle__Docs".diagnose(bytea) OWNER TO "Docs__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Docs" FROM "Docs__internals";
REVOKE "Docs__internals" FROM CURRENT_USER;
GRANT "Docs__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Docs" TO "Docs__internals";
CREATE FUNCTION "__grizzle__Docs".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__Docs".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__Docs".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Docs".handshake() TO "l__Docs__editor_app";
ALTER FUNCTION "__grizzle__Docs".handshake() OWNER TO "Docs__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Docs" FROM "Docs__internals";
REVOKE "Docs__internals" FROM CURRENT_USER;
GRANT "Docs__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Docs" TO "Docs__internals";
CREATE FUNCTION "__grizzle__Docs".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__Docs".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
REVOKE ALL ON FUNCTION "__grizzle__Docs".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Docs".cache_probe_bump() TO "l__Docs__editor_app";
ALTER FUNCTION "__grizzle__Docs".cache_probe_bump() OWNER TO "Docs__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Docs" FROM "Docs__internals";
REVOKE "Docs__internals" FROM CURRENT_USER;
GRANT "Docs__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Docs" TO "Docs__internals";
CREATE FUNCTION "__grizzle__Docs".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__Docs".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
REVOKE ALL ON FUNCTION "__grizzle__Docs".record_plan_verdict(text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Docs".record_plan_verdict(text, text, text, text[]) TO "l__Docs__editor_app";
ALTER FUNCTION "__grizzle__Docs".record_plan_verdict(text, text, text, text[]) OWNER TO "Docs__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Docs" FROM "Docs__internals";
REVOKE "Docs__internals" FROM CURRENT_USER;
CREATE FUNCTION "__grizzle__Docs".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY INVOKER AS E'BEGIN\n\tUPDATE "__grizzle__Docs".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Docs".transition(text, text) FROM PUBLIC;
CREATE VIEW "__grizzle__Docs".call_gate WITH (security_barrier = true) AS SELECT true FROM "__grizzle__Docs".accepted_contract AS g__0 WHERE false;
GRANT USAGE ON SCHEMA "__grizzle__Docs" TO "l__Docs__editor_app";
GRANT SELECT (n) ON TABLE "__grizzle__Docs".cache_probe TO "l__Docs__editor_app";
GRANT SELECT ON TABLE "__grizzle__Docs".call_gate TO "l__Docs__editor_app";
CREATE SCHEMA "Docs";
CREATE TABLE "Docs"."Head" ("at" int8 CONSTRAINT "at__not_null" NOT NULL, "doc" text CONSTRAINT "doc__not_null" NOT NULL, CONSTRAINT "Head__pkey" PRIMARY KEY ("doc"), CONSTRAINT "at__natural__check" CHECK ("at" >= 0), CONSTRAINT "doc__bytes__check" CHECK (pg_catalog.octet_length("doc") <= 64), CONSTRAINT "doc__nfc__check" CHECK ("doc" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "Docs"."Version" ("doc" text CONSTRAINT "doc__not_null" NOT NULL, "number" int8 CONSTRAINT "number__not_null" NOT NULL, CONSTRAINT "Version__pkey" PRIMARY KEY ("doc", "number"), CONSTRAINT "doc__bytes__check" CHECK (pg_catalog.octet_length("doc") <= 64), CONSTRAINT "doc__nfc__check" CHECK ("doc" IS NFC NORMALIZED), CONSTRAINT "number__natural__check" CHECK ("number" >= 0)) USING heap;
ALTER TABLE "Docs"."Head" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Docs"."Version" ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA "Docs" TO "w__Docs__editor";
GRANT USAGE ON SCHEMA "Docs" TO "r__Docs__editor";
GRANT SELECT ("at") ON TABLE "Docs"."Head" TO "w__Docs__editor";
GRANT SELECT ("doc") ON TABLE "Docs"."Head" TO "w__Docs__editor";
CREATE POLICY "editor__writer_select__policy" ON "Docs"."Head" AS PERMISSIVE FOR SELECT TO "w__Docs__editor" USING (true);
GRANT INSERT ("at") ON TABLE "Docs"."Head" TO "w__Docs__editor";
GRANT INSERT ("doc") ON TABLE "Docs"."Head" TO "w__Docs__editor";
CREATE POLICY "editor__insert__policy" ON "Docs"."Head" AS PERMISSIVE FOR INSERT TO "w__Docs__editor" WITH CHECK (true);
GRANT SELECT ("doc") ON TABLE "Docs"."Version" TO "r__Docs__editor";
GRANT SELECT ("number") ON TABLE "Docs"."Version" TO "r__Docs__editor";
CREATE POLICY "editor__select__policy" ON "Docs"."Version" AS PERMISSIVE FOR SELECT TO "r__Docs__editor" USING (true);
GRANT SELECT ("doc") ON TABLE "Docs"."Version" TO "w__Docs__editor";
GRANT SELECT ("number") ON TABLE "Docs"."Version" TO "w__Docs__editor";
CREATE POLICY "editor__writer_select__policy" ON "Docs"."Version" AS PERMISSIVE FOR SELECT TO "w__Docs__editor" USING (true);
GRANT INSERT ("doc") ON TABLE "Docs"."Version" TO "w__Docs__editor";
GRANT INSERT ("number") ON TABLE "Docs"."Version" TO "w__Docs__editor";
CREATE POLICY "editor__insert__policy" ON "Docs"."Version" AS PERMISSIVE FOR INSERT TO "w__Docs__editor" WITH CHECK (true);
CREATE TYPE "__grizzle__Docs".t__3gygf4gmarxaehvqfibzefrk36lrsl7jn67apnzvixyrevkk24pa AS ("at" int8, "doc" text);
CREATE TYPE "__grizzle__Docs".t__cflyxce4idx6awmyv2k4hlel4jgr2uqwlhredgjowglvdixgy3na AS ("doc" text, "number" int8);
GRANT "Docs__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Docs" TO "Docs__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 63474151a5d491fc86114bf0b3b03f338fed91a6:.jjconflict-base-0/compiler/lower/test/golden/gapless/docs.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
CREATE FUNCTION "__grizzle__Docs".j__x5d4rhnfi5g6wih7ek5atwsv2vscuq3o6rbuloq2ixmqd7tkj44a(p__1 int8[], p__2 text[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0 g__1) NO_GATHER(g__0) INDEX_ONLY_SCAN(g__1 "Docs"."Version__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."doc")::text ORDER BY ROW(__v."doc")::text), ''{}'') INTO __keys FROM (SELECT g__0."doc" AS "doc" FROM unnest($1, $2) AS g__0("at", "doc") WHERE NOT EXISTS (SELECT 1 FROM "Docs"."Version" AS g__1 WHERE g__1."doc" = g__0."doc" AND g__1."number" = g__0."at" + 1::int8)) AS __v;\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Docs".j__x5d4rhnfi5g6wih7ek5atwsv2vscuq3o6rbuloq2ixmqd7tkj44a(int8[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Docs".j__x5d4rhnfi5g6wih7ek5atwsv2vscuq3o6rbuloq2ixmqd7tkj44a(int8[], text[]) TO "w__Docs__editor";
ALTER FUNCTION "__grizzle__Docs".j__x5d4rhnfi5g6wih7ek5atwsv2vscuq3o6rbuloq2ixmqd7tkj44a(int8[], text[]) OWNER TO "Docs__internals";
=======
CREATE FUNCTION "__grizzle__Docs".j__orlbfhjsfuwtmg6bczss6nrkk3bhoqtsrdm22u57w7tozkncmbba(p__1 int8[], p__2 text[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Docs"."Version__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."doc")::text ORDER BY ROW(__v."doc")::text), ''{}'') INTO __keys FROM (SELECT g__0."doc" AS "doc" FROM unnest($1, $2) AS g__0("at", "doc") WHERE NOT EXISTS (SELECT 1 FROM "Docs"."Version" AS g__1 WHERE g__1."doc" = g__0."doc" AND g__1."number" = g__0."at" + 1::int8) OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Docs".j__orlbfhjsfuwtmg6bczss6nrkk3bhoqtsrdm22u57w7tozkncmbba(int8[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Docs".j__orlbfhjsfuwtmg6bczss6nrkk3bhoqtsrdm22u57w7tozkncmbba(int8[], text[]) TO "w__Docs__editor";
ALTER FUNCTION "__grizzle__Docs".j__orlbfhjsfuwtmg6bczss6nrkk3bhoqtsrdm22u57w7tozkncmbba(int8[], text[]) OWNER TO "Docs__internals";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Docs".j__s6j3shef3vhzhb5yx22uinh6u43ta7ppyk6w6b26i4zrzzvrdyfq(p__1 "__grizzle__Docs".t__3gygf4gmarxaehvqfibzefrk36lrsl7jn67apnzvixyrevkk24pa[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Docs"."Version__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."doc")::text ORDER BY ROW(__v."doc")::text), ''{}'') INTO __keys FROM (SELECT g__0."doc" AS "doc" FROM unnest($1) AS g__0("at", "doc") WHERE NOT EXISTS (SELECT 1 FROM "Docs"."Version" AS g__1 WHERE g__1."doc" = g__0."doc" AND g__1."number" = g__0."at" + 1::int8) OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Docs".j__s6j3shef3vhzhb5yx22uinh6u43ta7ppyk6w6b26i4zrzzvrdyfq("__grizzle__Docs".t__3gygf4gmarxaehvqfibzefrk36lrsl7jn67apnzvixyrevkk24pa[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Docs".j__s6j3shef3vhzhb5yx22uinh6u43ta7ppyk6w6b26i4zrzzvrdyfq("__grizzle__Docs".t__3gygf4gmarxaehvqfibzefrk36lrsl7jn67apnzvixyrevkk24pa[]) TO "w__Docs__editor";
ALTER FUNCTION "__grizzle__Docs".j__s6j3shef3vhzhb5yx22uinh6u43ta7ppyk6w6b26i4zrzzvrdyfq("__grizzle__Docs".t__3gygf4gmarxaehvqfibzefrk36lrsl7jn67apnzvixyrevkk24pa[]) OWNER TO "Docs__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> 0648abf12f0c3ef66a6a3a6e0b6a0cb31b671e00:compiler/lower/test/golden/gapless/docs.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Docs" FROM "Docs__internals";
REVOKE "Docs__internals" FROM CURRENT_USER;
GRANT "Docs__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Docs" TO "Docs__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 63474151a5d491fc86114bf0b3b03f338fed91a6:.jjconflict-base-0/compiler/lower/test/golden/gapless/docs.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
CREATE FUNCTION "__grizzle__Docs".j__vvfdd22nnzl2p5q6dfkzueivhehdezxri3j7bsjzkjpe4hym46va(p__1 text[], p__2 int8[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0 g__1) NO_GATHER(g__0) INDEX_ONLY_SCAN(g__1 "Docs"."Version__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."doc", __v."number")::text ORDER BY ROW(__v."doc", __v."number")::text), ''{}'') INTO __keys FROM (SELECT g__0."doc" AS "doc", g__0."number" AS "number" FROM unnest($1, $2) AS g__0("doc", "number") WHERE g__0."number" > 0::int8 AND NOT EXISTS (SELECT 1 FROM "Docs"."Version" AS g__1 WHERE g__1."doc" = g__0."doc" AND g__1."number" = (g__0."number" - 1::int8)::int8)) AS __v;\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Docs".j__vvfdd22nnzl2p5q6dfkzueivhehdezxri3j7bsjzkjpe4hym46va(text[], int8[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Docs".j__vvfdd22nnzl2p5q6dfkzueivhehdezxri3j7bsjzkjpe4hym46va(text[], int8[]) TO "w__Docs__editor";
ALTER FUNCTION "__grizzle__Docs".j__vvfdd22nnzl2p5q6dfkzueivhehdezxri3j7bsjzkjpe4hym46va(text[], int8[]) OWNER TO "Docs__internals";
=======
CREATE FUNCTION "__grizzle__Docs".j__w7tgxwelt4ky23levpqiidbs2n2w3pmq36kognfvvqefj2x3l6qq(p__1 text[], p__2 int8[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Docs"."Version__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."doc", __v."number")::text ORDER BY ROW(__v."doc", __v."number")::text), ''{}'') INTO __keys FROM (SELECT g__0."doc" AS "doc", g__0."number" AS "number" FROM unnest($1, $2) AS g__0("doc", "number") WHERE g__0."number" > 0::int8 AND NOT EXISTS (SELECT 1 FROM "Docs"."Version" AS g__1 WHERE g__1."doc" = g__0."doc" AND g__1."number" = (g__0."number" - 1::int8)::int8) OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Docs".j__w7tgxwelt4ky23levpqiidbs2n2w3pmq36kognfvvqefj2x3l6qq(text[], int8[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Docs".j__w7tgxwelt4ky23levpqiidbs2n2w3pmq36kognfvvqefj2x3l6qq(text[], int8[]) TO "w__Docs__editor";
ALTER FUNCTION "__grizzle__Docs".j__w7tgxwelt4ky23levpqiidbs2n2w3pmq36kognfvvqefj2x3l6qq(text[], int8[]) OWNER TO "Docs__internals";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Docs".j__2yy2yhvl5azd7p3swsxzl6kqm6g35nsf5o4oneogzf6wd7aakkka(p__1 "__grizzle__Docs".t__cflyxce4idx6awmyv2k4hlel4jgr2uqwlhredgjowglvdixgy3na[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Docs"."Version__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."doc", __v."number")::text ORDER BY ROW(__v."doc", __v."number")::text), ''{}'') INTO __keys FROM (SELECT g__0."doc" AS "doc", g__0."number" AS "number" FROM unnest($1) AS g__0("doc", "number") WHERE g__0."number" > 0::int8 AND NOT EXISTS (SELECT 1 FROM "Docs"."Version" AS g__1 WHERE g__1."doc" = g__0."doc" AND g__1."number" = (g__0."number" - 1::int8)::int8) OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Docs".j__2yy2yhvl5azd7p3swsxzl6kqm6g35nsf5o4oneogzf6wd7aakkka("__grizzle__Docs".t__cflyxce4idx6awmyv2k4hlel4jgr2uqwlhredgjowglvdixgy3na[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Docs".j__2yy2yhvl5azd7p3swsxzl6kqm6g35nsf5o4oneogzf6wd7aakkka("__grizzle__Docs".t__cflyxce4idx6awmyv2k4hlel4jgr2uqwlhredgjowglvdixgy3na[]) TO "w__Docs__editor";
ALTER FUNCTION "__grizzle__Docs".j__2yy2yhvl5azd7p3swsxzl6kqm6g35nsf5o4oneogzf6wd7aakkka("__grizzle__Docs".t__cflyxce4idx6awmyv2k4hlel4jgr2uqwlhredgjowglvdixgy3na[]) OWNER TO "Docs__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> 0648abf12f0c3ef66a6a3a6e0b6a0cb31b671e00:compiler/lower/test/golden/gapless/docs.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Docs" FROM "Docs__internals";
REVOKE "Docs__internals" FROM CURRENT_USER;
GRANT USAGE ON SCHEMA "Docs" TO "Docs__internals";
GRANT SELECT ("doc") ON TABLE "Docs"."Version" TO "Docs__internals";
GRANT SELECT ("number") ON TABLE "Docs"."Version" TO "Docs__internals";
CREATE POLICY "internals__maintain_select__policy" ON "Docs"."Version" AS PERMISSIVE FOR SELECT TO "Docs__internals" USING (true);
GRANT USAGE ON SCHEMA "__grizzle__Docs" TO "w__Docs__editor";
GRANT USAGE ON SCHEMA "__grizzle__Docs" TO "r__Docs__editor";
GRANT "w__Docs__editor" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Docs" TO "w__Docs__editor";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 63474151a5d491fc86114bf0b3b03f338fed91a6:.jjconflict-base-0/compiler/lower/test/golden/gapless/docs.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
CREATE FUNCTION "__grizzle__Docs".w__vkqhuadvcx5ra7kgl5eotmqqapqe32kmjxhkwn7yz5yfk44nykpa(p__1 int8[], p__2 text[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0)'';\n\tINSERT INTO "Docs"."Head" AS g__1 ("at", "doc") SELECT g__0."at" AS "at", g__0."doc" AS "doc" FROM unnest($1, $2) AS g__0("at", "doc") ORDER BY g__0."doc" ON CONFLICT ("doc") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0 g__1) NO_GATHER(g__0) INDEX_SCAN(g__1 "Docs"."Head__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."doc")::text ORDER BY ROW(__v."doc")::text), ''{}'') INTO __keys FROM (SELECT g__0."doc" AS "doc" FROM unnest($1, $2) AS g__0("at", "doc") JOIN "Docs"."Head" AS g__1 ON g__1."doc" = g__0."doc" AND g__1."at" <> g__0."at") AS __v;\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Head__pkey'', MESSAGE = E''Head__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__Docs".j__x5d4rhnfi5g6wih7ek5atwsv2vscuq3o6rbuloq2ixmqd7tkj44a($1, $2);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''headHasNext'', MESSAGE = E''headHasNext'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Docs".w__vkqhuadvcx5ra7kgl5eotmqqapqe32kmjxhkwn7yz5yfk44nykpa(int8[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Docs".w__vkqhuadvcx5ra7kgl5eotmqqapqe32kmjxhkwn7yz5yfk44nykpa(int8[], text[]) TO "r__Docs__editor";
ALTER FUNCTION "__grizzle__Docs".w__vkqhuadvcx5ra7kgl5eotmqqapqe32kmjxhkwn7yz5yfk44nykpa(int8[], text[]) OWNER TO "w__Docs__editor";
=======
CREATE FUNCTION "__grizzle__Docs".w__gsdkh46oyozytky4v242u5bdslfudhbyvurisru3pr36u6prqksa(p__1 int8[], p__2 text[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Docs"."Head" AS g__1 ("at", "doc") SELECT * FROM (SELECT g__0."at" AS "at", g__0."doc" AS "doc" FROM unnest($1, $2) AS g__0("at", "doc") ORDER BY g__0."doc" OFFSET 0) AS q__2 ON CONFLICT ("doc") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Docs"."Head__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."doc")::text ORDER BY ROW(__v."doc")::text), ''{}'') INTO __keys FROM (SELECT g__0."doc" AS "doc" FROM unnest($1, $2) AS g__0("at", "doc") JOIN "Docs"."Head" AS g__1 ON g__1."doc" = g__0."doc" AND g__1."at" <> g__0."at" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Head__pkey'', MESSAGE = E''Head__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__Docs".j__orlbfhjsfuwtmg6bczss6nrkk3bhoqtsrdm22u57w7tozkncmbba($1, $2);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''headHasNext'', MESSAGE = E''headHasNext'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Docs".w__gsdkh46oyozytky4v242u5bdslfudhbyvurisru3pr36u6prqksa(int8[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Docs".w__gsdkh46oyozytky4v242u5bdslfudhbyvurisru3pr36u6prqksa(int8[], text[]) TO "r__Docs__editor";
ALTER FUNCTION "__grizzle__Docs".w__gsdkh46oyozytky4v242u5bdslfudhbyvurisru3pr36u6prqksa(int8[], text[]) OWNER TO "w__Docs__editor";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Docs".w__idlko6hraidoxfrslosc3xe6zwoctiamqjpas7ovug5hxsfo2s2a(p__1 "__grizzle__Docs".t__3gygf4gmarxaehvqfibzefrk36lrsl7jn67apnzvixyrevkk24pa[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Docs"."Head" AS g__1 ("at", "doc") SELECT * FROM (SELECT g__0."at" AS "at", g__0."doc" AS "doc" FROM unnest($1) AS g__0("at", "doc") ORDER BY g__0."doc" OFFSET 0) AS q__2 ON CONFLICT ("doc") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Docs"."Head__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."doc")::text ORDER BY ROW(__v."doc")::text), ''{}'') INTO __keys FROM (SELECT g__0."doc" AS "doc" FROM unnest($1) AS g__0("at", "doc") JOIN "Docs"."Head" AS g__1 ON g__1."doc" = g__0."doc" AND g__1."at" <> g__0."at" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Head__pkey'', MESSAGE = E''Head__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__Docs".j__s6j3shef3vhzhb5yx22uinh6u43ta7ppyk6w6b26i4zrzzvrdyfq($1);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''headHasNext'', MESSAGE = E''headHasNext'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Docs".w__idlko6hraidoxfrslosc3xe6zwoctiamqjpas7ovug5hxsfo2s2a("__grizzle__Docs".t__3gygf4gmarxaehvqfibzefrk36lrsl7jn67apnzvixyrevkk24pa[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Docs".w__idlko6hraidoxfrslosc3xe6zwoctiamqjpas7ovug5hxsfo2s2a("__grizzle__Docs".t__3gygf4gmarxaehvqfibzefrk36lrsl7jn67apnzvixyrevkk24pa[]) TO "r__Docs__editor";
ALTER FUNCTION "__grizzle__Docs".w__idlko6hraidoxfrslosc3xe6zwoctiamqjpas7ovug5hxsfo2s2a("__grizzle__Docs".t__3gygf4gmarxaehvqfibzefrk36lrsl7jn67apnzvixyrevkk24pa[]) OWNER TO "w__Docs__editor";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> 0648abf12f0c3ef66a6a3a6e0b6a0cb31b671e00:compiler/lower/test/golden/gapless/docs.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Docs" FROM "w__Docs__editor";
REVOKE "w__Docs__editor" FROM CURRENT_USER;
GRANT "w__Docs__editor" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Docs" TO "w__Docs__editor";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 63474151a5d491fc86114bf0b3b03f338fed91a6:.jjconflict-base-0/compiler/lower/test/golden/gapless/docs.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
CREATE FUNCTION "__grizzle__Docs".w__vpn7coalzid464cennwo2trjd5oasy33jepaageabxxkczinmtaq(p__1 text[], p__2 int8[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0)'';\n\tINSERT INTO "Docs"."Version" AS g__1 ("doc", "number") SELECT g__0."doc" AS "doc", g__0."number" AS "number" FROM unnest($1, $2) AS g__0("doc", "number") ORDER BY g__0."doc", g__0."number" ON CONFLICT ("doc", "number") DO NOTHING;\n\t__keys := "__grizzle__Docs".j__vvfdd22nnzl2p5q6dfkzueivhehdezxri3j7bsjzkjpe4hym46va($1, $2);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''versionsGapless'', MESSAGE = E''versionsGapless'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Docs".w__vpn7coalzid464cennwo2trjd5oasy33jepaageabxxkczinmtaq(text[], int8[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Docs".w__vpn7coalzid464cennwo2trjd5oasy33jepaageabxxkczinmtaq(text[], int8[]) TO "r__Docs__editor";
ALTER FUNCTION "__grizzle__Docs".w__vpn7coalzid464cennwo2trjd5oasy33jepaageabxxkczinmtaq(text[], int8[]) OWNER TO "w__Docs__editor";
=======
CREATE FUNCTION "__grizzle__Docs".w__tudcwzj5bgyxr6j3ei2rqz5lsstdam3sj2qiohhyh6aap65xzdhq(p__1 text[], p__2 int8[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Docs"."Version" AS g__1 ("doc", "number") SELECT * FROM (SELECT g__0."doc" AS "doc", g__0."number" AS "number" FROM unnest($1, $2) AS g__0("doc", "number") ORDER BY g__0."doc", g__0."number" OFFSET 0) AS q__2 ON CONFLICT ("doc", "number") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\t__keys := "__grizzle__Docs".j__w7tgxwelt4ky23levpqiidbs2n2w3pmq36kognfvvqefj2x3l6qq($1, $2);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''versionsGapless'', MESSAGE = E''versionsGapless'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Docs".w__tudcwzj5bgyxr6j3ei2rqz5lsstdam3sj2qiohhyh6aap65xzdhq(text[], int8[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Docs".w__tudcwzj5bgyxr6j3ei2rqz5lsstdam3sj2qiohhyh6aap65xzdhq(text[], int8[]) TO "r__Docs__editor";
ALTER FUNCTION "__grizzle__Docs".w__tudcwzj5bgyxr6j3ei2rqz5lsstdam3sj2qiohhyh6aap65xzdhq(text[], int8[]) OWNER TO "w__Docs__editor";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Docs".w__7mv6zche7uxev6v4fv7mqj4yq3ovzg774mtvvo64du3fgsenchwa(p__1 "__grizzle__Docs".t__cflyxce4idx6awmyv2k4hlel4jgr2uqwlhredgjowglvdixgy3na[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Docs"."Version" AS g__1 ("doc", "number") SELECT * FROM (SELECT g__0."doc" AS "doc", g__0."number" AS "number" FROM unnest($1) AS g__0("doc", "number") ORDER BY g__0."doc", g__0."number" OFFSET 0) AS q__2 ON CONFLICT ("doc", "number") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\t__keys := "__grizzle__Docs".j__2yy2yhvl5azd7p3swsxzl6kqm6g35nsf5o4oneogzf6wd7aakkka($1);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''versionsGapless'', MESSAGE = E''versionsGapless'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Docs".w__7mv6zche7uxev6v4fv7mqj4yq3ovzg774mtvvo64du3fgsenchwa("__grizzle__Docs".t__cflyxce4idx6awmyv2k4hlel4jgr2uqwlhredgjowglvdixgy3na[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Docs".w__7mv6zche7uxev6v4fv7mqj4yq3ovzg774mtvvo64du3fgsenchwa("__grizzle__Docs".t__cflyxce4idx6awmyv2k4hlel4jgr2uqwlhredgjowglvdixgy3na[]) TO "r__Docs__editor";
ALTER FUNCTION "__grizzle__Docs".w__7mv6zche7uxev6v4fv7mqj4yq3ovzg774mtvvo64du3fgsenchwa("__grizzle__Docs".t__cflyxce4idx6awmyv2k4hlel4jgr2uqwlhredgjowglvdixgy3na[]) OWNER TO "w__Docs__editor";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> 0648abf12f0c3ef66a6a3a6e0b6a0cb31b671e00:compiler/lower/test/golden/gapless/docs.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Docs" FROM "w__Docs__editor";
REVOKE "w__Docs__editor" FROM CURRENT_USER;
