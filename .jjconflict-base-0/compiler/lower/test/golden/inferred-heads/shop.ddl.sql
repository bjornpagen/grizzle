CREATE ROLE "r__shop__pulser" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__shop__pulser" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "r__shop__reader" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__shop__reader" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "l__shop__till" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 10;
ALTER ROLE "l__shop__till" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__shop__till" SET TimeZone = 'UTC';
ALTER ROLE "l__shop__till" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__shop__till" SET IntervalStyle = 'postgres';
ALTER ROLE "l__shop__till" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__shop__till''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__shop__till'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
GRANT "r__shop__pulser" TO "l__shop__till" WITH INHERIT FALSE, SET TRUE;
GRANT "r__shop__reader" TO "l__shop__till" WITH INHERIT FALSE, SET TRUE;
CREATE SCHEMA "__grizzle__shop";
CREATE ROLE "shop__internals" NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA "__grizzle__shop" TO "shop__internals";
CREATE TABLE "__grizzle__shop".contract (id bytea CONSTRAINT id__not_null NOT NULL, CONSTRAINT contract__pkey PRIMARY KEY (id), CONSTRAINT contract__id__check CHECK (pg_catalog.octet_length(id) = 32)) USING heap;
CREATE TABLE "__grizzle__shop".contract_member (contract bytea CONSTRAINT contract__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT contract_member__pkey PRIMARY KEY (contract, login), CONSTRAINT contract_member__member__check CHECK (pg_catalog.octet_length(member) = 32)) USING heap;
CREATE TABLE "__grizzle__shop".generation (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT generation__pkey PRIMARY KEY (ordinal), CONSTRAINT generation__folder__key UNIQUE (folder), CONSTRAINT generation__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__shop".migration_history (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, file text CONSTRAINT file__not_null NOT NULL, digest bytea CONSTRAINT digest__not_null NOT NULL, CONSTRAINT migration_history__pkey PRIMARY KEY (ordinal), CONSTRAINT migration_history__folder__file__key UNIQUE (folder, file), CONSTRAINT migration_history__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__shop".installation (id bool CONSTRAINT id__not_null NOT NULL, state text CONSTRAINT state__not_null NOT NULL, advice_mode text CONSTRAINT advice_mode__not_null NOT NULL, CONSTRAINT installation__pkey PRIMARY KEY (id), CONSTRAINT installation__id__check CHECK (id), CONSTRAINT installation__state__check CHECK (state IN (E'ready', E'migrating')), CONSTRAINT installation__advice_mode__check CHECK (advice_mode IN (E'Off', E'On'))) USING heap;
CREATE TABLE "__grizzle__shop".accepted_contract (contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT accepted_contract__pkey PRIMARY KEY (contract)) USING heap;
CREATE TABLE "__grizzle__shop".binding_lease (deployment text CONSTRAINT deployment__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT binding_lease__pkey PRIMARY KEY (deployment, login, member)) USING heap;
CREATE TABLE "__grizzle__shop".plan_verdict (mode text CONSTRAINT mode__not_null NOT NULL, statement text CONSTRAINT statement__not_null NOT NULL, verdict text CONSTRAINT verdict__not_null NOT NULL, notes text[] CONSTRAINT notes__not_null NOT NULL, CONSTRAINT plan_verdict__pkey PRIMARY KEY (mode, statement)) USING heap;
CREATE TABLE "__grizzle__shop".cache_probe (id bool CONSTRAINT id__not_null NOT NULL, n int8 CONSTRAINT n__not_null NOT NULL, CONSTRAINT cache_probe__pkey PRIMARY KEY (id), CONSTRAINT cache_probe__id__check CHECK (id)) USING heap;
ALTER TABLE "__grizzle__shop".contract_member ADD CONSTRAINT contract_member__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__shop".contract (id);
ALTER TABLE "__grizzle__shop".generation ADD CONSTRAINT generation__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__shop".contract (id);
ALTER TABLE "__grizzle__shop".migration_history ADD CONSTRAINT migration_history__folder__fkey FOREIGN KEY (folder) REFERENCES "__grizzle__shop".generation (folder);
ALTER TABLE "__grizzle__shop".accepted_contract ADD CONSTRAINT accepted_contract__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__shop".contract (id);
GRANT SELECT (state) ON TABLE "__grizzle__shop".installation TO "shop__internals";
GRANT SELECT (advice_mode) ON TABLE "__grizzle__shop".installation TO "shop__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__shop".accepted_contract TO "shop__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__shop".contract_member TO "shop__internals";
GRANT SELECT (login) ON TABLE "__grizzle__shop".contract_member TO "shop__internals";
GRANT SELECT (member) ON TABLE "__grizzle__shop".contract_member TO "shop__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__shop".generation TO "shop__internals";
GRANT SELECT (deployment) ON TABLE "__grizzle__shop".binding_lease TO "shop__internals";
GRANT SELECT (login) ON TABLE "__grizzle__shop".binding_lease TO "shop__internals";
GRANT SELECT (member) ON TABLE "__grizzle__shop".binding_lease TO "shop__internals";
GRANT INSERT (deployment) ON TABLE "__grizzle__shop".binding_lease TO "shop__internals";
GRANT INSERT (login) ON TABLE "__grizzle__shop".binding_lease TO "shop__internals";
GRANT INSERT (member) ON TABLE "__grizzle__shop".binding_lease TO "shop__internals";
GRANT SELECT (n) ON TABLE "__grizzle__shop".cache_probe TO "shop__internals";
GRANT UPDATE (n) ON TABLE "__grizzle__shop".cache_probe TO "shop__internals";
GRANT SELECT (mode) ON TABLE "__grizzle__shop".plan_verdict TO "shop__internals";
GRANT SELECT (statement) ON TABLE "__grizzle__shop".plan_verdict TO "shop__internals";
GRANT SELECT (verdict) ON TABLE "__grizzle__shop".plan_verdict TO "shop__internals";
GRANT SELECT (notes) ON TABLE "__grizzle__shop".plan_verdict TO "shop__internals";
GRANT INSERT (mode) ON TABLE "__grizzle__shop".plan_verdict TO "shop__internals";
GRANT INSERT (statement) ON TABLE "__grizzle__shop".plan_verdict TO "shop__internals";
GRANT INSERT (verdict) ON TABLE "__grizzle__shop".plan_verdict TO "shop__internals";
GRANT INSERT (notes) ON TABLE "__grizzle__shop".plan_verdict TO "shop__internals";
GRANT UPDATE (verdict) ON TABLE "__grizzle__shop".plan_verdict TO "shop__internals";
GRANT UPDATE (notes) ON TABLE "__grizzle__shop".plan_verdict TO "shop__internals";
GRANT "shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__shop" TO "shop__internals";
CREATE FUNCTION "__grizzle__shop".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__shop".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__shop".accepted_contract AS g__1, "__grizzle__shop".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__shop".fence(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__shop".fence(bytea) TO "l__shop__till";
ALTER FUNCTION "__grizzle__shop".fence(bytea) OWNER TO "shop__internals";
REVOKE CREATE ON SCHEMA "__grizzle__shop" FROM "shop__internals";
REVOKE "shop__internals" FROM CURRENT_USER;
GRANT "shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__shop" TO "shop__internals";
CREATE FUNCTION "__grizzle__shop".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__shop".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__shop".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__shop".accepted_contract AS g__1, "__grizzle__shop".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__shop".lease_binding(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__shop".lease_binding(text, bytea) TO "l__shop__till";
ALTER FUNCTION "__grizzle__shop".lease_binding(text, bytea) OWNER TO "shop__internals";
REVOKE CREATE ON SCHEMA "__grizzle__shop" FROM "shop__internals";
REVOKE "shop__internals" FROM CURRENT_USER;
GRANT "shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__shop" TO "shop__internals";
CREATE FUNCTION "__grizzle__shop".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN g__3.c__0 THEN E''Behind'' WHEN g__4.c__0 THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__shop".installation AS g__0, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__shop".accepted_contract AS g__1, "__grizzle__shop".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__3, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__shop".generation AS g__1, "__grizzle__shop".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__4';
REVOKE ALL ON FUNCTION "__grizzle__shop".diagnose(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__shop".diagnose(bytea) TO "l__shop__till";
ALTER FUNCTION "__grizzle__shop".diagnose(bytea) OWNER TO "shop__internals";
REVOKE CREATE ON SCHEMA "__grizzle__shop" FROM "shop__internals";
REVOKE "shop__internals" FROM CURRENT_USER;
GRANT "shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__shop" TO "shop__internals";
CREATE FUNCTION "__grizzle__shop".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__shop".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__shop".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__shop".handshake() TO "l__shop__till";
ALTER FUNCTION "__grizzle__shop".handshake() OWNER TO "shop__internals";
REVOKE CREATE ON SCHEMA "__grizzle__shop" FROM "shop__internals";
REVOKE "shop__internals" FROM CURRENT_USER;
GRANT "shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__shop" TO "shop__internals";
CREATE FUNCTION "__grizzle__shop".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__shop".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
REVOKE ALL ON FUNCTION "__grizzle__shop".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__shop".cache_probe_bump() TO "l__shop__till";
ALTER FUNCTION "__grizzle__shop".cache_probe_bump() OWNER TO "shop__internals";
REVOKE CREATE ON SCHEMA "__grizzle__shop" FROM "shop__internals";
REVOKE "shop__internals" FROM CURRENT_USER;
GRANT "shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__shop" TO "shop__internals";
CREATE FUNCTION "__grizzle__shop".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__shop".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
REVOKE ALL ON FUNCTION "__grizzle__shop".record_plan_verdict(text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__shop".record_plan_verdict(text, text, text, text[]) TO "l__shop__till";
ALTER FUNCTION "__grizzle__shop".record_plan_verdict(text, text, text, text[]) OWNER TO "shop__internals";
REVOKE CREATE ON SCHEMA "__grizzle__shop" FROM "shop__internals";
REVOKE "shop__internals" FROM CURRENT_USER;
CREATE FUNCTION "__grizzle__shop".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY INVOKER AS E'BEGIN\n\tUPDATE "__grizzle__shop".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__shop".transition(text, text) FROM PUBLIC;
CREATE VIEW "__grizzle__shop".call_gate WITH (security_barrier = true) AS SELECT true FROM "__grizzle__shop".accepted_contract AS g__0 WHERE false;
GRANT USAGE ON SCHEMA "__grizzle__shop" TO "l__shop__till";
GRANT SELECT (n) ON TABLE "__grizzle__shop".cache_probe TO "l__shop__till";
GRANT SELECT ON TABLE "__grizzle__shop".call_gate TO "l__shop__till";
CREATE SCHEMA "beats";
CREATE SCHEMA "shop";
CREATE DOMAIN "beats"."Micros" AS int8 NOT NULL;
CREATE DOMAIN "shop"."LastBeacon" AS int8 NOT NULL;
CREATE TABLE "beats"."Pulse" ("at" int8 CONSTRAINT "at__not_null" NOT NULL, "id" int8 CONSTRAINT "id__not_null" NOT NULL, "seen" int8 CONSTRAINT "seen__not_null" NOT NULL, CONSTRAINT "Pulse__pkey" PRIMARY KEY ("id")) USING heap;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
CREATE TABLE "beats"."Beat" ("at" int8 CONSTRAINT "at__not_null" NOT NULL, "during" int8range CONSTRAINT "during__not_null" NOT NULL, "id" int8 CONSTRAINT "id__not_null" NOT NULL, "seconds" int4 CONSTRAINT "seconds__not_null" NOT NULL, CONSTRAINT "Beat__pkey" PRIMARY KEY ("id")) USING heap;
=======
CREATE TABLE "beats"."Beat" ("at" int8 CONSTRAINT "at__not_null" NOT NULL, "during" int8range CONSTRAINT "during__not_null" NOT NULL, "id" int8 CONSTRAINT "id__not_null" NOT NULL, "seconds" int4 CONSTRAINT "seconds__not_null" NOT NULL, CONSTRAINT "Beat__pkey" PRIMARY KEY ("id"), CONSTRAINT "during__bounded__check" CHECK (NOT pg_catalog.isempty("during") AND NOT pg_catalog.lower_inf("during") AND NOT pg_catalog.upper_inf("during"))) USING heap;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CREATE TABLE "beats"."Beat" ("at" int8 CONSTRAINT "at__not_null" NOT NULL, "during" int8range CONSTRAINT "during__not_null" NOT NULL, "id" int8 CONSTRAINT "id__not_null" NOT NULL, "seconds" int4 CONSTRAINT "seconds__not_null" NOT NULL, CONSTRAINT "Beat__pkey" PRIMARY KEY ("id"), CONSTRAINT "during__bounded__check" CHECK (NOT pg_catalog.isempty("during") AND NOT pg_catalog.lower_inf("during") AND NOT pg_catalog.upper_inf("during"))) USING heap;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
CREATE TABLE "beats"."Beat" ("at" int8 CONSTRAINT "at__not_null" NOT NULL, "during" int8range CONSTRAINT "during__not_null" NOT NULL, "id" int8 CONSTRAINT "id__not_null" NOT NULL, "seconds" int4 CONSTRAINT "seconds__not_null" NOT NULL, CONSTRAINT "Beat__pkey" PRIMARY KEY ("id"), CONSTRAINT "during__bounded__check" CHECK (NOT pg_catalog.isempty("during") AND NOT pg_catalog.lower_inf("during") AND NOT pg_catalog.upper_inf("during"))) USING heap;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ALTER TABLE "beats"."Pulse" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "beats"."Beat" ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA "beats" TO "w__shop__pulser";
GRANT USAGE ON SCHEMA "beats" TO "r__shop__reader";
GRANT SELECT ("at") ON TABLE "beats"."Pulse" TO "w__shop__pulser";
GRANT SELECT ("id") ON TABLE "beats"."Pulse" TO "w__shop__pulser";
GRANT SELECT ("seen") ON TABLE "beats"."Pulse" TO "w__shop__pulser";
CREATE POLICY "pulser__writer_select__policy" ON "beats"."Pulse" AS PERMISSIVE FOR SELECT TO "w__shop__pulser" USING (true);
GRANT INSERT ("at") ON TABLE "beats"."Pulse" TO "w__shop__pulser";
GRANT INSERT ("id") ON TABLE "beats"."Pulse" TO "w__shop__pulser";
GRANT INSERT ("seen") ON TABLE "beats"."Pulse" TO "w__shop__pulser";
CREATE POLICY "pulser__insert__policy" ON "beats"."Pulse" AS PERMISSIVE FOR INSERT TO "w__shop__pulser" WITH CHECK (true);
GRANT SELECT ("at") ON TABLE "beats"."Beat" TO "r__shop__reader";
GRANT SELECT ("id") ON TABLE "beats"."Beat" TO "r__shop__reader";
GRANT SELECT ("during") ON TABLE "beats"."Beat" TO "r__shop__reader";
GRANT SELECT ("seconds") ON TABLE "beats"."Beat" TO "r__shop__reader";
CREATE POLICY "reader__select__policy" ON "beats"."Beat" AS PERMISSIVE FOR SELECT TO "r__shop__reader" USING (true);
CREATE TYPE "__grizzle__shop".t__z3vt2zqijink6wtip7k3yoseppzbo7rrdb2fa7lqkekwfninwgga AS ("id" int8);
GRANT USAGE ON SCHEMA "__grizzle__shop" TO "r__shop__pulser";
GRANT "w__shop__pulser" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__shop" TO "w__shop__pulser";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 63474151a5d491fc86114bf0b3b03f338fed91a6:.jjconflict-base-0/compiler/lower/test/golden/inferred-heads/shop.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
CREATE FUNCTION "__grizzle__shop".w__n7mxmqbgub7hnlcdvtirxi4wnsyw5hgvivlgqh6kyjs6khfteica(p__1 int8[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0)'';\n\tINSERT INTO "beats"."Pulse" AS g__1 ("at", "id", "seen") SELECT pg_catalog.timestamptz_send(pg_catalog.now())::int8 + 946684800000000 AS "at", g__0."id" AS "id", (pg_catalog.timestamptz_send(pg_catalog.now())::int8 + 946684800000000)::"beats"."Micros" AS "seen" FROM unnest($1) AS g__0("id") ORDER BY g__0."id" ON CONFLICT ("id") DO NOTHING;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__shop".w__n7mxmqbgub7hnlcdvtirxi4wnsyw5hgvivlgqh6kyjs6khfteica(int8[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__shop".w__n7mxmqbgub7hnlcdvtirxi4wnsyw5hgvivlgqh6kyjs6khfteica(int8[]) TO "r__shop__pulser";
ALTER FUNCTION "__grizzle__shop".w__n7mxmqbgub7hnlcdvtirxi4wnsyw5hgvivlgqh6kyjs6khfteica(int8[]) OWNER TO "w__shop__pulser";
=======
CREATE FUNCTION "__grizzle__shop".w__ubtbbmfqloufjsfqqu5qkn4uh4nxsrtb73yyfvo6bvfhmt3a4xna(p__1 int8[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "beats"."Pulse" AS g__1 ("at", "id", "seen") SELECT * FROM (SELECT pg_catalog.timestamptz_send(pg_catalog.now())::int8 + 946684800000000 AS "at", g__0."id" AS "id", (pg_catalog.timestamptz_send(pg_catalog.now())::int8 + 946684800000000)::"beats"."Micros" AS "seen" FROM unnest($1) AS g__0("id") ORDER BY g__0."id" OFFSET 0) AS q__2 ON CONFLICT ("id") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__shop".w__ubtbbmfqloufjsfqqu5qkn4uh4nxsrtb73yyfvo6bvfhmt3a4xna(int8[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__shop".w__ubtbbmfqloufjsfqqu5qkn4uh4nxsrtb73yyfvo6bvfhmt3a4xna(int8[]) TO "r__shop__pulser";
ALTER FUNCTION "__grizzle__shop".w__ubtbbmfqloufjsfqqu5qkn4uh4nxsrtb73yyfvo6bvfhmt3a4xna(int8[]) OWNER TO "w__shop__pulser";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__shop".w__eyqiqlgqkrluf5o2skvsgpbv4chix7lfgdwn3efa3ywnez3zw23a(p__1 "__grizzle__shop".t__z3vt2zqijink6wtip7k3yoseppzbo7rrdb2fa7lqkekwfninwgga[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "beats"."Pulse" AS g__1 ("at", "id", "seen") SELECT * FROM (SELECT pg_catalog.timestamptz_send(pg_catalog.now())::int8 + 946684800000000 AS "at", g__0."id" AS "id", (pg_catalog.timestamptz_send(pg_catalog.now())::int8 + 946684800000000)::"beats"."Micros" AS "seen" FROM unnest($1) AS g__0("id") ORDER BY g__0."id" OFFSET 0) AS q__2 ON CONFLICT ("id") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__shop".w__eyqiqlgqkrluf5o2skvsgpbv4chix7lfgdwn3efa3ywnez3zw23a("__grizzle__shop".t__z3vt2zqijink6wtip7k3yoseppzbo7rrdb2fa7lqkekwfninwgga[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__shop".w__eyqiqlgqkrluf5o2skvsgpbv4chix7lfgdwn3efa3ywnez3zw23a("__grizzle__shop".t__z3vt2zqijink6wtip7k3yoseppzbo7rrdb2fa7lqkekwfninwgga[]) TO "r__shop__pulser";
ALTER FUNCTION "__grizzle__shop".w__eyqiqlgqkrluf5o2skvsgpbv4chix7lfgdwn3efa3ywnez3zw23a("__grizzle__shop".t__z3vt2zqijink6wtip7k3yoseppzbo7rrdb2fa7lqkekwfninwgga[]) OWNER TO "w__shop__pulser";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> 0648abf12f0c3ef66a6a3a6e0b6a0cb31b671e00:compiler/lower/test/golden/inferred-heads/shop.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__shop" FROM "w__shop__pulser";
REVOKE "w__shop__pulser" FROM CURRENT_USER;
