CREATE ROLE "r__Bags__packer" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__Bags__packer" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "l__Bags__packing" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 4;
ALTER ROLE "l__Bags__packing" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__Bags__packing" SET TimeZone = 'UTC';
ALTER ROLE "l__Bags__packing" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__Bags__packing" SET IntervalStyle = 'postgres';
ALTER ROLE "l__Bags__packing" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__Bags__packing''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__Bags__packing'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
GRANT "r__Bags__packer" TO "l__Bags__packing" WITH INHERIT FALSE, SET TRUE;
CREATE SCHEMA "__grizzle__Bags";
CREATE ROLE "Bags__internals" NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA "__grizzle__Bags" TO "Bags__internals";
CREATE TABLE "__grizzle__Bags".contract (id bytea CONSTRAINT id__not_null NOT NULL, CONSTRAINT contract__pkey PRIMARY KEY (id), CONSTRAINT contract__id__check CHECK (pg_catalog.octet_length(id) = 32)) USING heap;
CREATE TABLE "__grizzle__Bags".contract_member (contract bytea CONSTRAINT contract__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT contract_member__pkey PRIMARY KEY (contract, login), CONSTRAINT contract_member__member__check CHECK (pg_catalog.octet_length(member) = 32)) USING heap;
CREATE TABLE "__grizzle__Bags".generation (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT generation__pkey PRIMARY KEY (ordinal), CONSTRAINT generation__folder__key UNIQUE (folder), CONSTRAINT generation__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Bags".migration_history (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, file text CONSTRAINT file__not_null NOT NULL, digest bytea CONSTRAINT digest__not_null NOT NULL, CONSTRAINT migration_history__pkey PRIMARY KEY (ordinal), CONSTRAINT migration_history__folder__file__key UNIQUE (folder, file), CONSTRAINT migration_history__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Bags".installation (id bool CONSTRAINT id__not_null NOT NULL, state text CONSTRAINT state__not_null NOT NULL, advice_mode text CONSTRAINT advice_mode__not_null NOT NULL, CONSTRAINT installation__pkey PRIMARY KEY (id), CONSTRAINT installation__id__check CHECK (id), CONSTRAINT installation__state__check CHECK (state IN (E'ready', E'migrating')), CONSTRAINT installation__advice_mode__check CHECK (advice_mode IN (E'Off', E'On'))) USING heap;
CREATE TABLE "__grizzle__Bags".accepted_contract (contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT accepted_contract__pkey PRIMARY KEY (contract)) USING heap;
CREATE TABLE "__grizzle__Bags".binding_lease (deployment text CONSTRAINT deployment__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT binding_lease__pkey PRIMARY KEY (deployment, login, member)) USING heap;
CREATE TABLE "__grizzle__Bags".plan_verdict (mode text CONSTRAINT mode__not_null NOT NULL, statement text CONSTRAINT statement__not_null NOT NULL, verdict text CONSTRAINT verdict__not_null NOT NULL, notes text[] CONSTRAINT notes__not_null NOT NULL, CONSTRAINT plan_verdict__pkey PRIMARY KEY (mode, statement)) USING heap;
CREATE TABLE "__grizzle__Bags".cache_probe (id bool CONSTRAINT id__not_null NOT NULL, n int8 CONSTRAINT n__not_null NOT NULL, CONSTRAINT cache_probe__pkey PRIMARY KEY (id), CONSTRAINT cache_probe__id__check CHECK (id)) USING heap;
ALTER TABLE "__grizzle__Bags".contract_member ADD CONSTRAINT contract_member__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Bags".contract (id);
ALTER TABLE "__grizzle__Bags".generation ADD CONSTRAINT generation__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Bags".contract (id);
ALTER TABLE "__grizzle__Bags".migration_history ADD CONSTRAINT migration_history__folder__fkey FOREIGN KEY (folder) REFERENCES "__grizzle__Bags".generation (folder);
ALTER TABLE "__grizzle__Bags".accepted_contract ADD CONSTRAINT accepted_contract__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Bags".contract (id);
GRANT SELECT (state) ON TABLE "__grizzle__Bags".installation TO "Bags__internals";
GRANT SELECT (advice_mode) ON TABLE "__grizzle__Bags".installation TO "Bags__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Bags".accepted_contract TO "Bags__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Bags".contract_member TO "Bags__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Bags".contract_member TO "Bags__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Bags".contract_member TO "Bags__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Bags".generation TO "Bags__internals";
GRANT SELECT (deployment) ON TABLE "__grizzle__Bags".binding_lease TO "Bags__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Bags".binding_lease TO "Bags__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Bags".binding_lease TO "Bags__internals";
GRANT INSERT (deployment) ON TABLE "__grizzle__Bags".binding_lease TO "Bags__internals";
GRANT INSERT (login) ON TABLE "__grizzle__Bags".binding_lease TO "Bags__internals";
GRANT INSERT (member) ON TABLE "__grizzle__Bags".binding_lease TO "Bags__internals";
GRANT SELECT (n) ON TABLE "__grizzle__Bags".cache_probe TO "Bags__internals";
GRANT UPDATE (n) ON TABLE "__grizzle__Bags".cache_probe TO "Bags__internals";
GRANT SELECT (mode) ON TABLE "__grizzle__Bags".plan_verdict TO "Bags__internals";
GRANT SELECT (statement) ON TABLE "__grizzle__Bags".plan_verdict TO "Bags__internals";
GRANT SELECT (verdict) ON TABLE "__grizzle__Bags".plan_verdict TO "Bags__internals";
GRANT SELECT (notes) ON TABLE "__grizzle__Bags".plan_verdict TO "Bags__internals";
GRANT INSERT (mode) ON TABLE "__grizzle__Bags".plan_verdict TO "Bags__internals";
GRANT INSERT (statement) ON TABLE "__grizzle__Bags".plan_verdict TO "Bags__internals";
GRANT INSERT (verdict) ON TABLE "__grizzle__Bags".plan_verdict TO "Bags__internals";
GRANT INSERT (notes) ON TABLE "__grizzle__Bags".plan_verdict TO "Bags__internals";
GRANT UPDATE (verdict) ON TABLE "__grizzle__Bags".plan_verdict TO "Bags__internals";
GRANT UPDATE (notes) ON TABLE "__grizzle__Bags".plan_verdict TO "Bags__internals";
GRANT "Bags__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Bags" TO "Bags__internals";
CREATE FUNCTION "__grizzle__Bags".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Bags".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Bags".accepted_contract AS g__1, "__grizzle__Bags".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Bags".fence(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Bags".fence(bytea) TO "l__Bags__packing";
ALTER FUNCTION "__grizzle__Bags".fence(bytea) OWNER TO "Bags__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Bags" FROM "Bags__internals";
REVOKE "Bags__internals" FROM CURRENT_USER;
GRANT "Bags__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Bags" TO "Bags__internals";
CREATE FUNCTION "__grizzle__Bags".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__Bags".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Bags".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Bags".accepted_contract AS g__1, "__grizzle__Bags".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Bags".lease_binding(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Bags".lease_binding(text, bytea) TO "l__Bags__packing";
ALTER FUNCTION "__grizzle__Bags".lease_binding(text, bytea) OWNER TO "Bags__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Bags" FROM "Bags__internals";
REVOKE "Bags__internals" FROM CURRENT_USER;
GRANT "Bags__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Bags" TO "Bags__internals";
CREATE FUNCTION "__grizzle__Bags".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN g__3.c__0 THEN E''Behind'' WHEN g__4.c__0 THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__Bags".installation AS g__0, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Bags".accepted_contract AS g__1, "__grizzle__Bags".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__3, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Bags".generation AS g__1, "__grizzle__Bags".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__4';
REVOKE ALL ON FUNCTION "__grizzle__Bags".diagnose(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Bags".diagnose(bytea) TO "l__Bags__packing";
ALTER FUNCTION "__grizzle__Bags".diagnose(bytea) OWNER TO "Bags__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Bags" FROM "Bags__internals";
REVOKE "Bags__internals" FROM CURRENT_USER;
GRANT "Bags__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Bags" TO "Bags__internals";
CREATE FUNCTION "__grizzle__Bags".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__Bags".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__Bags".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Bags".handshake() TO "l__Bags__packing";
ALTER FUNCTION "__grizzle__Bags".handshake() OWNER TO "Bags__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Bags" FROM "Bags__internals";
REVOKE "Bags__internals" FROM CURRENT_USER;
GRANT "Bags__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Bags" TO "Bags__internals";
CREATE FUNCTION "__grizzle__Bags".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__Bags".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
REVOKE ALL ON FUNCTION "__grizzle__Bags".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Bags".cache_probe_bump() TO "l__Bags__packing";
ALTER FUNCTION "__grizzle__Bags".cache_probe_bump() OWNER TO "Bags__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Bags" FROM "Bags__internals";
REVOKE "Bags__internals" FROM CURRENT_USER;
GRANT "Bags__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Bags" TO "Bags__internals";
CREATE FUNCTION "__grizzle__Bags".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__Bags".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
REVOKE ALL ON FUNCTION "__grizzle__Bags".record_plan_verdict(text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Bags".record_plan_verdict(text, text, text, text[]) TO "l__Bags__packing";
ALTER FUNCTION "__grizzle__Bags".record_plan_verdict(text, text, text, text[]) OWNER TO "Bags__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Bags" FROM "Bags__internals";
REVOKE "Bags__internals" FROM CURRENT_USER;
CREATE FUNCTION "__grizzle__Bags".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY INVOKER AS E'BEGIN\n\tUPDATE "__grizzle__Bags".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Bags".transition(text, text) FROM PUBLIC;
CREATE VIEW "__grizzle__Bags".call_gate WITH (security_barrier = true) AS SELECT true FROM "__grizzle__Bags".accepted_contract AS g__0 WHERE false;
GRANT USAGE ON SCHEMA "__grizzle__Bags" TO "l__Bags__packing";
GRANT SELECT (n) ON TABLE "__grizzle__Bags".cache_probe TO "l__Bags__packing";
GRANT SELECT ON TABLE "__grizzle__Bags".call_gate TO "l__Bags__packing";
CREATE SCHEMA "Bags";
CREATE TABLE "Bags"."Line" ("at" int8 CONSTRAINT "at__not_null" NOT NULL, "bag" int8 CONSTRAINT "bag__not_null" NOT NULL, "w" int4 CONSTRAINT "w__not_null" NOT NULL, CONSTRAINT "Line__pkey" PRIMARY KEY ("bag", "at"), CONSTRAINT "at__natural__check" CHECK ("at" >= 0)) USING heap;
CREATE TABLE "Bags"."Bag" ("bag" int8 CONSTRAINT "bag__not_null" NOT NULL, "heaviest" int4 CONSTRAINT "heaviest__not_null" NOT NULL, "n" int8 CONSTRAINT "n__not_null" NOT NULL, "total" int4 CONSTRAINT "total__not_null" NOT NULL, CONSTRAINT "Bag__pkey" PRIMARY KEY ("bag"), CONSTRAINT "n__natural__check" CHECK ("n" >= 0)) USING heap;
ALTER TABLE "Bags"."Line" ADD CONSTRAINT "lines" FOREIGN KEY ("bag") REFERENCES "Bags"."Bag" ("bag");
ALTER TABLE "Bags"."Bag" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Bags"."Line" ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA "Bags" TO "r__Bags__packer";
GRANT USAGE ON SCHEMA "Bags" TO "w__Bags__packer";
GRANT SELECT ("bag") ON TABLE "Bags"."Bag" TO "r__Bags__packer";
GRANT SELECT ("heaviest") ON TABLE "Bags"."Bag" TO "r__Bags__packer";
GRANT SELECT ("n") ON TABLE "Bags"."Bag" TO "r__Bags__packer";
GRANT SELECT ("total") ON TABLE "Bags"."Bag" TO "r__Bags__packer";
CREATE POLICY "packer__select__policy" ON "Bags"."Bag" AS PERMISSIVE FOR SELECT TO "r__Bags__packer" USING (true);
GRANT SELECT ("bag") ON TABLE "Bags"."Bag" TO "w__Bags__packer";
GRANT SELECT ("heaviest") ON TABLE "Bags"."Bag" TO "w__Bags__packer";
GRANT SELECT ("n") ON TABLE "Bags"."Bag" TO "w__Bags__packer";
GRANT SELECT ("total") ON TABLE "Bags"."Bag" TO "w__Bags__packer";
CREATE POLICY "packer__writer_select__policy" ON "Bags"."Bag" AS PERMISSIVE FOR SELECT TO "w__Bags__packer" USING (true);
GRANT INSERT ("bag") ON TABLE "Bags"."Bag" TO "w__Bags__packer";
GRANT INSERT ("heaviest") ON TABLE "Bags"."Bag" TO "w__Bags__packer";
GRANT INSERT ("n") ON TABLE "Bags"."Bag" TO "w__Bags__packer";
GRANT INSERT ("total") ON TABLE "Bags"."Bag" TO "w__Bags__packer";
CREATE POLICY "packer__insert__policy" ON "Bags"."Bag" AS PERMISSIVE FOR INSERT TO "w__Bags__packer" WITH CHECK (true);
GRANT SELECT ("at") ON TABLE "Bags"."Line" TO "w__Bags__packer";
GRANT SELECT ("bag") ON TABLE "Bags"."Line" TO "w__Bags__packer";
GRANT SELECT ("w") ON TABLE "Bags"."Line" TO "w__Bags__packer";
CREATE POLICY "packer__writer_select__policy" ON "Bags"."Line" AS PERMISSIVE FOR SELECT TO "w__Bags__packer" USING (true);
GRANT INSERT ("at") ON TABLE "Bags"."Line" TO "w__Bags__packer";
GRANT INSERT ("bag") ON TABLE "Bags"."Line" TO "w__Bags__packer";
GRANT INSERT ("w") ON TABLE "Bags"."Line" TO "w__Bags__packer";
CREATE POLICY "packer__insert__policy" ON "Bags"."Line" AS PERMISSIVE FOR INSERT TO "w__Bags__packer" WITH CHECK (true);
GRANT SELECT ("bag") ON TABLE "Bags"."Bag" TO "w__Bags__packer";
GRANT SELECT ("n") ON TABLE "Bags"."Bag" TO "w__Bags__packer";
GRANT SELECT ("heaviest") ON TABLE "Bags"."Bag" TO "w__Bags__packer";
GRANT SELECT ("total") ON TABLE "Bags"."Bag" TO "w__Bags__packer";
GRANT SELECT ("bag") ON TABLE "Bags"."Line" TO "w__Bags__packer";
GRANT SELECT ("at") ON TABLE "Bags"."Line" TO "w__Bags__packer";
GRANT UPDATE ("n") ON TABLE "Bags"."Bag" TO "w__Bags__packer";
GRANT UPDATE ("heaviest") ON TABLE "Bags"."Bag" TO "w__Bags__packer";
GRANT UPDATE ("total") ON TABLE "Bags"."Bag" TO "w__Bags__packer";
CREATE POLICY "packer__append_select__policy" ON "Bags"."Bag" AS PERMISSIVE FOR SELECT TO "w__Bags__packer" USING (true);
CREATE POLICY "packer__append_select__policy" ON "Bags"."Line" AS PERMISSIVE FOR SELECT TO "w__Bags__packer" USING (true);
CREATE POLICY "packer__append__policy" ON "Bags"."Bag" AS PERMISSIVE FOR UPDATE TO "w__Bags__packer" USING (true) WITH CHECK (true);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/bags/bags.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE TYPE "__grizzle__Bags".t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq AS ("at" int8, "bag" int8, "w" int4);
CREATE TYPE "__grizzle__Bags".t__ntbo3joic46bgyg27lo5jces6gke4qxg45aau7mnffqn4ervs3sa AS ("bag" int8);
GRANT USAGE ON SCHEMA "__grizzle__Bags" TO "r__Bags__packer";
GRANT "w__Bags__packer" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Bags" TO "w__Bags__packer";
CREATE FUNCTION "__grizzle__Bags".w__ewiyd2vznfh6u5y3ybantai2ocb32cvqjgxivmlx7l2f3bidekkq(p__1 "__grizzle__Bags".t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) JOIN_ORDER(q__3 g__1) NESTED_LOOP_PLAIN(g__1) INDEX_SCAN(g__1 "Bags"."Bag__pkey") NO_GATHER(q__3) NO_GATHER(g__1)'';\n\tWITH q__2 AS MATERIALIZED (SELECT g__0."bag" AS "bag" FROM unnest($1) AS g__0("at", "bag", "w")) UPDATE "Bags"."Bag" AS g__1 SET "n" = g__1."n" FROM (SELECT g__4."bag" AS "bag" FROM q__2 AS g__4 GROUP BY g__4."bag" ORDER BY "bag") AS q__3 WHERE g__1."bag" = q__3."bag";\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@q__3 g__1@q__3) NO_GATHER(g__0@q__3) INDEX_SCAN(g__1@q__3 "Bags"."Line__pkey") NO_GATHER(g__1@q__3) NESTED_LOOP_PLAIN(g__1@q__3) JOIN_ORDER(q__4@__v g__5@__v g__2@__v) NESTED_LOOP_PLAIN(g__2@__v) INDEX_SCAN(g__2@__v "Bags"."Bag__pkey") NO_GATHER(q__4@__v) NO_GATHER(g__2@__v) NO_GATHER(g__5@__v) NO_GATHER(__v)'';\n\tWITH q__3 AS MATERIALIZED (SELECT g__0."at" AS "at", g__0."bag" AS "bag", g__0."w" AS "w" FROM unnest($1) AS g__0("at", "bag", "w") WHERE NOT EXISTS (SELECT 1 FROM "Bags"."Line" AS g__1 WHERE g__1."bag" = g__0."bag" AND g__1."at" = g__0."at")) SELECT coalesce(array_agg(DISTINCT ROW(__v."bag", __v."at")::text ORDER BY ROW(__v."bag", __v."at")::text), ''{}'') INTO __keys FROM (SELECT g__5."bag" AS "bag", g__5."at" AS "at" FROM (SELECT g__6."bag" AS "bag", count(*) AS c__0 FROM q__3 AS g__6 GROUP BY g__6."bag") AS q__4, q__3 AS g__5 WHERE g__5."bag" = q__4."bag" AND NOT EXISTS (SELECT g__2."bag" AS "bag" FROM "Bags"."Bag" AS g__2 WHERE g__2."bag" = q__4."bag" AND (g__5."at" >= g__2."n" AND g__5."at" < g__2."n" + q__4.c__0)) OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''lines'', MESSAGE = E''lines'', DETAIL = __keys::text;\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@q__3 g__1@q__3) NO_GATHER(g__0@q__3) INDEX_SCAN(g__1@q__3 "Bags"."Line__pkey") NO_GATHER(g__1@q__3) NESTED_LOOP_PLAIN(g__1@q__3) JOIN_ORDER(q__4 g__2) NESTED_LOOP_PLAIN(g__2) INDEX_SCAN(g__2 "Bags"."Bag__pkey") NO_GATHER(q__4) NO_GATHER(g__2)'';\n\tWITH q__3 AS MATERIALIZED (SELECT g__0."at" AS "at", g__0."bag" AS "bag", g__0."w" AS "w" FROM unnest($1) AS g__0("at", "bag", "w") WHERE NOT EXISTS (SELECT 1 FROM "Bags"."Line" AS g__1 WHERE g__1."bag" = g__0."bag" AND g__1."at" = g__0."at")) UPDATE "Bags"."Bag" AS g__2 SET "n" = g__2."n" + q__4.c__0, "heaviest" = GREATEST(g__2."heaviest", q__4.c__1), "total" = g__2."total" + q__4.c__2 FROM (SELECT g__5."bag" AS "bag", count(*) AS c__0, coalesce(max(g__5."w"), (-2147483648)) AS c__1, coalesce(sum(g__5."w"), 0) AS c__2 FROM q__3 AS g__5 GROUP BY g__5."bag" ORDER BY "bag") AS q__4 WHERE g__2."bag" = q__4."bag";\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Bags"."Line" AS g__1 ("at", "bag", "w") SELECT * FROM (SELECT g__0."at" AS "at", g__0."bag" AS "bag", g__0."w" AS "w" FROM unnest($1) AS g__0("at", "bag", "w") ORDER BY g__0."bag", g__0."at" OFFSET 0) AS q__2 ON CONFLICT ("bag", "at") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Bags"."Line__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."at", __v."bag")::text ORDER BY ROW(__v."at", __v."bag")::text), ''{}'') INTO __keys FROM (SELECT g__0."at" AS "at", g__0."bag" AS "bag" FROM unnest($1) AS g__0("at", "bag", "w") JOIN "Bags"."Line" AS g__1 ON g__1."bag" = g__0."bag" AND g__1."at" = g__0."at" AND g__1."w" <> g__0."w" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Line__pkey'', MESSAGE = E''Line__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Bags".w__ewiyd2vznfh6u5y3ybantai2ocb32cvqjgxivmlx7l2f3bidekkq("__grizzle__Bags".t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Bags".w__ewiyd2vznfh6u5y3ybantai2ocb32cvqjgxivmlx7l2f3bidekkq("__grizzle__Bags".t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq[]) TO "r__Bags__packer";
ALTER FUNCTION "__grizzle__Bags".w__ewiyd2vznfh6u5y3ybantai2ocb32cvqjgxivmlx7l2f3bidekkq("__grizzle__Bags".t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq[]) OWNER TO "w__Bags__packer";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
GRANT USAGE ON SCHEMA "__grizzle__Bags" TO "r__Bags__packer";
GRANT "w__Bags__packer" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Bags" TO "w__Bags__packer";
CREATE FUNCTION "__grizzle__Bags".w__ar5jpuzahvtz2d72cjyvf4l4magaunxdgn6pnwrujsvkgmrfl6ja(p__1 int8[], p__2 int8[], p__3 int4[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__3), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__3) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__3) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) JOIN_ORDER(q__3 g__1) NESTED_LOOP_PLAIN(g__1) INDEX_SCAN(g__1 "Bags"."Bag__pkey") NO_GATHER(q__3) NO_GATHER(g__1)'';\n\tWITH q__2 AS MATERIALIZED (SELECT g__0."bag" AS "bag" FROM unnest($1, $2, $3) AS g__0("at", "bag", "w")) UPDATE "Bags"."Bag" AS g__1 SET "n" = g__1."n" FROM (SELECT g__4."bag" AS "bag" FROM q__2 AS g__4 GROUP BY g__4."bag" ORDER BY "bag") AS q__3 WHERE g__1."bag" = q__3."bag";\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@q__3 g__1@q__3) NO_GATHER(g__0@q__3) INDEX_SCAN(g__1@q__3 "Bags"."Line__pkey") NO_GATHER(g__1@q__3) NESTED_LOOP_PLAIN(g__1@q__3) JOIN_ORDER(q__4@__v g__5@__v g__2@__v) NESTED_LOOP_PLAIN(g__2@__v) INDEX_SCAN(g__2@__v "Bags"."Bag__pkey") NO_GATHER(q__4@__v) NO_GATHER(g__2@__v) NO_GATHER(g__5@__v) NO_GATHER(__v)'';\n\tWITH q__3 AS MATERIALIZED (SELECT g__0."at" AS "at", g__0."bag" AS "bag", g__0."w" AS "w" FROM unnest($1, $2, $3) AS g__0("at", "bag", "w") WHERE NOT EXISTS (SELECT 1 FROM "Bags"."Line" AS g__1 WHERE g__1."bag" = g__0."bag" AND g__1."at" = g__0."at")) SELECT coalesce(array_agg(DISTINCT ROW(__v."bag", __v."at")::text ORDER BY ROW(__v."bag", __v."at")::text), ''{}'') INTO __keys FROM (SELECT g__5."bag" AS "bag", g__5."at" AS "at" FROM (SELECT g__6."bag" AS "bag", count(*) AS c__0 FROM q__3 AS g__6 GROUP BY g__6."bag") AS q__4, q__3 AS g__5 WHERE g__5."bag" = q__4."bag" AND NOT EXISTS (SELECT g__2."bag" AS "bag" FROM "Bags"."Bag" AS g__2 WHERE g__2."bag" = q__4."bag" AND (g__5."at" >= g__2."n" AND g__5."at" < g__2."n" + q__4.c__0)) OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''lines'', MESSAGE = E''lines'', DETAIL = __keys::text;\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@q__3 g__1@q__3) NO_GATHER(g__0@q__3) INDEX_SCAN(g__1@q__3 "Bags"."Line__pkey") NO_GATHER(g__1@q__3) NESTED_LOOP_PLAIN(g__1@q__3) JOIN_ORDER(q__4 g__2) NESTED_LOOP_PLAIN(g__2) INDEX_SCAN(g__2 "Bags"."Bag__pkey") NO_GATHER(q__4) NO_GATHER(g__2)'';\n\tWITH q__3 AS MATERIALIZED (SELECT g__0."at" AS "at", g__0."bag" AS "bag", g__0."w" AS "w" FROM unnest($1, $2, $3) AS g__0("at", "bag", "w") WHERE NOT EXISTS (SELECT 1 FROM "Bags"."Line" AS g__1 WHERE g__1."bag" = g__0."bag" AND g__1."at" = g__0."at")) UPDATE "Bags"."Bag" AS g__2 SET "n" = g__2."n" + q__4.c__0, "heaviest" = GREATEST(g__2."heaviest", q__4.c__1), "total" = g__2."total" + q__4.c__2 FROM (SELECT g__5."bag" AS "bag", count(*) AS c__0, coalesce(max(g__5."w"), (-2147483648)) AS c__1, coalesce(sum(g__5."w"), 0) AS c__2 FROM q__3 AS g__5 GROUP BY g__5."bag" ORDER BY "bag") AS q__4 WHERE g__2."bag" = q__4."bag";\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Bags"."Line" AS g__1 ("at", "bag", "w") SELECT * FROM (SELECT g__0."at" AS "at", g__0."bag" AS "bag", g__0."w" AS "w" FROM unnest($1, $2, $3) AS g__0("at", "bag", "w") ORDER BY g__0."bag", g__0."at" OFFSET 0) AS q__2 ON CONFLICT ("bag", "at") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Bags"."Line__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."at", __v."bag")::text ORDER BY ROW(__v."at", __v."bag")::text), ''{}'') INTO __keys FROM (SELECT g__0."at" AS "at", g__0."bag" AS "bag" FROM unnest($1, $2, $3) AS g__0("at", "bag", "w") JOIN "Bags"."Line" AS g__1 ON g__1."bag" = g__0."bag" AND g__1."at" = g__0."at" AND g__1."w" <> g__0."w" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Line__pkey'', MESSAGE = E''Line__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Bags".w__ar5jpuzahvtz2d72cjyvf4l4magaunxdgn6pnwrujsvkgmrfl6ja(int8[], int8[], int4[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Bags".w__ar5jpuzahvtz2d72cjyvf4l4magaunxdgn6pnwrujsvkgmrfl6ja(int8[], int8[], int4[]) TO "r__Bags__packer";
ALTER FUNCTION "__grizzle__Bags".w__ar5jpuzahvtz2d72cjyvf4l4magaunxdgn6pnwrujsvkgmrfl6ja(int8[], int8[], int4[]) OWNER TO "w__Bags__packer";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CREATE TYPE "__grizzle__Bags".t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq AS ("at" int8, "bag" int8, "w" int4);
CREATE TYPE "__grizzle__Bags".t__ntbo3joic46bgyg27lo5jces6gke4qxg45aau7mnffqn4ervs3sa AS ("bag" int8);
GRANT USAGE ON SCHEMA "__grizzle__Bags" TO "r__Bags__packer";
GRANT "w__Bags__packer" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Bags" TO "w__Bags__packer";
CREATE FUNCTION "__grizzle__Bags".w__ewiyd2vznfh6u5y3ybantai2ocb32cvqjgxivmlx7l2f3bidekkq(p__1 "__grizzle__Bags".t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) JOIN_ORDER(q__3 g__1) NESTED_LOOP_PLAIN(g__1) INDEX_SCAN(g__1 "Bags"."Bag__pkey") NO_GATHER(q__3) NO_GATHER(g__1)'';\n\tWITH q__2 AS MATERIALIZED (SELECT g__0."bag" AS "bag" FROM unnest($1) AS g__0("at", "bag", "w")) UPDATE "Bags"."Bag" AS g__1 SET "n" = g__1."n" FROM (SELECT g__4."bag" AS "bag" FROM q__2 AS g__4 GROUP BY g__4."bag" ORDER BY "bag") AS q__3 WHERE g__1."bag" = q__3."bag";\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@q__3 g__1@q__3) NO_GATHER(g__0@q__3) INDEX_SCAN(g__1@q__3 "Bags"."Line__pkey") NO_GATHER(g__1@q__3) NESTED_LOOP_PLAIN(g__1@q__3) JOIN_ORDER(q__4@__v g__5@__v g__2@__v) NESTED_LOOP_PLAIN(g__2@__v) INDEX_SCAN(g__2@__v "Bags"."Bag__pkey") NO_GATHER(q__4@__v) NO_GATHER(g__2@__v) NO_GATHER(g__5@__v) NO_GATHER(__v)'';\n\tWITH q__3 AS MATERIALIZED (SELECT g__0."at" AS "at", g__0."bag" AS "bag", g__0."w" AS "w" FROM unnest($1) AS g__0("at", "bag", "w") WHERE NOT EXISTS (SELECT 1 FROM "Bags"."Line" AS g__1 WHERE g__1."bag" = g__0."bag" AND g__1."at" = g__0."at")) SELECT coalesce(array_agg(DISTINCT ROW(__v."bag", __v."at")::text ORDER BY ROW(__v."bag", __v."at")::text), ''{}'') INTO __keys FROM (SELECT g__5."bag" AS "bag", g__5."at" AS "at" FROM (SELECT g__6."bag" AS "bag", count(*) AS c__0 FROM q__3 AS g__6 GROUP BY g__6."bag") AS q__4, q__3 AS g__5 WHERE g__5."bag" = q__4."bag" AND NOT EXISTS (SELECT g__2."bag" AS "bag" FROM "Bags"."Bag" AS g__2 WHERE g__2."bag" = q__4."bag" AND (g__5."at" >= g__2."n" AND g__5."at" < g__2."n" + q__4.c__0)) OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''lines'', MESSAGE = E''lines'', DETAIL = __keys::text;\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@q__3 g__1@q__3) NO_GATHER(g__0@q__3) INDEX_SCAN(g__1@q__3 "Bags"."Line__pkey") NO_GATHER(g__1@q__3) NESTED_LOOP_PLAIN(g__1@q__3) JOIN_ORDER(q__4 g__2) NESTED_LOOP_PLAIN(g__2) INDEX_SCAN(g__2 "Bags"."Bag__pkey") NO_GATHER(q__4) NO_GATHER(g__2)'';\n\tWITH q__3 AS MATERIALIZED (SELECT g__0."at" AS "at", g__0."bag" AS "bag", g__0."w" AS "w" FROM unnest($1) AS g__0("at", "bag", "w") WHERE NOT EXISTS (SELECT 1 FROM "Bags"."Line" AS g__1 WHERE g__1."bag" = g__0."bag" AND g__1."at" = g__0."at")) UPDATE "Bags"."Bag" AS g__2 SET "n" = g__2."n" + q__4.c__0, "heaviest" = GREATEST(g__2."heaviest", q__4.c__1), "total" = g__2."total" + q__4.c__2 FROM (SELECT g__5."bag" AS "bag", count(*) AS c__0, coalesce(max(g__5."w"), (-2147483648)) AS c__1, coalesce(sum(g__5."w"), 0) AS c__2 FROM q__3 AS g__5 GROUP BY g__5."bag" ORDER BY "bag") AS q__4 WHERE g__2."bag" = q__4."bag";\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Bags"."Line" AS g__1 ("at", "bag", "w") SELECT * FROM (SELECT g__0."at" AS "at", g__0."bag" AS "bag", g__0."w" AS "w" FROM unnest($1) AS g__0("at", "bag", "w") ORDER BY g__0."bag", g__0."at" OFFSET 0) AS q__2 ON CONFLICT ("bag", "at") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Bags"."Line__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."at", __v."bag")::text ORDER BY ROW(__v."at", __v."bag")::text), ''{}'') INTO __keys FROM (SELECT g__0."at" AS "at", g__0."bag" AS "bag" FROM unnest($1) AS g__0("at", "bag", "w") JOIN "Bags"."Line" AS g__1 ON g__1."bag" = g__0."bag" AND g__1."at" = g__0."at" AND g__1."w" <> g__0."w" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Line__pkey'', MESSAGE = E''Line__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Bags".w__ewiyd2vznfh6u5y3ybantai2ocb32cvqjgxivmlx7l2f3bidekkq("__grizzle__Bags".t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Bags".w__ewiyd2vznfh6u5y3ybantai2ocb32cvqjgxivmlx7l2f3bidekkq("__grizzle__Bags".t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq[]) TO "r__Bags__packer";
ALTER FUNCTION "__grizzle__Bags".w__ewiyd2vznfh6u5y3ybantai2ocb32cvqjgxivmlx7l2f3bidekkq("__grizzle__Bags".t__jq6pop5grpjio5l54itxrb6hpjgc43m7lzuc5f7lfm2we55ccbaq[]) OWNER TO "w__Bags__packer";
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/bags/bags.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Bags" FROM "w__Bags__packer";
REVOKE "w__Bags__packer" FROM CURRENT_USER;
GRANT "w__Bags__packer" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Bags" TO "w__Bags__packer";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/bags/bags.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/bags/bags.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Bags".w__emgfyr2wcrnomm5iaczuz4h2vca5p5q7csbwsnza6q7tgnsqoiuq(p__1 "__grizzle__Bags".t__ntbo3joic46bgyg27lo5jces6gke4qxg45aau7mnffqn4ervs3sa[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Bags"."Bag" AS g__1 ("bag", "heaviest", "n", "total") SELECT * FROM (SELECT g__0."bag" AS "bag", (-2147483648)::int4 AS "heaviest", 0::int8 AS "n", 0::int4 AS "total" FROM unnest($1) AS g__0("bag") ORDER BY g__0."bag" OFFSET 0) AS q__2 ON CONFLICT ("bag") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Bags".w__emgfyr2wcrnomm5iaczuz4h2vca5p5q7csbwsnza6q7tgnsqoiuq("__grizzle__Bags".t__ntbo3joic46bgyg27lo5jces6gke4qxg45aau7mnffqn4ervs3sa[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Bags".w__emgfyr2wcrnomm5iaczuz4h2vca5p5q7csbwsnza6q7tgnsqoiuq("__grizzle__Bags".t__ntbo3joic46bgyg27lo5jces6gke4qxg45aau7mnffqn4ervs3sa[]) TO "r__Bags__packer";
ALTER FUNCTION "__grizzle__Bags".w__emgfyr2wcrnomm5iaczuz4h2vca5p5q7csbwsnza6q7tgnsqoiuq("__grizzle__Bags".t__ntbo3joic46bgyg27lo5jces6gke4qxg45aau7mnffqn4ervs3sa[]) OWNER TO "w__Bags__packer";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/bags/bags.ddl.sql
=======
CREATE FUNCTION "__grizzle__Bags".w__gqn6d7czi45ojarfawv7r6medgejjb4tsdzqapgyn7bxymehh6da(p__1 int8[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Bags"."Bag" AS g__1 ("bag", "heaviest", "n", "total") SELECT * FROM (SELECT g__0."bag" AS "bag", (-2147483648)::int4 AS "heaviest", 0::int8 AS "n", 0::int4 AS "total" FROM unnest($1) AS g__0("bag") ORDER BY g__0."bag" OFFSET 0) AS q__2 ON CONFLICT ("bag") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Bags".w__gqn6d7czi45ojarfawv7r6medgejjb4tsdzqapgyn7bxymehh6da(int8[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Bags".w__gqn6d7czi45ojarfawv7r6medgejjb4tsdzqapgyn7bxymehh6da(int8[]) TO "r__Bags__packer";
ALTER FUNCTION "__grizzle__Bags".w__gqn6d7czi45ojarfawv7r6medgejjb4tsdzqapgyn7bxymehh6da(int8[]) OWNER TO "w__Bags__packer";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/bags/bags.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Bags" FROM "w__Bags__packer";
REVOKE "w__Bags__packer" FROM CURRENT_USER;
