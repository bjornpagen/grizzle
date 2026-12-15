CREATE ROLE "r__Sets__clerk" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__Sets__clerk" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "l__Sets__till" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 10;
ALTER ROLE "l__Sets__till" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__Sets__till" SET TimeZone = 'UTC';
ALTER ROLE "l__Sets__till" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__Sets__till" SET IntervalStyle = 'postgres';
ALTER ROLE "l__Sets__till" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__Sets__till''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__Sets__till'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
GRANT "r__Sets__clerk" TO "l__Sets__till" WITH INHERIT FALSE, SET TRUE;
CREATE SCHEMA "__grizzle__Sets";
CREATE ROLE "Sets__internals" NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA "__grizzle__Sets" TO "Sets__internals";
CREATE TABLE "__grizzle__Sets".contract (id bytea CONSTRAINT id__not_null NOT NULL, CONSTRAINT contract__pkey PRIMARY KEY (id), CONSTRAINT contract__id__check CHECK (pg_catalog.octet_length(id) = 32)) USING heap;
CREATE TABLE "__grizzle__Sets".contract_member (contract bytea CONSTRAINT contract__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT contract_member__pkey PRIMARY KEY (contract, login), CONSTRAINT contract_member__member__check CHECK (pg_catalog.octet_length(member) = 32)) USING heap;
CREATE TABLE "__grizzle__Sets".generation (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT generation__pkey PRIMARY KEY (ordinal), CONSTRAINT generation__folder__key UNIQUE (folder), CONSTRAINT generation__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Sets".migration_history (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, file text CONSTRAINT file__not_null NOT NULL, digest bytea CONSTRAINT digest__not_null NOT NULL, CONSTRAINT migration_history__pkey PRIMARY KEY (ordinal), CONSTRAINT migration_history__folder__file__key UNIQUE (folder, file), CONSTRAINT migration_history__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Sets".installation (id bool CONSTRAINT id__not_null NOT NULL, state text CONSTRAINT state__not_null NOT NULL, advice_mode text CONSTRAINT advice_mode__not_null NOT NULL, CONSTRAINT installation__pkey PRIMARY KEY (id), CONSTRAINT installation__id__check CHECK (id), CONSTRAINT installation__state__check CHECK (state IN (E'ready', E'migrating')), CONSTRAINT installation__advice_mode__check CHECK (advice_mode IN (E'Off', E'On'))) USING heap;
CREATE TABLE "__grizzle__Sets".accepted_contract (contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT accepted_contract__pkey PRIMARY KEY (contract)) USING heap;
CREATE TABLE "__grizzle__Sets".binding_lease (deployment text CONSTRAINT deployment__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT binding_lease__pkey PRIMARY KEY (deployment, login, member)) USING heap;
CREATE TABLE "__grizzle__Sets".plan_verdict (mode text CONSTRAINT mode__not_null NOT NULL, statement text CONSTRAINT statement__not_null NOT NULL, verdict text CONSTRAINT verdict__not_null NOT NULL, notes text[] CONSTRAINT notes__not_null NOT NULL, CONSTRAINT plan_verdict__pkey PRIMARY KEY (mode, statement)) USING heap;
CREATE TABLE "__grizzle__Sets".cache_probe (id bool CONSTRAINT id__not_null NOT NULL, n int8 CONSTRAINT n__not_null NOT NULL, CONSTRAINT cache_probe__pkey PRIMARY KEY (id), CONSTRAINT cache_probe__id__check CHECK (id)) USING heap;
ALTER TABLE "__grizzle__Sets".contract_member ADD CONSTRAINT contract_member__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Sets".contract (id);
ALTER TABLE "__grizzle__Sets".generation ADD CONSTRAINT generation__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Sets".contract (id);
ALTER TABLE "__grizzle__Sets".migration_history ADD CONSTRAINT migration_history__folder__fkey FOREIGN KEY (folder) REFERENCES "__grizzle__Sets".generation (folder);
ALTER TABLE "__grizzle__Sets".accepted_contract ADD CONSTRAINT accepted_contract__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Sets".contract (id);
GRANT SELECT (state) ON TABLE "__grizzle__Sets".installation TO "Sets__internals";
GRANT SELECT (advice_mode) ON TABLE "__grizzle__Sets".installation TO "Sets__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Sets".accepted_contract TO "Sets__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Sets".contract_member TO "Sets__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Sets".contract_member TO "Sets__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Sets".contract_member TO "Sets__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Sets".generation TO "Sets__internals";
GRANT SELECT (deployment) ON TABLE "__grizzle__Sets".binding_lease TO "Sets__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Sets".binding_lease TO "Sets__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Sets".binding_lease TO "Sets__internals";
GRANT INSERT (deployment) ON TABLE "__grizzle__Sets".binding_lease TO "Sets__internals";
GRANT INSERT (login) ON TABLE "__grizzle__Sets".binding_lease TO "Sets__internals";
GRANT INSERT (member) ON TABLE "__grizzle__Sets".binding_lease TO "Sets__internals";
GRANT SELECT (n) ON TABLE "__grizzle__Sets".cache_probe TO "Sets__internals";
GRANT UPDATE (n) ON TABLE "__grizzle__Sets".cache_probe TO "Sets__internals";
GRANT SELECT (mode) ON TABLE "__grizzle__Sets".plan_verdict TO "Sets__internals";
GRANT SELECT (statement) ON TABLE "__grizzle__Sets".plan_verdict TO "Sets__internals";
GRANT SELECT (verdict) ON TABLE "__grizzle__Sets".plan_verdict TO "Sets__internals";
GRANT SELECT (notes) ON TABLE "__grizzle__Sets".plan_verdict TO "Sets__internals";
GRANT INSERT (mode) ON TABLE "__grizzle__Sets".plan_verdict TO "Sets__internals";
GRANT INSERT (statement) ON TABLE "__grizzle__Sets".plan_verdict TO "Sets__internals";
GRANT INSERT (verdict) ON TABLE "__grizzle__Sets".plan_verdict TO "Sets__internals";
GRANT INSERT (notes) ON TABLE "__grizzle__Sets".plan_verdict TO "Sets__internals";
GRANT UPDATE (verdict) ON TABLE "__grizzle__Sets".plan_verdict TO "Sets__internals";
GRANT UPDATE (notes) ON TABLE "__grizzle__Sets".plan_verdict TO "Sets__internals";
GRANT "Sets__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sets" TO "Sets__internals";
CREATE FUNCTION "__grizzle__Sets".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Sets".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Sets".accepted_contract AS g__1, "__grizzle__Sets".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sets".fence(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".fence(bytea) TO "l__Sets__till";
ALTER FUNCTION "__grizzle__Sets".fence(bytea) OWNER TO "Sets__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Sets" FROM "Sets__internals";
REVOKE "Sets__internals" FROM CURRENT_USER;
GRANT "Sets__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sets" TO "Sets__internals";
CREATE FUNCTION "__grizzle__Sets".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__Sets".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Sets".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Sets".accepted_contract AS g__1, "__grizzle__Sets".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sets".lease_binding(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".lease_binding(text, bytea) TO "l__Sets__till";
ALTER FUNCTION "__grizzle__Sets".lease_binding(text, bytea) OWNER TO "Sets__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Sets" FROM "Sets__internals";
REVOKE "Sets__internals" FROM CURRENT_USER;
GRANT "Sets__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sets" TO "Sets__internals";
CREATE FUNCTION "__grizzle__Sets".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN g__3.c__0 THEN E''Behind'' WHEN g__4.c__0 THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__Sets".installation AS g__0, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Sets".accepted_contract AS g__1, "__grizzle__Sets".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__3, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Sets".generation AS g__1, "__grizzle__Sets".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__4';
REVOKE ALL ON FUNCTION "__grizzle__Sets".diagnose(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".diagnose(bytea) TO "l__Sets__till";
ALTER FUNCTION "__grizzle__Sets".diagnose(bytea) OWNER TO "Sets__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Sets" FROM "Sets__internals";
REVOKE "Sets__internals" FROM CURRENT_USER;
GRANT "Sets__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sets" TO "Sets__internals";
CREATE FUNCTION "__grizzle__Sets".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__Sets".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__Sets".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".handshake() TO "l__Sets__till";
ALTER FUNCTION "__grizzle__Sets".handshake() OWNER TO "Sets__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Sets" FROM "Sets__internals";
REVOKE "Sets__internals" FROM CURRENT_USER;
GRANT "Sets__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sets" TO "Sets__internals";
CREATE FUNCTION "__grizzle__Sets".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__Sets".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
REVOKE ALL ON FUNCTION "__grizzle__Sets".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".cache_probe_bump() TO "l__Sets__till";
ALTER FUNCTION "__grizzle__Sets".cache_probe_bump() OWNER TO "Sets__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Sets" FROM "Sets__internals";
REVOKE "Sets__internals" FROM CURRENT_USER;
GRANT "Sets__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sets" TO "Sets__internals";
CREATE FUNCTION "__grizzle__Sets".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__Sets".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
REVOKE ALL ON FUNCTION "__grizzle__Sets".record_plan_verdict(text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".record_plan_verdict(text, text, text, text[]) TO "l__Sets__till";
ALTER FUNCTION "__grizzle__Sets".record_plan_verdict(text, text, text, text[]) OWNER TO "Sets__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Sets" FROM "Sets__internals";
REVOKE "Sets__internals" FROM CURRENT_USER;
CREATE FUNCTION "__grizzle__Sets".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY INVOKER AS E'BEGIN\n\tUPDATE "__grizzle__Sets".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sets".transition(text, text) FROM PUBLIC;
CREATE VIEW "__grizzle__Sets".call_gate WITH (security_barrier = true) AS SELECT true FROM "__grizzle__Sets".accepted_contract AS g__0 WHERE false;
GRANT USAGE ON SCHEMA "__grizzle__Sets" TO "l__Sets__till";
GRANT SELECT (n) ON TABLE "__grizzle__Sets".cache_probe TO "l__Sets__till";
GRANT SELECT ON TABLE "__grizzle__Sets".call_gate TO "l__Sets__till";
CREATE SCHEMA "Sets";
CREATE TABLE "Sets"."Part" ("id" text CONSTRAINT "id__not_null" NOT NULL, "kind" text CONSTRAINT "kind__not_null" NOT NULL, "name" text CONSTRAINT "name__not_null" NOT NULL, CONSTRAINT "Part__pkey" PRIMARY KEY ("id"), CONSTRAINT "id__bytes__check" CHECK (pg_catalog.octet_length("id") <= 32), CONSTRAINT "id__nfc__check" CHECK ("id" IS NFC NORMALIZED), CONSTRAINT "kind__bytes__check" CHECK (pg_catalog.octet_length("kind") <= 32), CONSTRAINT "kind__nfc__check" CHECK ("kind" IS NFC NORMALIZED), CONSTRAINT "name__bytes__check" CHECK (pg_catalog.octet_length("name") <= 32), CONSTRAINT "name__nfc__check" CHECK ("name" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "Sets"."Person" ("id" text CONSTRAINT "id__not_null" NOT NULL, CONSTRAINT "Person__pkey" PRIMARY KEY ("id"), CONSTRAINT "id__bytes__check" CHECK (pg_catalog.octet_length("id") <= 32), CONSTRAINT "id__nfc__check" CHECK ("id" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "Sets"."Tag" ("name" text CONSTRAINT "name__not_null" NOT NULL, "part" text CONSTRAINT "part__not_null" NOT NULL, CONSTRAINT "Tag__pkey" PRIMARY KEY ("part", "name"), CONSTRAINT "name__bytes__check" CHECK (pg_catalog.octet_length("name") <= 32), CONSTRAINT "name__nfc__check" CHECK ("name" IS NFC NORMALIZED), CONSTRAINT "part__bytes__check" CHECK (pg_catalog.octet_length("part") <= 32), CONSTRAINT "part__nfc__check" CHECK ("part" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "Sets"."Card" ("number" text CONSTRAINT "number__not_null" NOT NULL, "person" text CONSTRAINT "person__not_null" NOT NULL, CONSTRAINT "Card__pkey" PRIMARY KEY ("person"), CONSTRAINT "number__bytes__check" CHECK (pg_catalog.octet_length("number") <= 32), CONSTRAINT "number__nfc__check" CHECK ("number" IS NFC NORMALIZED), CONSTRAINT "person__bytes__check" CHECK (pg_catalog.octet_length("person") <= 32), CONSTRAINT "person__nfc__check" CHECK ("person" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "Sets"."Badge" ("part" text CONSTRAINT "part__not_null" NOT NULL, CONSTRAINT "Badge__pkey" PRIMARY KEY ("part"), CONSTRAINT "part__bytes__check" CHECK (pg_catalog.octet_length("part") <= 32), CONSTRAINT "part__nfc__check" CHECK ("part" IS NFC NORMALIZED)) USING heap;
CREATE INDEX "Part__kind__name__idx" ON "Sets"."Part" USING btree ("kind", "name");
CREATE UNIQUE INDEX "Part__yName__key" ON "Sets"."Part" USING btree ("name") WHERE "kind" = E'y'::text;
ALTER TABLE "Sets"."Badge" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Sets"."Card" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Sets"."Part" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Sets"."Person" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Sets"."Tag" ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA "Sets" TO "w__Sets__clerk";
GRANT SELECT ("part") ON TABLE "Sets"."Badge" TO "w__Sets__clerk";
CREATE POLICY "clerk__writer_select__policy" ON "Sets"."Badge" AS PERMISSIVE FOR SELECT TO "w__Sets__clerk" USING (true);
GRANT INSERT ("part") ON TABLE "Sets"."Badge" TO "w__Sets__clerk";
CREATE POLICY "clerk__insert__policy" ON "Sets"."Badge" AS PERMISSIVE FOR INSERT TO "w__Sets__clerk" WITH CHECK (true);
GRANT SELECT ("number") ON TABLE "Sets"."Card" TO "w__Sets__clerk";
GRANT SELECT ("person") ON TABLE "Sets"."Card" TO "w__Sets__clerk";
CREATE POLICY "clerk__writer_select__policy" ON "Sets"."Card" AS PERMISSIVE FOR SELECT TO "w__Sets__clerk" USING (true);
GRANT INSERT ("number") ON TABLE "Sets"."Card" TO "w__Sets__clerk";
GRANT INSERT ("person") ON TABLE "Sets"."Card" TO "w__Sets__clerk";
CREATE POLICY "clerk__insert__policy" ON "Sets"."Card" AS PERMISSIVE FOR INSERT TO "w__Sets__clerk" WITH CHECK (true);
GRANT SELECT ("id") ON TABLE "Sets"."Part" TO "w__Sets__clerk";
GRANT SELECT ("kind") ON TABLE "Sets"."Part" TO "w__Sets__clerk";
GRANT SELECT ("name") ON TABLE "Sets"."Part" TO "w__Sets__clerk";
CREATE POLICY "clerk__writer_select__policy" ON "Sets"."Part" AS PERMISSIVE FOR SELECT TO "w__Sets__clerk" USING (true);
GRANT INSERT ("id") ON TABLE "Sets"."Part" TO "w__Sets__clerk";
GRANT INSERT ("kind") ON TABLE "Sets"."Part" TO "w__Sets__clerk";
GRANT INSERT ("name") ON TABLE "Sets"."Part" TO "w__Sets__clerk";
CREATE POLICY "clerk__insert__policy" ON "Sets"."Part" AS PERMISSIVE FOR INSERT TO "w__Sets__clerk" WITH CHECK (true);
GRANT SELECT ("id") ON TABLE "Sets"."Person" TO "w__Sets__clerk";
CREATE POLICY "clerk__writer_select__policy" ON "Sets"."Person" AS PERMISSIVE FOR SELECT TO "w__Sets__clerk" USING (true);
GRANT INSERT ("id") ON TABLE "Sets"."Person" TO "w__Sets__clerk";
CREATE POLICY "clerk__insert__policy" ON "Sets"."Person" AS PERMISSIVE FOR INSERT TO "w__Sets__clerk" WITH CHECK (true);
GRANT SELECT ("name") ON TABLE "Sets"."Tag" TO "w__Sets__clerk";
GRANT SELECT ("part") ON TABLE "Sets"."Tag" TO "w__Sets__clerk";
CREATE POLICY "clerk__writer_select__policy" ON "Sets"."Tag" AS PERMISSIVE FOR SELECT TO "w__Sets__clerk" USING (true);
GRANT INSERT ("name") ON TABLE "Sets"."Tag" TO "w__Sets__clerk";
GRANT INSERT ("part") ON TABLE "Sets"."Tag" TO "w__Sets__clerk";
CREATE POLICY "clerk__insert__policy" ON "Sets"."Tag" AS PERMISSIVE FOR INSERT TO "w__Sets__clerk" WITH CHECK (true);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/load-sets/sets.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/load-sets/sets.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE TYPE "__grizzle__Sets".t__lirc53bcm5shq2vatfvyu2kwbi3r7hlut56cxg3uob6fqaiknxba AS ("part" text);
CREATE TYPE "__grizzle__Sets".t__2arkcxbieopysx45halcdrmrts6bkxf5tztbwove4z5oqwkxs2ba AS ("number" text, "person" text);
CREATE TYPE "__grizzle__Sets".t__5rdwmrpokolfrpghqfsildl4zewsxxpd7zfygtdancvbetx7b4la AS ("id" text, "kind" text, "name" text);
CREATE TYPE "__grizzle__Sets".t__2d346pwlsdgjqofjexdds3kaxubqiglxrjmipzuulj3hv33uodpq AS ("id" text);
CREATE TYPE "__grizzle__Sets".t__63zwmwe2ihgsb5wxr5vfgsuvfn6dc3fupquenq6pqyphz4j6taqq AS ("name" text, "part" text);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/load-sets/sets.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT "Sets__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sets" TO "Sets__internals";
CREATE FUNCTION "__grizzle__Sets".j__hn5ppo7whwz4in6tiztrr3zzqod7b7njvb3lhjhqbxpjdh2yqn3a(p__2 "__grizzle__Sets".t__2arkcxbieopysx45halcdrmrts6bkxf5tztbwove4z5oqwkxs2ba[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sets"."Person__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."person")::text ORDER BY ROW(__v."person")::text), ''{}'') INTO __keys FROM (SELECT g__0."person" AS "person" FROM unnest($1) AS g__0("number", "person") WHERE NOT EXISTS (SELECT 1 FROM "Sets"."Person" AS g__1 WHERE g__1."id" = g__0."person") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sets".j__hn5ppo7whwz4in6tiztrr3zzqod7b7njvb3lhjhqbxpjdh2yqn3a("__grizzle__Sets".t__2arkcxbieopysx45halcdrmrts6bkxf5tztbwove4z5oqwkxs2ba[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".j__hn5ppo7whwz4in6tiztrr3zzqod7b7njvb3lhjhqbxpjdh2yqn3a("__grizzle__Sets".t__2arkcxbieopysx45halcdrmrts6bkxf5tztbwove4z5oqwkxs2ba[]) TO "w__Sets__clerk";
ALTER FUNCTION "__grizzle__Sets".j__hn5ppo7whwz4in6tiztrr3zzqod7b7njvb3lhjhqbxpjdh2yqn3a("__grizzle__Sets".t__2arkcxbieopysx45halcdrmrts6bkxf5tztbwove4z5oqwkxs2ba[]) OWNER TO "Sets__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
GRANT "Sets__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sets" TO "Sets__internals";
CREATE FUNCTION "__grizzle__Sets".j__kip4r4qly3etxil4gcnqw6bs7enfu5avt3tbjavwgsicgeqzwbua(p__1 text[], p__2 text[], p__3 text[], p__4 text[], p__5 text[], p__6 text[], p__7 text[], p__8 text[], p__9 text[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sets"."Person__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."person")::text ORDER BY ROW(__v."person")::text), ''{}'') INTO __keys FROM (SELECT g__0."person" AS "person" FROM unnest($2, $3) AS g__0("number", "person") WHERE NOT EXISTS (SELECT 1 FROM "Sets"."Person" AS g__1 WHERE g__1."id" = g__0."person") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sets".j__kip4r4qly3etxil4gcnqw6bs7enfu5avt3tbjavwgsicgeqzwbua(text[], text[], text[], text[], text[], text[], text[], text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".j__kip4r4qly3etxil4gcnqw6bs7enfu5avt3tbjavwgsicgeqzwbua(text[], text[], text[], text[], text[], text[], text[], text[], text[]) TO "w__Sets__clerk";
ALTER FUNCTION "__grizzle__Sets".j__kip4r4qly3etxil4gcnqw6bs7enfu5avt3tbjavwgsicgeqzwbua(text[], text[], text[], text[], text[], text[], text[], text[], text[]) OWNER TO "Sets__internals";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
GRANT "Sets__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sets" TO "Sets__internals";
CREATE FUNCTION "__grizzle__Sets".j__hn5ppo7whwz4in6tiztrr3zzqod7b7njvb3lhjhqbxpjdh2yqn3a(p__2 "__grizzle__Sets".t__2arkcxbieopysx45halcdrmrts6bkxf5tztbwove4z5oqwkxs2ba[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sets"."Person__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."person")::text ORDER BY ROW(__v."person")::text), ''{}'') INTO __keys FROM (SELECT g__0."person" AS "person" FROM unnest($1) AS g__0("number", "person") WHERE NOT EXISTS (SELECT 1 FROM "Sets"."Person" AS g__1 WHERE g__1."id" = g__0."person") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sets".j__hn5ppo7whwz4in6tiztrr3zzqod7b7njvb3lhjhqbxpjdh2yqn3a("__grizzle__Sets".t__2arkcxbieopysx45halcdrmrts6bkxf5tztbwove4z5oqwkxs2ba[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".j__hn5ppo7whwz4in6tiztrr3zzqod7b7njvb3lhjhqbxpjdh2yqn3a("__grizzle__Sets".t__2arkcxbieopysx45halcdrmrts6bkxf5tztbwove4z5oqwkxs2ba[]) TO "w__Sets__clerk";
ALTER FUNCTION "__grizzle__Sets".j__hn5ppo7whwz4in6tiztrr3zzqod7b7njvb3lhjhqbxpjdh2yqn3a("__grizzle__Sets".t__2arkcxbieopysx45halcdrmrts6bkxf5tztbwove4z5oqwkxs2ba[]) OWNER TO "Sets__internals";
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/load-sets/sets.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Sets" FROM "Sets__internals";
REVOKE "Sets__internals" FROM CURRENT_USER;
GRANT "Sets__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sets" TO "Sets__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/load-sets/sets.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/load-sets/sets.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Sets".j__hodibr2xqkssl2efkiimkknjvw75gi26uspbdfjcidzpwe5uakuq(p__4 "__grizzle__Sets".t__2d346pwlsdgjqofjexdds3kaxubqiglxrjmipzuulj3hv33uodpq[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sets"."Card__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."id")::text ORDER BY ROW(__v."id")::text), ''{}'') INTO __keys FROM (SELECT g__0."id" AS "id" FROM unnest($1) AS g__0("id") WHERE NOT EXISTS (SELECT 1 FROM "Sets"."Card" AS g__1 WHERE g__1."person" = g__0."id") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sets".j__hodibr2xqkssl2efkiimkknjvw75gi26uspbdfjcidzpwe5uakuq("__grizzle__Sets".t__2d346pwlsdgjqofjexdds3kaxubqiglxrjmipzuulj3hv33uodpq[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".j__hodibr2xqkssl2efkiimkknjvw75gi26uspbdfjcidzpwe5uakuq("__grizzle__Sets".t__2d346pwlsdgjqofjexdds3kaxubqiglxrjmipzuulj3hv33uodpq[]) TO "w__Sets__clerk";
ALTER FUNCTION "__grizzle__Sets".j__hodibr2xqkssl2efkiimkknjvw75gi26uspbdfjcidzpwe5uakuq("__grizzle__Sets".t__2d346pwlsdgjqofjexdds3kaxubqiglxrjmipzuulj3hv33uodpq[]) OWNER TO "Sets__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/load-sets/sets.ddl.sql
=======
CREATE FUNCTION "__grizzle__Sets".j__nugkcam6j3yfwy74pmtdp35atx4bbxryspwf6ggzfq67oipo23qa(p__1 text[], p__2 text[], p__3 text[], p__4 text[], p__5 text[], p__6 text[], p__7 text[], p__8 text[], p__9 text[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sets"."Card__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."id")::text ORDER BY ROW(__v."id")::text), ''{}'') INTO __keys FROM (SELECT g__0."id" AS "id" FROM unnest($7) AS g__0("id") WHERE NOT EXISTS (SELECT 1 FROM "Sets"."Card" AS g__1 WHERE g__1."person" = g__0."id") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sets".j__nugkcam6j3yfwy74pmtdp35atx4bbxryspwf6ggzfq67oipo23qa(text[], text[], text[], text[], text[], text[], text[], text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".j__nugkcam6j3yfwy74pmtdp35atx4bbxryspwf6ggzfq67oipo23qa(text[], text[], text[], text[], text[], text[], text[], text[], text[]) TO "w__Sets__clerk";
ALTER FUNCTION "__grizzle__Sets".j__nugkcam6j3yfwy74pmtdp35atx4bbxryspwf6ggzfq67oipo23qa(text[], text[], text[], text[], text[], text[], text[], text[], text[]) OWNER TO "Sets__internals";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/load-sets/sets.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Sets" FROM "Sets__internals";
REVOKE "Sets__internals" FROM CURRENT_USER;
GRANT "Sets__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sets" TO "Sets__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/load-sets/sets.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/load-sets/sets.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Sets".j__nyh5mlgl3nnaiqhwbyakaqolsuu5asnxlii32od2fwu3tnheir7a(p__1 "__grizzle__Sets".t__lirc53bcm5shq2vatfvyu2kwbi3r7hlut56cxg3uob6fqaiknxba[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sets"."Part__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."part")::text ORDER BY ROW(__v."part")::text), ''{}'') INTO __keys FROM (SELECT g__0."part" AS "part" FROM unnest($1) AS g__0("part") WHERE NOT EXISTS (SELECT 1 FROM "Sets"."Part" AS g__1 WHERE g__1."kind" = E''x''::text AND g__1."id" = g__0."part") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sets".j__nyh5mlgl3nnaiqhwbyakaqolsuu5asnxlii32od2fwu3tnheir7a("__grizzle__Sets".t__lirc53bcm5shq2vatfvyu2kwbi3r7hlut56cxg3uob6fqaiknxba[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".j__nyh5mlgl3nnaiqhwbyakaqolsuu5asnxlii32od2fwu3tnheir7a("__grizzle__Sets".t__lirc53bcm5shq2vatfvyu2kwbi3r7hlut56cxg3uob6fqaiknxba[]) TO "w__Sets__clerk";
ALTER FUNCTION "__grizzle__Sets".j__nyh5mlgl3nnaiqhwbyakaqolsuu5asnxlii32od2fwu3tnheir7a("__grizzle__Sets".t__lirc53bcm5shq2vatfvyu2kwbi3r7hlut56cxg3uob6fqaiknxba[]) OWNER TO "Sets__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/load-sets/sets.ddl.sql
=======
CREATE FUNCTION "__grizzle__Sets".j__vkf2xjr4h4fbplll737vzwpnic3b3onq5acmkk3hxs56tddjvoea(p__1 text[], p__2 text[], p__3 text[], p__4 text[], p__5 text[], p__6 text[], p__7 text[], p__8 text[], p__9 text[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sets"."Part__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."part")::text ORDER BY ROW(__v."part")::text), ''{}'') INTO __keys FROM (SELECT g__0."part" AS "part" FROM unnest($1) AS g__0("part") WHERE NOT EXISTS (SELECT 1 FROM "Sets"."Part" AS g__1 WHERE g__1."kind" = E''x''::text AND g__1."id" = g__0."part") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sets".j__vkf2xjr4h4fbplll737vzwpnic3b3onq5acmkk3hxs56tddjvoea(text[], text[], text[], text[], text[], text[], text[], text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".j__vkf2xjr4h4fbplll737vzwpnic3b3onq5acmkk3hxs56tddjvoea(text[], text[], text[], text[], text[], text[], text[], text[], text[]) TO "w__Sets__clerk";
ALTER FUNCTION "__grizzle__Sets".j__vkf2xjr4h4fbplll737vzwpnic3b3onq5acmkk3hxs56tddjvoea(text[], text[], text[], text[], text[], text[], text[], text[], text[]) OWNER TO "Sets__internals";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/load-sets/sets.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Sets" FROM "Sets__internals";
REVOKE "Sets__internals" FROM CURRENT_USER;
GRANT "Sets__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sets" TO "Sets__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/load-sets/sets.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/load-sets/sets.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Sets".j__kp7suplza6jdbei5oxxnc5gre6q2wwraljzssovmkbmq5hj3qtlq(p__5 "__grizzle__Sets".t__63zwmwe2ihgsb5wxr5vfgsuvfn6dc3fupquenq6pqyphz4j6taqq[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sets"."Part__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."name", __v."part")::text ORDER BY ROW(__v."name", __v."part")::text), ''{}'') INTO __keys FROM (SELECT g__0."name" AS "name", g__0."part" AS "part" FROM unnest($1) AS g__0("name", "part") WHERE NOT EXISTS (SELECT 1 FROM "Sets"."Part" AS g__1 WHERE g__1."id" = g__0."part" AND g__1."kind" = E''x''::text) OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sets".j__kp7suplza6jdbei5oxxnc5gre6q2wwraljzssovmkbmq5hj3qtlq("__grizzle__Sets".t__63zwmwe2ihgsb5wxr5vfgsuvfn6dc3fupquenq6pqyphz4j6taqq[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".j__kp7suplza6jdbei5oxxnc5gre6q2wwraljzssovmkbmq5hj3qtlq("__grizzle__Sets".t__63zwmwe2ihgsb5wxr5vfgsuvfn6dc3fupquenq6pqyphz4j6taqq[]) TO "w__Sets__clerk";
ALTER FUNCTION "__grizzle__Sets".j__kp7suplza6jdbei5oxxnc5gre6q2wwraljzssovmkbmq5hj3qtlq("__grizzle__Sets".t__63zwmwe2ihgsb5wxr5vfgsuvfn6dc3fupquenq6pqyphz4j6taqq[]) OWNER TO "Sets__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/load-sets/sets.ddl.sql
=======
CREATE FUNCTION "__grizzle__Sets".j__osid4xqdj5oe45n7ipuh2dhoxsgzatbwvc4a3yyviu3xewbn4qwq(p__1 text[], p__2 text[], p__3 text[], p__4 text[], p__5 text[], p__6 text[], p__7 text[], p__8 text[], p__9 text[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sets"."Part__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."name", __v."part")::text ORDER BY ROW(__v."name", __v."part")::text), ''{}'') INTO __keys FROM (SELECT g__0."name" AS "name", g__0."part" AS "part" FROM unnest($8, $9) AS g__0("name", "part") WHERE NOT EXISTS (SELECT 1 FROM "Sets"."Part" AS g__1 WHERE g__1."id" = g__0."part" AND g__1."kind" = E''x''::text) OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sets".j__osid4xqdj5oe45n7ipuh2dhoxsgzatbwvc4a3yyviu3xewbn4qwq(text[], text[], text[], text[], text[], text[], text[], text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".j__osid4xqdj5oe45n7ipuh2dhoxsgzatbwvc4a3yyviu3xewbn4qwq(text[], text[], text[], text[], text[], text[], text[], text[], text[]) TO "w__Sets__clerk";
ALTER FUNCTION "__grizzle__Sets".j__osid4xqdj5oe45n7ipuh2dhoxsgzatbwvc4a3yyviu3xewbn4qwq(text[], text[], text[], text[], text[], text[], text[], text[], text[]) OWNER TO "Sets__internals";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/load-sets/sets.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Sets" FROM "Sets__internals";
REVOKE "Sets__internals" FROM CURRENT_USER;
GRANT "Sets__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sets" TO "Sets__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/load-sets/sets.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/load-sets/sets.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Sets".j__dtpw4hh5ptdfkbjqy5go6n76tsj62rc7wcmzerwfrls4doiiieta(p__3 "__grizzle__Sets".t__5rdwmrpokolfrpghqfsildl4zewsxxpd7zfygtdancvbetx7b4la[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sets"."Part__kind__name__idx") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."name")::text ORDER BY ROW(__v."name")::text), ''{}'') INTO __keys FROM (SELECT g__0."name" AS "name" FROM unnest($1) AS g__0("id", "kind", "name") JOIN "Sets"."Part" AS g__1 ON g__0."name" = g__1."name" AND NOT g__0."id" = g__1."id" WHERE g__0."kind" = E''x''::text AND g__1."kind" = E''x''::text OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sets".j__dtpw4hh5ptdfkbjqy5go6n76tsj62rc7wcmzerwfrls4doiiieta("__grizzle__Sets".t__5rdwmrpokolfrpghqfsildl4zewsxxpd7zfygtdancvbetx7b4la[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".j__dtpw4hh5ptdfkbjqy5go6n76tsj62rc7wcmzerwfrls4doiiieta("__grizzle__Sets".t__5rdwmrpokolfrpghqfsildl4zewsxxpd7zfygtdancvbetx7b4la[]) TO "w__Sets__clerk";
ALTER FUNCTION "__grizzle__Sets".j__dtpw4hh5ptdfkbjqy5go6n76tsj62rc7wcmzerwfrls4doiiieta("__grizzle__Sets".t__5rdwmrpokolfrpghqfsildl4zewsxxpd7zfygtdancvbetx7b4la[]) OWNER TO "Sets__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/load-sets/sets.ddl.sql
=======
CREATE FUNCTION "__grizzle__Sets".j__stdeisgw6lzpydevya7div5pnesofhkvs3axsnyo4vx3p7vnreoa(p__1 text[], p__2 text[], p__3 text[], p__4 text[], p__5 text[], p__6 text[], p__7 text[], p__8 text[], p__9 text[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sets"."Part__kind__name__idx") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."name")::text ORDER BY ROW(__v."name")::text), ''{}'') INTO __keys FROM (SELECT g__0."name" AS "name" FROM unnest($4, $5, $6) AS g__0("id", "kind", "name") JOIN "Sets"."Part" AS g__1 ON g__0."name" = g__1."name" AND NOT g__0."id" = g__1."id" WHERE g__0."kind" = E''x''::text AND g__1."kind" = E''x''::text OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sets".j__stdeisgw6lzpydevya7div5pnesofhkvs3axsnyo4vx3p7vnreoa(text[], text[], text[], text[], text[], text[], text[], text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".j__stdeisgw6lzpydevya7div5pnesofhkvs3axsnyo4vx3p7vnreoa(text[], text[], text[], text[], text[], text[], text[], text[], text[]) TO "w__Sets__clerk";
ALTER FUNCTION "__grizzle__Sets".j__stdeisgw6lzpydevya7div5pnesofhkvs3axsnyo4vx3p7vnreoa(text[], text[], text[], text[], text[], text[], text[], text[], text[]) OWNER TO "Sets__internals";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/load-sets/sets.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Sets" FROM "Sets__internals";
REVOKE "Sets__internals" FROM CURRENT_USER;
GRANT USAGE ON SCHEMA "Sets" TO "Sets__internals";
GRANT SELECT ("id") ON TABLE "Sets"."Person" TO "Sets__internals";
CREATE POLICY "internals__maintain_select__policy" ON "Sets"."Person" AS PERMISSIVE FOR SELECT TO "Sets__internals" USING (true);
GRANT SELECT ("number") ON TABLE "Sets"."Card" TO "Sets__internals";
GRANT SELECT ("person") ON TABLE "Sets"."Card" TO "Sets__internals";
CREATE POLICY "internals__maintain_select__policy" ON "Sets"."Card" AS PERMISSIVE FOR SELECT TO "Sets__internals" USING (true);
GRANT SELECT ("id") ON TABLE "Sets"."Part" TO "Sets__internals";
GRANT SELECT ("kind") ON TABLE "Sets"."Part" TO "Sets__internals";
GRANT SELECT ("name") ON TABLE "Sets"."Part" TO "Sets__internals";
CREATE POLICY "internals__maintain_select__policy" ON "Sets"."Part" AS PERMISSIVE FOR SELECT TO "Sets__internals" USING (true);
GRANT USAGE ON SCHEMA "__grizzle__Sets" TO "w__Sets__clerk";
GRANT USAGE ON SCHEMA "__grizzle__Sets" TO "r__Sets__clerk";
GRANT "w__Sets__clerk" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sets" TO "w__Sets__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/load-sets/sets.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/load-sets/sets.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Sets".w__wjyl2gjlzac5jwzcuwirt3urgix3yt6eaaheo6mevsrverw663da(p__1 "__grizzle__Sets".t__lirc53bcm5shq2vatfvyu2kwbi3r7hlut56cxg3uob6fqaiknxba[], p__2 "__grizzle__Sets".t__2arkcxbieopysx45halcdrmrts6bkxf5tztbwove4z5oqwkxs2ba[], p__3 "__grizzle__Sets".t__5rdwmrpokolfrpghqfsildl4zewsxxpd7zfygtdancvbetx7b4la[], p__4 "__grizzle__Sets".t__2d346pwlsdgjqofjexdds3kaxubqiglxrjmipzuulj3hv33uodpq[], p__5 "__grizzle__Sets".t__63zwmwe2ihgsb5wxr5vfgsuvfn6dc3fupquenq6pqyphz4j6taqq[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__3), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__3) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__4), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__4) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__5), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__5) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tFOR __lock IN SELECT __d.__id, __d.__x, count(*) OVER () AS __ns FROM (SELECT DISTINCT ON (__k.__id) __k.__id, __k.__x FROM (SELECT __l.__id AS __id, true AS __x FROM (SELECT (-3068505394615697032)::int8) AS __l(__id)) AS __k ORDER BY __k.__id, __k.__x DESC) AS __d ORDER BY __d.__id LOOP\n\t\tIF __lock.__ns + 3 > current_setting(''max_locks_per_transaction'')::int4 THEN\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''GZ005'', MESSAGE = ''grizzle: the call''''s locks pass its transaction''''s share of the lock table'', DETAIL = (__lock.__ns + 3)::text;\n\t\tEND IF;\n\t\tIF __lock.__x THEN PERFORM pg_advisory_xact_lock(__lock.__id); ELSE PERFORM pg_advisory_xact_lock_shared(__lock.__id); END IF;\n\tEND LOOP;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Sets"."Badge" AS g__1 ("part") SELECT * FROM (SELECT g__0."part" AS "part" FROM unnest($1) AS g__0("part") ORDER BY g__0."part" OFFSET 0) AS q__2 ON CONFLICT ("part") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Sets"."Part" AS g__1 ("id", "kind", "name") SELECT * FROM (SELECT g__0."id" AS "id", g__0."kind" AS "kind", g__0."name" AS "name" FROM unnest($3) AS g__0("id", "kind", "name") ORDER BY g__0."id" OFFSET 0) AS q__2 ON CONFLICT ("id") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Sets"."Tag" AS g__1 ("name", "part") SELECT * FROM (SELECT g__0."name" AS "name", g__0."part" AS "part" FROM unnest($5) AS g__0("name", "part") ORDER BY g__0."part", g__0."name" OFFSET 0) AS q__2 ON CONFLICT ("part", "name") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Sets"."Card" AS g__1 ("number", "person") SELECT * FROM (SELECT g__0."number" AS "number", g__0."person" AS "person" FROM unnest($2) AS g__0("number", "person") ORDER BY g__0."person" OFFSET 0) AS q__2 ON CONFLICT ("person") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Sets"."Person" AS g__1 ("id") SELECT * FROM (SELECT g__0."id" AS "id" FROM unnest($4) AS g__0("id") ORDER BY g__0."id" OFFSET 0) AS q__2 ON CONFLICT ("id") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sets"."Part__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."id")::text ORDER BY ROW(__v."id")::text), ''{}'') INTO __keys FROM (SELECT g__0."id" AS "id" FROM unnest($3) AS g__0("id", "kind", "name") JOIN "Sets"."Part" AS g__1 ON g__1."id" = g__0."id" AND (g__1."kind" <> g__0."kind" OR g__1."name" <> g__0."name") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Part__pkey'', MESSAGE = E''Part__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sets"."Card__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."person")::text ORDER BY ROW(__v."person")::text), ''{}'') INTO __keys FROM (SELECT g__0."person" AS "person" FROM unnest($2) AS g__0("number", "person") JOIN "Sets"."Card" AS g__1 ON g__1."person" = g__0."person" AND g__1."number" <> g__0."number" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Card__pkey'', MESSAGE = E''Card__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__Sets".j__hn5ppo7whwz4in6tiztrr3zzqod7b7njvb3lhjhqbxpjdh2yqn3a($2);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''cardPerson'', MESSAGE = E''cardPerson'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__Sets".j__hodibr2xqkssl2efkiimkknjvw75gi26uspbdfjcidzpwe5uakuq($4);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''personCarded'', MESSAGE = E''personCarded'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__Sets".j__nyh5mlgl3nnaiqhwbyakaqolsuu5asnxlii32od2fwu3tnheir7a($1);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''badgeOfXName'', MESSAGE = E''badgeOfXName'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__Sets".j__kp7suplza6jdbei5oxxnc5gre6q2wwraljzssovmkbmq5hj3qtlq($5);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''tagOfX'', MESSAGE = E''tagOfX'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__Sets".j__dtpw4hh5ptdfkbjqy5go6n76tsj62rc7wcmzerwfrls4doiiieta($3);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''XName__pkey'', MESSAGE = E''XName__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sets".w__wjyl2gjlzac5jwzcuwirt3urgix3yt6eaaheo6mevsrverw663da("__grizzle__Sets".t__lirc53bcm5shq2vatfvyu2kwbi3r7hlut56cxg3uob6fqaiknxba[], "__grizzle__Sets".t__2arkcxbieopysx45halcdrmrts6bkxf5tztbwove4z5oqwkxs2ba[], "__grizzle__Sets".t__5rdwmrpokolfrpghqfsildl4zewsxxpd7zfygtdancvbetx7b4la[], "__grizzle__Sets".t__2d346pwlsdgjqofjexdds3kaxubqiglxrjmipzuulj3hv33uodpq[], "__grizzle__Sets".t__63zwmwe2ihgsb5wxr5vfgsuvfn6dc3fupquenq6pqyphz4j6taqq[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".w__wjyl2gjlzac5jwzcuwirt3urgix3yt6eaaheo6mevsrverw663da("__grizzle__Sets".t__lirc53bcm5shq2vatfvyu2kwbi3r7hlut56cxg3uob6fqaiknxba[], "__grizzle__Sets".t__2arkcxbieopysx45halcdrmrts6bkxf5tztbwove4z5oqwkxs2ba[], "__grizzle__Sets".t__5rdwmrpokolfrpghqfsildl4zewsxxpd7zfygtdancvbetx7b4la[], "__grizzle__Sets".t__2d346pwlsdgjqofjexdds3kaxubqiglxrjmipzuulj3hv33uodpq[], "__grizzle__Sets".t__63zwmwe2ihgsb5wxr5vfgsuvfn6dc3fupquenq6pqyphz4j6taqq[]) TO "r__Sets__clerk";
ALTER FUNCTION "__grizzle__Sets".w__wjyl2gjlzac5jwzcuwirt3urgix3yt6eaaheo6mevsrverw663da("__grizzle__Sets".t__lirc53bcm5shq2vatfvyu2kwbi3r7hlut56cxg3uob6fqaiknxba[], "__grizzle__Sets".t__2arkcxbieopysx45halcdrmrts6bkxf5tztbwove4z5oqwkxs2ba[], "__grizzle__Sets".t__5rdwmrpokolfrpghqfsildl4zewsxxpd7zfygtdancvbetx7b4la[], "__grizzle__Sets".t__2d346pwlsdgjqofjexdds3kaxubqiglxrjmipzuulj3hv33uodpq[], "__grizzle__Sets".t__63zwmwe2ihgsb5wxr5vfgsuvfn6dc3fupquenq6pqyphz4j6taqq[]) OWNER TO "w__Sets__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/load-sets/sets.ddl.sql
=======
CREATE FUNCTION "__grizzle__Sets".w__67lsoplxmbgsx5xrceouzkherbvu26qdxj4psywjge6ehnqn5gjq(p__1 text[], p__2 text[], p__3 text[], p__4 text[], p__5 text[], p__6 text[], p__7 text[], p__8 text[], p__9 text[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__2) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__3), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__3) <> cardinality(p__2) OR EXISTS (SELECT FROM pg_catalog.unnest(p__3) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__4), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__4) <> cardinality(p__4) OR EXISTS (SELECT FROM pg_catalog.unnest(p__4) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__5), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__5) <> cardinality(p__4) OR EXISTS (SELECT FROM pg_catalog.unnest(p__5) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__6), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__6) <> cardinality(p__4) OR EXISTS (SELECT FROM pg_catalog.unnest(p__6) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__7), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__7) <> cardinality(p__7) OR EXISTS (SELECT FROM pg_catalog.unnest(p__7) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__8), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__8) <> cardinality(p__8) OR EXISTS (SELECT FROM pg_catalog.unnest(p__8) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__9), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__9) <> cardinality(p__8) OR EXISTS (SELECT FROM pg_catalog.unnest(p__9) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tFOR __lock IN SELECT __d.__id, __d.__x, count(*) OVER () AS __ns FROM (SELECT DISTINCT ON (__k.__id) __k.__id, __k.__x FROM (SELECT __l.__id AS __id, true AS __x FROM (SELECT (-3068505394615697032)::int8) AS __l(__id)) AS __k ORDER BY __k.__id, __k.__x DESC) AS __d ORDER BY __d.__id LOOP\n\t\tIF __lock.__ns + 3 > current_setting(''max_locks_per_transaction'')::int4 THEN\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''GZ005'', MESSAGE = ''grizzle: the call''''s locks pass its transaction''''s share of the lock table'', DETAIL = (__lock.__ns + 3)::text;\n\t\tEND IF;\n\t\tIF __lock.__x THEN PERFORM pg_advisory_xact_lock(__lock.__id); ELSE PERFORM pg_advisory_xact_lock_shared(__lock.__id); END IF;\n\tEND LOOP;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Sets"."Badge" AS g__1 ("part") SELECT * FROM (SELECT g__0."part" AS "part" FROM unnest($1) AS g__0("part") ORDER BY g__0."part" OFFSET 0) AS q__2 ON CONFLICT ("part") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Sets"."Part" AS g__1 ("id", "kind", "name") SELECT * FROM (SELECT g__0."id" AS "id", g__0."kind" AS "kind", g__0."name" AS "name" FROM unnest($4, $5, $6) AS g__0("id", "kind", "name") ORDER BY g__0."id" OFFSET 0) AS q__2 ON CONFLICT ("id") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Sets"."Tag" AS g__1 ("name", "part") SELECT * FROM (SELECT g__0."name" AS "name", g__0."part" AS "part" FROM unnest($8, $9) AS g__0("name", "part") ORDER BY g__0."part", g__0."name" OFFSET 0) AS q__2 ON CONFLICT ("part", "name") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Sets"."Card" AS g__1 ("number", "person") SELECT * FROM (SELECT g__0."number" AS "number", g__0."person" AS "person" FROM unnest($2, $3) AS g__0("number", "person") ORDER BY g__0."person" OFFSET 0) AS q__2 ON CONFLICT ("person") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Sets"."Person" AS g__1 ("id") SELECT * FROM (SELECT g__0."id" AS "id" FROM unnest($7) AS g__0("id") ORDER BY g__0."id" OFFSET 0) AS q__2 ON CONFLICT ("id") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sets"."Part__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."id")::text ORDER BY ROW(__v."id")::text), ''{}'') INTO __keys FROM (SELECT g__0."id" AS "id" FROM unnest($4, $5, $6) AS g__0("id", "kind", "name") JOIN "Sets"."Part" AS g__1 ON g__1."id" = g__0."id" AND (g__1."kind" <> g__0."kind" OR g__1."name" <> g__0."name") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Part__pkey'', MESSAGE = E''Part__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sets"."Card__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."person")::text ORDER BY ROW(__v."person")::text), ''{}'') INTO __keys FROM (SELECT g__0."person" AS "person" FROM unnest($2, $3) AS g__0("number", "person") JOIN "Sets"."Card" AS g__1 ON g__1."person" = g__0."person" AND g__1."number" <> g__0."number" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Card__pkey'', MESSAGE = E''Card__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__Sets".j__kip4r4qly3etxil4gcnqw6bs7enfu5avt3tbjavwgsicgeqzwbua($1, $2, $3, $4, $5, $6, $7, $8, $9);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''cardPerson'', MESSAGE = E''cardPerson'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__Sets".j__nugkcam6j3yfwy74pmtdp35atx4bbxryspwf6ggzfq67oipo23qa($1, $2, $3, $4, $5, $6, $7, $8, $9);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''personCarded'', MESSAGE = E''personCarded'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__Sets".j__vkf2xjr4h4fbplll737vzwpnic3b3onq5acmkk3hxs56tddjvoea($1, $2, $3, $4, $5, $6, $7, $8, $9);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''badgeOfXName'', MESSAGE = E''badgeOfXName'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__Sets".j__osid4xqdj5oe45n7ipuh2dhoxsgzatbwvc4a3yyviu3xewbn4qwq($1, $2, $3, $4, $5, $6, $7, $8, $9);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''tagOfX'', MESSAGE = E''tagOfX'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__Sets".j__stdeisgw6lzpydevya7div5pnesofhkvs3axsnyo4vx3p7vnreoa($1, $2, $3, $4, $5, $6, $7, $8, $9);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''XName__pkey'', MESSAGE = E''XName__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sets".w__67lsoplxmbgsx5xrceouzkherbvu26qdxj4psywjge6ehnqn5gjq(text[], text[], text[], text[], text[], text[], text[], text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sets".w__67lsoplxmbgsx5xrceouzkherbvu26qdxj4psywjge6ehnqn5gjq(text[], text[], text[], text[], text[], text[], text[], text[], text[]) TO "r__Sets__clerk";
ALTER FUNCTION "__grizzle__Sets".w__67lsoplxmbgsx5xrceouzkherbvu26qdxj4psywjge6ehnqn5gjq(text[], text[], text[], text[], text[], text[], text[], text[], text[]) OWNER TO "w__Sets__clerk";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/load-sets/sets.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Sets" FROM "w__Sets__clerk";
REVOKE "w__Sets__clerk" FROM CURRENT_USER;
