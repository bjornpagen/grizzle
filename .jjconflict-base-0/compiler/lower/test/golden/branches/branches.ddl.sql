CREATE ROLE "r__Branches__clerk" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__Branches__clerk" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "l__Branches__till" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 10;
ALTER ROLE "l__Branches__till" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__Branches__till" SET TimeZone = 'UTC';
ALTER ROLE "l__Branches__till" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__Branches__till" SET IntervalStyle = 'postgres';
ALTER ROLE "l__Branches__till" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__Branches__till''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__Branches__till'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
GRANT "r__Branches__clerk" TO "l__Branches__till" WITH INHERIT FALSE, SET TRUE;
CREATE SCHEMA "__grizzle__Branches";
CREATE ROLE "Branches__internals" NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA "__grizzle__Branches" TO "Branches__internals";
CREATE TABLE "__grizzle__Branches".contract (id bytea CONSTRAINT id__not_null NOT NULL, CONSTRAINT contract__pkey PRIMARY KEY (id), CONSTRAINT contract__id__check CHECK (pg_catalog.octet_length(id) = 32)) USING heap;
CREATE TABLE "__grizzle__Branches".contract_member (contract bytea CONSTRAINT contract__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT contract_member__pkey PRIMARY KEY (contract, login), CONSTRAINT contract_member__member__check CHECK (pg_catalog.octet_length(member) = 32)) USING heap;
CREATE TABLE "__grizzle__Branches".generation (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT generation__pkey PRIMARY KEY (ordinal), CONSTRAINT generation__folder__key UNIQUE (folder), CONSTRAINT generation__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Branches".migration_history (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, file text CONSTRAINT file__not_null NOT NULL, digest bytea CONSTRAINT digest__not_null NOT NULL, CONSTRAINT migration_history__pkey PRIMARY KEY (ordinal), CONSTRAINT migration_history__folder__file__key UNIQUE (folder, file), CONSTRAINT migration_history__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Branches".installation (id bool CONSTRAINT id__not_null NOT NULL, state text CONSTRAINT state__not_null NOT NULL, advice_mode text CONSTRAINT advice_mode__not_null NOT NULL, CONSTRAINT installation__pkey PRIMARY KEY (id), CONSTRAINT installation__id__check CHECK (id), CONSTRAINT installation__state__check CHECK (state IN (E'ready', E'migrating')), CONSTRAINT installation__advice_mode__check CHECK (advice_mode IN (E'Off', E'On'))) USING heap;
CREATE TABLE "__grizzle__Branches".accepted_contract (contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT accepted_contract__pkey PRIMARY KEY (contract)) USING heap;
CREATE TABLE "__grizzle__Branches".binding_lease (deployment text CONSTRAINT deployment__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT binding_lease__pkey PRIMARY KEY (deployment, login, member)) USING heap;
CREATE TABLE "__grizzle__Branches".plan_verdict (mode text CONSTRAINT mode__not_null NOT NULL, statement text CONSTRAINT statement__not_null NOT NULL, verdict text CONSTRAINT verdict__not_null NOT NULL, notes text[] CONSTRAINT notes__not_null NOT NULL, CONSTRAINT plan_verdict__pkey PRIMARY KEY (mode, statement)) USING heap;
CREATE TABLE "__grizzle__Branches".cache_probe (id bool CONSTRAINT id__not_null NOT NULL, n int8 CONSTRAINT n__not_null NOT NULL, CONSTRAINT cache_probe__pkey PRIMARY KEY (id), CONSTRAINT cache_probe__id__check CHECK (id)) USING heap;
ALTER TABLE "__grizzle__Branches".contract_member ADD CONSTRAINT contract_member__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Branches".contract (id);
ALTER TABLE "__grizzle__Branches".generation ADD CONSTRAINT generation__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Branches".contract (id);
ALTER TABLE "__grizzle__Branches".migration_history ADD CONSTRAINT migration_history__folder__fkey FOREIGN KEY (folder) REFERENCES "__grizzle__Branches".generation (folder);
ALTER TABLE "__grizzle__Branches".accepted_contract ADD CONSTRAINT accepted_contract__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Branches".contract (id);
GRANT SELECT (state) ON TABLE "__grizzle__Branches".installation TO "Branches__internals";
GRANT SELECT (advice_mode) ON TABLE "__grizzle__Branches".installation TO "Branches__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Branches".accepted_contract TO "Branches__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Branches".contract_member TO "Branches__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Branches".contract_member TO "Branches__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Branches".contract_member TO "Branches__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Branches".generation TO "Branches__internals";
GRANT SELECT (deployment) ON TABLE "__grizzle__Branches".binding_lease TO "Branches__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Branches".binding_lease TO "Branches__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Branches".binding_lease TO "Branches__internals";
GRANT INSERT (deployment) ON TABLE "__grizzle__Branches".binding_lease TO "Branches__internals";
GRANT INSERT (login) ON TABLE "__grizzle__Branches".binding_lease TO "Branches__internals";
GRANT INSERT (member) ON TABLE "__grizzle__Branches".binding_lease TO "Branches__internals";
GRANT SELECT (n) ON TABLE "__grizzle__Branches".cache_probe TO "Branches__internals";
GRANT UPDATE (n) ON TABLE "__grizzle__Branches".cache_probe TO "Branches__internals";
GRANT SELECT (mode) ON TABLE "__grizzle__Branches".plan_verdict TO "Branches__internals";
GRANT SELECT (statement) ON TABLE "__grizzle__Branches".plan_verdict TO "Branches__internals";
GRANT SELECT (verdict) ON TABLE "__grizzle__Branches".plan_verdict TO "Branches__internals";
GRANT SELECT (notes) ON TABLE "__grizzle__Branches".plan_verdict TO "Branches__internals";
GRANT INSERT (mode) ON TABLE "__grizzle__Branches".plan_verdict TO "Branches__internals";
GRANT INSERT (statement) ON TABLE "__grizzle__Branches".plan_verdict TO "Branches__internals";
GRANT INSERT (verdict) ON TABLE "__grizzle__Branches".plan_verdict TO "Branches__internals";
GRANT INSERT (notes) ON TABLE "__grizzle__Branches".plan_verdict TO "Branches__internals";
GRANT UPDATE (verdict) ON TABLE "__grizzle__Branches".plan_verdict TO "Branches__internals";
GRANT UPDATE (notes) ON TABLE "__grizzle__Branches".plan_verdict TO "Branches__internals";
GRANT "Branches__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Branches" TO "Branches__internals";
CREATE FUNCTION "__grizzle__Branches".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Branches".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Branches".accepted_contract AS g__1, "__grizzle__Branches".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Branches".fence(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Branches".fence(bytea) TO "l__Branches__till";
ALTER FUNCTION "__grizzle__Branches".fence(bytea) OWNER TO "Branches__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Branches" FROM "Branches__internals";
REVOKE "Branches__internals" FROM CURRENT_USER;
GRANT "Branches__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Branches" TO "Branches__internals";
CREATE FUNCTION "__grizzle__Branches".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__Branches".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Branches".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Branches".accepted_contract AS g__1, "__grizzle__Branches".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Branches".lease_binding(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Branches".lease_binding(text, bytea) TO "l__Branches__till";
ALTER FUNCTION "__grizzle__Branches".lease_binding(text, bytea) OWNER TO "Branches__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Branches" FROM "Branches__internals";
REVOKE "Branches__internals" FROM CURRENT_USER;
GRANT "Branches__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Branches" TO "Branches__internals";
CREATE FUNCTION "__grizzle__Branches".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN g__3.c__0 THEN E''Behind'' WHEN g__4.c__0 THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__Branches".installation AS g__0, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Branches".accepted_contract AS g__1, "__grizzle__Branches".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__3, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Branches".generation AS g__1, "__grizzle__Branches".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__4';
REVOKE ALL ON FUNCTION "__grizzle__Branches".diagnose(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Branches".diagnose(bytea) TO "l__Branches__till";
ALTER FUNCTION "__grizzle__Branches".diagnose(bytea) OWNER TO "Branches__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Branches" FROM "Branches__internals";
REVOKE "Branches__internals" FROM CURRENT_USER;
GRANT "Branches__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Branches" TO "Branches__internals";
CREATE FUNCTION "__grizzle__Branches".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__Branches".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__Branches".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Branches".handshake() TO "l__Branches__till";
ALTER FUNCTION "__grizzle__Branches".handshake() OWNER TO "Branches__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Branches" FROM "Branches__internals";
REVOKE "Branches__internals" FROM CURRENT_USER;
GRANT "Branches__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Branches" TO "Branches__internals";
CREATE FUNCTION "__grizzle__Branches".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__Branches".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
REVOKE ALL ON FUNCTION "__grizzle__Branches".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Branches".cache_probe_bump() TO "l__Branches__till";
ALTER FUNCTION "__grizzle__Branches".cache_probe_bump() OWNER TO "Branches__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Branches" FROM "Branches__internals";
REVOKE "Branches__internals" FROM CURRENT_USER;
GRANT "Branches__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Branches" TO "Branches__internals";
CREATE FUNCTION "__grizzle__Branches".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__Branches".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
REVOKE ALL ON FUNCTION "__grizzle__Branches".record_plan_verdict(text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Branches".record_plan_verdict(text, text, text, text[]) TO "l__Branches__till";
ALTER FUNCTION "__grizzle__Branches".record_plan_verdict(text, text, text, text[]) OWNER TO "Branches__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Branches" FROM "Branches__internals";
REVOKE "Branches__internals" FROM CURRENT_USER;
CREATE FUNCTION "__grizzle__Branches".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY INVOKER AS E'BEGIN\n\tUPDATE "__grizzle__Branches".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Branches".transition(text, text) FROM PUBLIC;
CREATE VIEW "__grizzle__Branches".call_gate WITH (security_barrier = true) AS SELECT true FROM "__grizzle__Branches".accepted_contract AS g__0 WHERE false;
GRANT USAGE ON SCHEMA "__grizzle__Branches" TO "l__Branches__till";
GRANT SELECT (n) ON TABLE "__grizzle__Branches".cache_probe TO "l__Branches__till";
GRANT SELECT ON TABLE "__grizzle__Branches".call_gate TO "l__Branches__till";
CREATE SCHEMA "Branches";
CREATE TABLE "Branches"."Attempt" ("id" text CONSTRAINT "id__not_null" NOT NULL, "outcome" text CONSTRAINT "outcome__not_null" NOT NULL, CONSTRAINT "Attempt__pkey" PRIMARY KEY ("id"), CONSTRAINT "id__bytes__check" CHECK (pg_catalog.octet_length("id") <= 32), CONSTRAINT "id__nfc__check" CHECK ("id" IS NFC NORMALIZED), CONSTRAINT "outcome__bytes__check" CHECK (pg_catalog.octet_length("outcome") <= 16), CONSTRAINT "outcome__nfc__check" CHECK ("outcome" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "Branches"."Banned" ("id" text CONSTRAINT "id__not_null" NOT NULL, CONSTRAINT "Banned__pkey" PRIMARY KEY ("id"), CONSTRAINT "id__bytes__check" CHECK (pg_catalog.octet_length("id") <= 32), CONSTRAINT "id__nfc__check" CHECK ("id" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "Branches"."Item" ("id" text CONSTRAINT "id__not_null" NOT NULL, CONSTRAINT "Item__pkey" PRIMARY KEY ("id"), CONSTRAINT "id__bytes__check" CHECK (pg_catalog.octet_length("id") <= 32), CONSTRAINT "id__nfc__check" CHECK ("id" IS NFC NORMALIZED)) USING heap;
ALTER TABLE "Branches"."Attempt" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Branches"."Banned" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Branches"."Item" ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA "Branches" TO "w__Branches__clerk";
GRANT USAGE ON SCHEMA "Branches" TO "r__Branches__clerk";
GRANT SELECT ("id") ON TABLE "Branches"."Attempt" TO "w__Branches__clerk";
GRANT SELECT ("outcome") ON TABLE "Branches"."Attempt" TO "w__Branches__clerk";
CREATE POLICY "clerk__writer_select__policy" ON "Branches"."Attempt" AS PERMISSIVE FOR SELECT TO "w__Branches__clerk" USING (true);
GRANT INSERT ("id") ON TABLE "Branches"."Attempt" TO "w__Branches__clerk";
GRANT INSERT ("outcome") ON TABLE "Branches"."Attempt" TO "w__Branches__clerk";
CREATE POLICY "clerk__insert__policy" ON "Branches"."Attempt" AS PERMISSIVE FOR INSERT TO "w__Branches__clerk" WITH CHECK (true);
GRANT SELECT ("id") ON TABLE "Branches"."Banned" TO "r__Branches__clerk";
CREATE POLICY "clerk__select__policy" ON "Branches"."Banned" AS PERMISSIVE FOR SELECT TO "r__Branches__clerk" USING (true);
GRANT SELECT ("id") ON TABLE "Branches"."Banned" TO "w__Branches__clerk";
CREATE POLICY "clerk__writer_select__policy" ON "Branches"."Banned" AS PERMISSIVE FOR SELECT TO "w__Branches__clerk" USING (true);
GRANT SELECT ("id") ON TABLE "Branches"."Item" TO "r__Branches__clerk";
CREATE POLICY "clerk__select__policy" ON "Branches"."Item" AS PERMISSIVE FOR SELECT TO "r__Branches__clerk" USING (true);
GRANT SELECT ("id") ON TABLE "Branches"."Item" TO "w__Branches__clerk";
CREATE POLICY "clerk__writer_select__policy" ON "Branches"."Item" AS PERMISSIVE FOR SELECT TO "w__Branches__clerk" USING (true);
GRANT USAGE ON SCHEMA "__grizzle__Branches" TO "r__Branches__clerk";
GRANT "w__Branches__clerk" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Branches" TO "w__Branches__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
CREATE FUNCTION "__grizzle__Branches".w__7pjx5xlqnrfpy6kiieyap3ejwll36jhybnhtl33jewabn67wjreq(p__1 text, OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\tp__2 text[] := ''{}'';\n\tp__3 text[] := ''{}'';\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(q__2@setop_1) NO_GATHER(q__5@setop_2) NO_GATHER(q__7@setop_3) INDEX_ONLY_SCAN(g__0@q__0 "Branches"."Banned__pkey") NO_GATHER(g__0@q__0) NO_GATHER(q__0@exists_1) INDEX_ONLY_SCAN(g__1@q__1 "Branches"."Item__pkey") NO_GATHER(g__1@q__1) NO_GATHER(q__1@exists_2) INDEX_ONLY_SCAN(g__3@q__3 "Branches"."Banned__pkey") NO_GATHER(g__3@q__3) NO_GATHER(q__3@exists_3) INDEX_ONLY_SCAN(g__4@q__4 "Branches"."Item__pkey") NO_GATHER(g__4@q__4) NO_GATHER(q__4@exists_4) INDEX_ONLY_SCAN(g__6@q__6 "Branches"."Item__pkey") NO_GATHER(g__6@q__6) NO_GATHER(q__6@exists_5)'';\n\tSELECT coalesce(array_agg(__c.p__2), ''{}''), coalesce(array_agg(__c.p__3), ''{}'') INTO p__2, p__3 FROM (SELECT q__2."id" AS "id", q__2."outcome" AS "outcome" FROM (SELECT $1 AS "id", E''allowed''::text AS "outcome" WHERE NOT EXISTS (SELECT 1 FROM (SELECT 1 FROM "Branches"."Banned" AS g__0 WHERE g__0."id" = $1 OFFSET 0) AS q__0) AND EXISTS (SELECT 1 FROM (SELECT 1 FROM "Branches"."Item" AS g__1 WHERE g__1."id" = $1 OFFSET 0) AS q__1) OFFSET 0) AS q__2 UNION SELECT q__5."id" AS "id", q__5."outcome" AS "outcome" FROM (SELECT $1 AS "id", E''forbidden''::text AS "outcome" WHERE EXISTS (SELECT 1 FROM (SELECT 1 FROM "Branches"."Banned" AS g__3 WHERE g__3."id" = $1 OFFSET 0) AS q__3) AND EXISTS (SELECT 1 FROM (SELECT 1 FROM "Branches"."Item" AS g__4 WHERE g__4."id" = $1 OFFSET 0) AS q__4) OFFSET 0) AS q__5 UNION SELECT q__7."id" AS "id", q__7."outcome" AS "outcome" FROM (SELECT $1 AS "id", E''missing''::text AS "outcome" WHERE NOT EXISTS (SELECT 1 FROM (SELECT 1 FROM "Branches"."Item" AS g__6 WHERE g__6."id" = $1 OFFSET 0) AS q__6) OFFSET 0) AS q__7) AS __c(p__2, p__3);\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0)'';\n\tINSERT INTO "Branches"."Attempt" AS g__1 ("id", "outcome") SELECT g__0."id" AS "id", g__0."outcome" AS "outcome" FROM unnest(p__2, p__3) AS g__0("id", "outcome") ORDER BY g__0."id" ON CONFLICT ("id") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0 g__1) NO_GATHER(g__0) INDEX_SCAN(g__1 "Branches"."Attempt__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."id")::text ORDER BY ROW(__v."id")::text), ''{}'') INTO __keys FROM (SELECT g__0."id" AS "id" FROM unnest(p__2, p__3) AS g__0("id", "outcome") JOIN "Branches"."Attempt" AS g__1 ON g__1."id" = g__0."id" AND g__1."outcome" <> g__0."outcome") AS __v;\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Attempt__pkey'', MESSAGE = E''Attempt__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Branches".w__7pjx5xlqnrfpy6kiieyap3ejwll36jhybnhtl33jewabn67wjreq(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Branches".w__7pjx5xlqnrfpy6kiieyap3ejwll36jhybnhtl33jewabn67wjreq(text) TO "r__Branches__clerk";
ALTER FUNCTION "__grizzle__Branches".w__7pjx5xlqnrfpy6kiieyap3ejwll36jhybnhtl33jewabn67wjreq(text) OWNER TO "w__Branches__clerk";
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Branches".w__hqzayn33muv6lm2vqm6jbhm2luehkqrbbwf5celwcxrtzjvrgkca(p__1 text, OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\tp__2 text[] := ''{}'';\n\tp__3 text[] := ''{}'';\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(q__2@setop_1) NO_GATHER(q__5@setop_2) NO_GATHER(q__7@setop_3) INDEX_SCAN(g__0@q__0 "Branches"."Banned__pkey") NO_GATHER(g__0@q__0) NO_GATHER(q__0@exists_1) INDEX_SCAN(g__1@q__1 "Branches"."Item__pkey") NO_GATHER(g__1@q__1) NO_GATHER(q__1@exists_2) INDEX_SCAN(g__3@q__3 "Branches"."Banned__pkey") NO_GATHER(g__3@q__3) NO_GATHER(q__3@exists_3) INDEX_SCAN(g__4@q__4 "Branches"."Item__pkey") NO_GATHER(g__4@q__4) NO_GATHER(q__4@exists_4) INDEX_SCAN(g__6@q__6 "Branches"."Item__pkey") NO_GATHER(g__6@q__6) NO_GATHER(q__6@exists_5) NO_GATHER(__c)'';\n\tSELECT coalesce(array_agg(__c.p__2), ''{}''), coalesce(array_agg(__c.p__3), ''{}'') INTO p__2, p__3 FROM (SELECT q__2."id" AS "id", q__2."outcome" AS "outcome" FROM (SELECT $1 AS "id", E''allowed''::text AS "outcome" WHERE NOT EXISTS (SELECT 1 FROM (SELECT 1 FROM "Branches"."Banned" AS g__0 WHERE g__0."id" = $1 OFFSET 0) AS q__0) AND EXISTS (SELECT 1 FROM (SELECT 1 FROM "Branches"."Item" AS g__1 WHERE g__1."id" = $1 OFFSET 0) AS q__1) OFFSET 0) AS q__2 UNION SELECT q__5."id" AS "id", q__5."outcome" AS "outcome" FROM (SELECT $1 AS "id", E''forbidden''::text AS "outcome" WHERE EXISTS (SELECT 1 FROM (SELECT 1 FROM "Branches"."Banned" AS g__3 WHERE g__3."id" = $1 OFFSET 0) AS q__3) AND EXISTS (SELECT 1 FROM (SELECT 1 FROM "Branches"."Item" AS g__4 WHERE g__4."id" = $1 OFFSET 0) AS q__4) OFFSET 0) AS q__5 UNION SELECT q__7."id" AS "id", q__7."outcome" AS "outcome" FROM (SELECT $1 AS "id", E''missing''::text AS "outcome" WHERE NOT EXISTS (SELECT 1 FROM (SELECT 1 FROM "Branches"."Item" AS g__6 WHERE g__6."id" = $1 OFFSET 0) AS q__6) OFFSET 0) AS q__7 OFFSET 0) AS __c(p__2, p__3);\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Branches"."Attempt" AS g__1 ("id", "outcome") SELECT * FROM (SELECT g__0."id" AS "id", g__0."outcome" AS "outcome" FROM unnest(p__2, p__3) AS g__0("id", "outcome") ORDER BY g__0."id" OFFSET 0) AS q__2 ON CONFLICT ("id") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Branches"."Attempt__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."id")::text ORDER BY ROW(__v."id")::text), ''{}'') INTO __keys FROM (SELECT g__0."id" AS "id" FROM unnest(p__2, p__3) AS g__0("id", "outcome") JOIN "Branches"."Attempt" AS g__1 ON g__1."id" = g__0."id" AND g__1."outcome" <> g__0."outcome" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Attempt__pkey'', MESSAGE = E''Attempt__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Branches".w__hqzayn33muv6lm2vqm6jbhm2luehkqrbbwf5celwcxrtzjvrgkca(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Branches".w__hqzayn33muv6lm2vqm6jbhm2luehkqrbbwf5celwcxrtzjvrgkca(text) TO "r__Branches__clerk";
ALTER FUNCTION "__grizzle__Branches".w__hqzayn33muv6lm2vqm6jbhm2luehkqrbbwf5celwcxrtzjvrgkca(text) OWNER TO "w__Branches__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Branches" FROM "w__Branches__clerk";
REVOKE "w__Branches__clerk" FROM CURRENT_USER;
