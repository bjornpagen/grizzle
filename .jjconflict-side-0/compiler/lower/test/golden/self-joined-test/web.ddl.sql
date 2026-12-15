CREATE ROLE "r__Web__zz_reader" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__Web__zz_reader" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "l__Web__zz_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 8;
ALTER ROLE "l__Web__zz_app" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__Web__zz_app" SET TimeZone = 'UTC';
ALTER ROLE "l__Web__zz_app" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__Web__zz_app" SET IntervalStyle = 'postgres';
ALTER ROLE "l__Web__zz_app" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__Web__zz_app''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__Web__zz_app'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
GRANT "r__Web__zz_reader" TO "l__Web__zz_app" WITH INHERIT FALSE, SET TRUE;
CREATE SCHEMA "__grizzle__Web";
CREATE ROLE "Web__internals" NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA "__grizzle__Web" TO "Web__internals";
CREATE TABLE "__grizzle__Web".contract (id bytea CONSTRAINT id__not_null NOT NULL, CONSTRAINT contract__pkey PRIMARY KEY (id), CONSTRAINT contract__id__check CHECK (pg_catalog.octet_length(id) = 32)) USING heap;
CREATE TABLE "__grizzle__Web".contract_member (contract bytea CONSTRAINT contract__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT contract_member__pkey PRIMARY KEY (contract, login), CONSTRAINT contract_member__member__check CHECK (pg_catalog.octet_length(member) = 32)) USING heap;
CREATE TABLE "__grizzle__Web".generation (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT generation__pkey PRIMARY KEY (ordinal), CONSTRAINT generation__folder__key UNIQUE (folder), CONSTRAINT generation__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Web".migration_history (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, file text CONSTRAINT file__not_null NOT NULL, digest bytea CONSTRAINT digest__not_null NOT NULL, CONSTRAINT migration_history__pkey PRIMARY KEY (ordinal), CONSTRAINT migration_history__folder__file__key UNIQUE (folder, file), CONSTRAINT migration_history__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Web".installation (id bool CONSTRAINT id__not_null NOT NULL, state text CONSTRAINT state__not_null NOT NULL, advice_mode text CONSTRAINT advice_mode__not_null NOT NULL, CONSTRAINT installation__pkey PRIMARY KEY (id), CONSTRAINT installation__id__check CHECK (id), CONSTRAINT installation__state__check CHECK (state IN (E'ready', E'migrating')), CONSTRAINT installation__advice_mode__check CHECK (advice_mode IN (E'Off', E'On'))) USING heap;
CREATE TABLE "__grizzle__Web".accepted_contract (contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT accepted_contract__pkey PRIMARY KEY (contract)) USING heap;
CREATE TABLE "__grizzle__Web".binding_lease (deployment text CONSTRAINT deployment__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT binding_lease__pkey PRIMARY KEY (deployment, login, member)) USING heap;
CREATE TABLE "__grizzle__Web".plan_verdict (mode text CONSTRAINT mode__not_null NOT NULL, statement text CONSTRAINT statement__not_null NOT NULL, verdict text CONSTRAINT verdict__not_null NOT NULL, notes text[] CONSTRAINT notes__not_null NOT NULL, CONSTRAINT plan_verdict__pkey PRIMARY KEY (mode, statement)) USING heap;
CREATE TABLE "__grizzle__Web".cache_probe (id bool CONSTRAINT id__not_null NOT NULL, n int8 CONSTRAINT n__not_null NOT NULL, CONSTRAINT cache_probe__pkey PRIMARY KEY (id), CONSTRAINT cache_probe__id__check CHECK (id)) USING heap;
ALTER TABLE "__grizzle__Web".contract_member ADD CONSTRAINT contract_member__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Web".contract (id);
ALTER TABLE "__grizzle__Web".generation ADD CONSTRAINT generation__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Web".contract (id);
ALTER TABLE "__grizzle__Web".migration_history ADD CONSTRAINT migration_history__folder__fkey FOREIGN KEY (folder) REFERENCES "__grizzle__Web".generation (folder);
ALTER TABLE "__grizzle__Web".accepted_contract ADD CONSTRAINT accepted_contract__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Web".contract (id);
GRANT SELECT (state) ON TABLE "__grizzle__Web".installation TO "Web__internals";
GRANT SELECT (advice_mode) ON TABLE "__grizzle__Web".installation TO "Web__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Web".accepted_contract TO "Web__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Web".contract_member TO "Web__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Web".contract_member TO "Web__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Web".contract_member TO "Web__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Web".generation TO "Web__internals";
GRANT SELECT (deployment) ON TABLE "__grizzle__Web".binding_lease TO "Web__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Web".binding_lease TO "Web__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Web".binding_lease TO "Web__internals";
GRANT INSERT (deployment) ON TABLE "__grizzle__Web".binding_lease TO "Web__internals";
GRANT INSERT (login) ON TABLE "__grizzle__Web".binding_lease TO "Web__internals";
GRANT INSERT (member) ON TABLE "__grizzle__Web".binding_lease TO "Web__internals";
GRANT SELECT (n) ON TABLE "__grizzle__Web".cache_probe TO "Web__internals";
GRANT UPDATE (n) ON TABLE "__grizzle__Web".cache_probe TO "Web__internals";
GRANT SELECT (mode) ON TABLE "__grizzle__Web".plan_verdict TO "Web__internals";
GRANT SELECT (statement) ON TABLE "__grizzle__Web".plan_verdict TO "Web__internals";
GRANT SELECT (verdict) ON TABLE "__grizzle__Web".plan_verdict TO "Web__internals";
GRANT SELECT (notes) ON TABLE "__grizzle__Web".plan_verdict TO "Web__internals";
GRANT INSERT (mode) ON TABLE "__grizzle__Web".plan_verdict TO "Web__internals";
GRANT INSERT (statement) ON TABLE "__grizzle__Web".plan_verdict TO "Web__internals";
GRANT INSERT (verdict) ON TABLE "__grizzle__Web".plan_verdict TO "Web__internals";
GRANT INSERT (notes) ON TABLE "__grizzle__Web".plan_verdict TO "Web__internals";
GRANT UPDATE (verdict) ON TABLE "__grizzle__Web".plan_verdict TO "Web__internals";
GRANT UPDATE (notes) ON TABLE "__grizzle__Web".plan_verdict TO "Web__internals";
GRANT "Web__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Web" TO "Web__internals";
CREATE FUNCTION "__grizzle__Web".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Web".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Web".accepted_contract AS g__1, "__grizzle__Web".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Web".fence(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Web".fence(bytea) TO "l__Web__zz_app";
ALTER FUNCTION "__grizzle__Web".fence(bytea) OWNER TO "Web__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Web" FROM "Web__internals";
REVOKE "Web__internals" FROM CURRENT_USER;
GRANT "Web__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Web" TO "Web__internals";
CREATE FUNCTION "__grizzle__Web".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__Web".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Web".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Web".accepted_contract AS g__1, "__grizzle__Web".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Web".lease_binding(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Web".lease_binding(text, bytea) TO "l__Web__zz_app";
ALTER FUNCTION "__grizzle__Web".lease_binding(text, bytea) OWNER TO "Web__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Web" FROM "Web__internals";
REVOKE "Web__internals" FROM CURRENT_USER;
GRANT "Web__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Web" TO "Web__internals";
CREATE FUNCTION "__grizzle__Web".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN g__3.c__0 THEN E''Behind'' WHEN g__4.c__0 THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__Web".installation AS g__0, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Web".accepted_contract AS g__1, "__grizzle__Web".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__3, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Web".generation AS g__1, "__grizzle__Web".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__4';
REVOKE ALL ON FUNCTION "__grizzle__Web".diagnose(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Web".diagnose(bytea) TO "l__Web__zz_app";
ALTER FUNCTION "__grizzle__Web".diagnose(bytea) OWNER TO "Web__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Web" FROM "Web__internals";
REVOKE "Web__internals" FROM CURRENT_USER;
GRANT "Web__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Web" TO "Web__internals";
CREATE FUNCTION "__grizzle__Web".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__Web".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__Web".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Web".handshake() TO "l__Web__zz_app";
ALTER FUNCTION "__grizzle__Web".handshake() OWNER TO "Web__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Web" FROM "Web__internals";
REVOKE "Web__internals" FROM CURRENT_USER;
GRANT "Web__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Web" TO "Web__internals";
CREATE FUNCTION "__grizzle__Web".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__Web".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
REVOKE ALL ON FUNCTION "__grizzle__Web".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Web".cache_probe_bump() TO "l__Web__zz_app";
ALTER FUNCTION "__grizzle__Web".cache_probe_bump() OWNER TO "Web__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Web" FROM "Web__internals";
REVOKE "Web__internals" FROM CURRENT_USER;
GRANT "Web__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Web" TO "Web__internals";
CREATE FUNCTION "__grizzle__Web".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__Web".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
REVOKE ALL ON FUNCTION "__grizzle__Web".record_plan_verdict(text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Web".record_plan_verdict(text, text, text, text[]) TO "l__Web__zz_app";
ALTER FUNCTION "__grizzle__Web".record_plan_verdict(text, text, text, text[]) OWNER TO "Web__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Web" FROM "Web__internals";
REVOKE "Web__internals" FROM CURRENT_USER;
CREATE FUNCTION "__grizzle__Web".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY INVOKER AS E'BEGIN\n\tUPDATE "__grizzle__Web".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Web".transition(text, text) FROM PUBLIC;
CREATE VIEW "__grizzle__Web".call_gate WITH (security_barrier = true) AS SELECT true FROM "__grizzle__Web".accepted_contract AS g__0 WHERE false;
GRANT USAGE ON SCHEMA "__grizzle__Web" TO "l__Web__zz_app";
GRANT SELECT (n) ON TABLE "__grizzle__Web".cache_probe TO "l__Web__zz_app";
GRANT SELECT ON TABLE "__grizzle__Web".call_gate TO "l__Web__zz_app";
CREATE SCHEMA "Web";
CREATE DOMAIN "Web"."ItemId" AS text NOT NULL CONSTRAINT "bytes__check" CHECK (pg_catalog.octet_length(VALUE) <= 64) CONSTRAINT "nfc__check" CHECK (VALUE IS NFC NORMALIZED);
CREATE TABLE "Web"."Item" ("id" text CONSTRAINT "id__not_null" NOT NULL, "title" text CONSTRAINT "title__not_null" NOT NULL, CONSTRAINT "Item__pkey" PRIMARY KEY ("id"), CONSTRAINT "id__bytes__check" CHECK (pg_catalog.octet_length("id") <= 64), CONSTRAINT "id__nfc__check" CHECK ("id" IS NFC NORMALIZED), CONSTRAINT "title__bytes__check" CHECK (pg_catalog.octet_length("title") <= 200), CONSTRAINT "title__nfc__check" CHECK ("title" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "Web"."Tag" ("item" text CONSTRAINT "item__not_null" NOT NULL, "tag" text CONSTRAINT "tag__not_null" NOT NULL, CONSTRAINT "Tag__pkey" PRIMARY KEY ("item", "tag"), CONSTRAINT "item__bytes__check" CHECK (pg_catalog.octet_length("item") <= 64), CONSTRAINT "item__nfc__check" CHECK ("item" IS NFC NORMALIZED), CONSTRAINT "tag__bytes__check" CHECK (pg_catalog.octet_length("tag") <= 32), CONSTRAINT "tag__nfc__check" CHECK ("tag" IS NFC NORMALIZED)) USING heap;
ALTER TABLE "Web"."Tag" ADD CONSTRAINT "taggedItem" FOREIGN KEY ("item") REFERENCES "Web"."Item" ("id");
CREATE INDEX "Tag__tag__idx" ON "Web"."Tag" USING btree ("tag");
ALTER TABLE "Web"."Item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Web"."Tag" ENABLE ROW LEVEL SECURITY;
GRANT SELECT ("id") ON TABLE "Web"."Item" TO "r__Web__zz_reader";
GRANT SELECT ("title") ON TABLE "Web"."Item" TO "r__Web__zz_reader";
CREATE POLICY "zz_reader__select__policy" ON "Web"."Item" AS PERMISSIVE FOR SELECT TO "r__Web__zz_reader" USING (true);
GRANT SELECT ("id") ON TABLE "Web"."Item" TO "w__Web__zz_reader";
CREATE POLICY "zz_reader__writer_select__policy" ON "Web"."Item" AS PERMISSIVE FOR SELECT TO "w__Web__zz_reader" USING (true);
GRANT SELECT ("item") ON TABLE "Web"."Tag" TO "r__Web__zz_reader";
GRANT SELECT ("tag") ON TABLE "Web"."Tag" TO "r__Web__zz_reader";
CREATE POLICY "zz_reader__select__policy" ON "Web"."Tag" AS PERMISSIVE FOR SELECT TO "r__Web__zz_reader" USING (true);
GRANT SELECT ("item") ON TABLE "Web"."Tag" TO "w__Web__zz_reader";
GRANT SELECT ("tag") ON TABLE "Web"."Tag" TO "w__Web__zz_reader";
CREATE POLICY "zz_reader__writer_select__policy" ON "Web"."Tag" AS PERMISSIVE FOR SELECT TO "w__Web__zz_reader" USING (true);
GRANT INSERT ("item") ON TABLE "Web"."Tag" TO "w__Web__zz_reader";
GRANT INSERT ("tag") ON TABLE "Web"."Tag" TO "w__Web__zz_reader";
CREATE POLICY "zz_reader__insert__policy" ON "Web"."Tag" AS PERMISSIVE FOR INSERT TO "w__Web__zz_reader" WITH CHECK (true);
GRANT USAGE ON SCHEMA "Web" TO "r__Web__zz_reader";
GRANT USAGE ON SCHEMA "Web" TO "w__Web__zz_reader";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/self-joined-test/web.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE TYPE "__grizzle__Web".t__zmpb5aqyofnufcr2vwiznmvxsujc64wj3c5ubopshk4lqerhqtma AS ("tag" text);
CREATE TYPE "__grizzle__Web".t__iiopv7heshwkncf7sgjzozwofqpsjcbhaqs3qads3zkkmiupqq4q AS ("item" "Web"."ItemId", "tag" text);
GRANT USAGE ON SCHEMA "__grizzle__Web" TO "r__Web__zz_reader";
GRANT "w__Web__zz_reader" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Web" TO "w__Web__zz_reader";
CREATE FUNCTION "__grizzle__Web".w__uvki4rn53ajr25tdgzpe5zumw6oqv7swmb3jc7wkbyfsfokqg4yq(p__1 "__grizzle__Web".t__iiopv7heshwkncf7sgjzozwofqpsjcbhaqs3qads3zkkmiupqq4q[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__constraint text;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tBEGIN\n\t\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\t\tINSERT INTO "Web"."Tag" AS g__1 ("item", "tag") SELECT * FROM (SELECT g__0."item" AS "item", g__0."tag" AS "tag" FROM unnest($1) AS g__0("item", "tag") ORDER BY g__0."item", g__0."tag" OFFSET 0) AS q__2 ON CONFLICT ("item", "tag") DO NOTHING;\n\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\tEXCEPTION WHEN foreign_key_violation THEN\n\t\tGET STACKED DIAGNOSTICS __constraint = CONSTRAINT_NAME;\n\t\tIF __constraint = E''taggedItem'' THEN\n\t\t\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Web"."Item__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\t\t\tSELECT coalesce(array_agg(DISTINCT ROW(__v."item", __v."tag")::text ORDER BY ROW(__v."item", __v."tag")::text), ''{}'') INTO __keys FROM (SELECT g__0."item" AS "item", g__0."tag" AS "tag" FROM unnest($1) AS g__0("item", "tag") WHERE NOT EXISTS (SELECT 1 FROM "Web"."Item" AS g__1 WHERE g__1."id" = g__0."item") OFFSET 0) AS __v;\n\t\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''23503'', CONSTRAINT = E''taggedItem'', MESSAGE = E''taggedItem'', DETAIL = __keys::text;\n\t\tEND IF;\n\t\tRAISE;\n\tEND;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Web".w__uvki4rn53ajr25tdgzpe5zumw6oqv7swmb3jc7wkbyfsfokqg4yq("__grizzle__Web".t__iiopv7heshwkncf7sgjzozwofqpsjcbhaqs3qads3zkkmiupqq4q[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Web".w__uvki4rn53ajr25tdgzpe5zumw6oqv7swmb3jc7wkbyfsfokqg4yq("__grizzle__Web".t__iiopv7heshwkncf7sgjzozwofqpsjcbhaqs3qads3zkkmiupqq4q[]) TO "r__Web__zz_reader";
ALTER FUNCTION "__grizzle__Web".w__uvki4rn53ajr25tdgzpe5zumw6oqv7swmb3jc7wkbyfsfokqg4yq("__grizzle__Web".t__iiopv7heshwkncf7sgjzozwofqpsjcbhaqs3qads3zkkmiupqq4q[]) OWNER TO "w__Web__zz_reader";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
GRANT USAGE ON SCHEMA "__grizzle__Web" TO "r__Web__zz_reader";
GRANT "w__Web__zz_reader" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Web" TO "w__Web__zz_reader";
CREATE FUNCTION "__grizzle__Web".w__6v7j2vvft5ib34vi4qynh4eldqfbjwirjmrkvwbivncolia64qtq(p__1 "Web"."ItemId"[], p__2 text[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__constraint text;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tBEGIN\n\t\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\t\tINSERT INTO "Web"."Tag" AS g__1 ("item", "tag") SELECT * FROM (SELECT g__0."item" AS "item", g__0."tag" AS "tag" FROM unnest($1, $2) AS g__0("item", "tag") ORDER BY g__0."item", g__0."tag" OFFSET 0) AS q__2 ON CONFLICT ("item", "tag") DO NOTHING;\n\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\tEXCEPTION WHEN foreign_key_violation THEN\n\t\tGET STACKED DIAGNOSTICS __constraint = CONSTRAINT_NAME;\n\t\tIF __constraint = E''taggedItem'' THEN\n\t\t\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Web"."Item__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\t\t\tSELECT coalesce(array_agg(DISTINCT ROW(__v."item", __v."tag")::text ORDER BY ROW(__v."item", __v."tag")::text), ''{}'') INTO __keys FROM (SELECT g__0."item" AS "item", g__0."tag" AS "tag" FROM unnest($1, $2) AS g__0("item", "tag") WHERE NOT EXISTS (SELECT 1 FROM "Web"."Item" AS g__1 WHERE g__1."id" = g__0."item") OFFSET 0) AS __v;\n\t\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''23503'', CONSTRAINT = E''taggedItem'', MESSAGE = E''taggedItem'', DETAIL = __keys::text;\n\t\tEND IF;\n\t\tRAISE;\n\tEND;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Web".w__6v7j2vvft5ib34vi4qynh4eldqfbjwirjmrkvwbivncolia64qtq("Web"."ItemId"[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Web".w__6v7j2vvft5ib34vi4qynh4eldqfbjwirjmrkvwbivncolia64qtq("Web"."ItemId"[], text[]) TO "r__Web__zz_reader";
ALTER FUNCTION "__grizzle__Web".w__6v7j2vvft5ib34vi4qynh4eldqfbjwirjmrkvwbivncolia64qtq("Web"."ItemId"[], text[]) OWNER TO "w__Web__zz_reader";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CREATE TYPE "__grizzle__Web".t__zmpb5aqyofnufcr2vwiznmvxsujc64wj3c5ubopshk4lqerhqtma AS ("tag" text);
CREATE TYPE "__grizzle__Web".t__iiopv7heshwkncf7sgjzozwofqpsjcbhaqs3qads3zkkmiupqq4q AS ("item" "Web"."ItemId", "tag" text);
GRANT USAGE ON SCHEMA "__grizzle__Web" TO "r__Web__zz_reader";
GRANT "w__Web__zz_reader" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Web" TO "w__Web__zz_reader";
CREATE FUNCTION "__grizzle__Web".w__uvki4rn53ajr25tdgzpe5zumw6oqv7swmb3jc7wkbyfsfokqg4yq(p__1 "__grizzle__Web".t__iiopv7heshwkncf7sgjzozwofqpsjcbhaqs3qads3zkkmiupqq4q[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__constraint text;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tBEGIN\n\t\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\t\tINSERT INTO "Web"."Tag" AS g__1 ("item", "tag") SELECT * FROM (SELECT g__0."item" AS "item", g__0."tag" AS "tag" FROM unnest($1) AS g__0("item", "tag") ORDER BY g__0."item", g__0."tag" OFFSET 0) AS q__2 ON CONFLICT ("item", "tag") DO NOTHING;\n\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\tEXCEPTION WHEN foreign_key_violation THEN\n\t\tGET STACKED DIAGNOSTICS __constraint = CONSTRAINT_NAME;\n\t\tIF __constraint = E''taggedItem'' THEN\n\t\t\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Web"."Item__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\t\t\tSELECT coalesce(array_agg(DISTINCT ROW(__v."item", __v."tag")::text ORDER BY ROW(__v."item", __v."tag")::text), ''{}'') INTO __keys FROM (SELECT g__0."item" AS "item", g__0."tag" AS "tag" FROM unnest($1) AS g__0("item", "tag") WHERE NOT EXISTS (SELECT 1 FROM "Web"."Item" AS g__1 WHERE g__1."id" = g__0."item") OFFSET 0) AS __v;\n\t\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''23503'', CONSTRAINT = E''taggedItem'', MESSAGE = E''taggedItem'', DETAIL = __keys::text;\n\t\tEND IF;\n\t\tRAISE;\n\tEND;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Web".w__uvki4rn53ajr25tdgzpe5zumw6oqv7swmb3jc7wkbyfsfokqg4yq("__grizzle__Web".t__iiopv7heshwkncf7sgjzozwofqpsjcbhaqs3qads3zkkmiupqq4q[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Web".w__uvki4rn53ajr25tdgzpe5zumw6oqv7swmb3jc7wkbyfsfokqg4yq("__grizzle__Web".t__iiopv7heshwkncf7sgjzozwofqpsjcbhaqs3qads3zkkmiupqq4q[]) TO "r__Web__zz_reader";
ALTER FUNCTION "__grizzle__Web".w__uvki4rn53ajr25tdgzpe5zumw6oqv7swmb3jc7wkbyfsfokqg4yq("__grizzle__Web".t__iiopv7heshwkncf7sgjzozwofqpsjcbhaqs3qads3zkkmiupqq4q[]) OWNER TO "w__Web__zz_reader";
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/self-joined-test/web.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Web" FROM "w__Web__zz_reader";
REVOKE "w__Web__zz_reader" FROM CURRENT_USER;
