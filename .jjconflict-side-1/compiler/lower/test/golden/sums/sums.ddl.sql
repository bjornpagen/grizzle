CREATE ROLE "r__Sums__clerk" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__Sums__clerk" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "l__Sums__till" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 10;
ALTER ROLE "l__Sums__till" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__Sums__till" SET TimeZone = 'UTC';
ALTER ROLE "l__Sums__till" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__Sums__till" SET IntervalStyle = 'postgres';
ALTER ROLE "l__Sums__till" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__Sums__till''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__Sums__till'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
GRANT "r__Sums__clerk" TO "l__Sums__till" WITH INHERIT FALSE, SET TRUE;
CREATE SCHEMA "__grizzle__Sums";
CREATE ROLE "Sums__internals" NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA "__grizzle__Sums" TO "Sums__internals";
CREATE TABLE "__grizzle__Sums".contract (id bytea CONSTRAINT id__not_null NOT NULL, CONSTRAINT contract__pkey PRIMARY KEY (id), CONSTRAINT contract__id__check CHECK (pg_catalog.octet_length(id) = 32)) USING heap;
CREATE TABLE "__grizzle__Sums".contract_member (contract bytea CONSTRAINT contract__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT contract_member__pkey PRIMARY KEY (contract, login), CONSTRAINT contract_member__member__check CHECK (pg_catalog.octet_length(member) = 32)) USING heap;
CREATE TABLE "__grizzle__Sums".generation (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT generation__pkey PRIMARY KEY (ordinal), CONSTRAINT generation__folder__key UNIQUE (folder), CONSTRAINT generation__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Sums".migration_history (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, file text CONSTRAINT file__not_null NOT NULL, digest bytea CONSTRAINT digest__not_null NOT NULL, CONSTRAINT migration_history__pkey PRIMARY KEY (ordinal), CONSTRAINT migration_history__folder__file__key UNIQUE (folder, file), CONSTRAINT migration_history__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Sums".installation (id bool CONSTRAINT id__not_null NOT NULL, state text CONSTRAINT state__not_null NOT NULL, advice_mode text CONSTRAINT advice_mode__not_null NOT NULL, CONSTRAINT installation__pkey PRIMARY KEY (id), CONSTRAINT installation__id__check CHECK (id), CONSTRAINT installation__state__check CHECK (state IN (E'ready', E'migrating')), CONSTRAINT installation__advice_mode__check CHECK (advice_mode IN (E'Off', E'On'))) USING heap;
CREATE TABLE "__grizzle__Sums".accepted_contract (contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT accepted_contract__pkey PRIMARY KEY (contract)) USING heap;
CREATE TABLE "__grizzle__Sums".binding_lease (deployment text CONSTRAINT deployment__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT binding_lease__pkey PRIMARY KEY (deployment, login, member)) USING heap;
CREATE TABLE "__grizzle__Sums".plan_verdict (mode text CONSTRAINT mode__not_null NOT NULL, statement text CONSTRAINT statement__not_null NOT NULL, verdict text CONSTRAINT verdict__not_null NOT NULL, notes text[] CONSTRAINT notes__not_null NOT NULL, CONSTRAINT plan_verdict__pkey PRIMARY KEY (mode, statement)) USING heap;
CREATE TABLE "__grizzle__Sums".cache_probe (id bool CONSTRAINT id__not_null NOT NULL, n int8 CONSTRAINT n__not_null NOT NULL, CONSTRAINT cache_probe__pkey PRIMARY KEY (id), CONSTRAINT cache_probe__id__check CHECK (id)) USING heap;
ALTER TABLE "__grizzle__Sums".contract_member ADD CONSTRAINT contract_member__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Sums".contract (id);
ALTER TABLE "__grizzle__Sums".generation ADD CONSTRAINT generation__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Sums".contract (id);
ALTER TABLE "__grizzle__Sums".migration_history ADD CONSTRAINT migration_history__folder__fkey FOREIGN KEY (folder) REFERENCES "__grizzle__Sums".generation (folder);
ALTER TABLE "__grizzle__Sums".accepted_contract ADD CONSTRAINT accepted_contract__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Sums".contract (id);
GRANT SELECT (state) ON TABLE "__grizzle__Sums".installation TO "Sums__internals";
GRANT SELECT (advice_mode) ON TABLE "__grizzle__Sums".installation TO "Sums__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Sums".accepted_contract TO "Sums__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Sums".contract_member TO "Sums__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Sums".contract_member TO "Sums__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Sums".contract_member TO "Sums__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Sums".generation TO "Sums__internals";
GRANT SELECT (deployment) ON TABLE "__grizzle__Sums".binding_lease TO "Sums__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Sums".binding_lease TO "Sums__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Sums".binding_lease TO "Sums__internals";
GRANT INSERT (deployment) ON TABLE "__grizzle__Sums".binding_lease TO "Sums__internals";
GRANT INSERT (login) ON TABLE "__grizzle__Sums".binding_lease TO "Sums__internals";
GRANT INSERT (member) ON TABLE "__grizzle__Sums".binding_lease TO "Sums__internals";
GRANT SELECT (n) ON TABLE "__grizzle__Sums".cache_probe TO "Sums__internals";
GRANT UPDATE (n) ON TABLE "__grizzle__Sums".cache_probe TO "Sums__internals";
GRANT SELECT (mode) ON TABLE "__grizzle__Sums".plan_verdict TO "Sums__internals";
GRANT SELECT (statement) ON TABLE "__grizzle__Sums".plan_verdict TO "Sums__internals";
GRANT SELECT (verdict) ON TABLE "__grizzle__Sums".plan_verdict TO "Sums__internals";
GRANT SELECT (notes) ON TABLE "__grizzle__Sums".plan_verdict TO "Sums__internals";
GRANT INSERT (mode) ON TABLE "__grizzle__Sums".plan_verdict TO "Sums__internals";
GRANT INSERT (statement) ON TABLE "__grizzle__Sums".plan_verdict TO "Sums__internals";
GRANT INSERT (verdict) ON TABLE "__grizzle__Sums".plan_verdict TO "Sums__internals";
GRANT INSERT (notes) ON TABLE "__grizzle__Sums".plan_verdict TO "Sums__internals";
GRANT UPDATE (verdict) ON TABLE "__grizzle__Sums".plan_verdict TO "Sums__internals";
GRANT UPDATE (notes) ON TABLE "__grizzle__Sums".plan_verdict TO "Sums__internals";
GRANT "Sums__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sums" TO "Sums__internals";
CREATE FUNCTION "__grizzle__Sums".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Sums".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Sums".accepted_contract AS g__1, "__grizzle__Sums".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sums".fence(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sums".fence(bytea) TO "l__Sums__till";
ALTER FUNCTION "__grizzle__Sums".fence(bytea) OWNER TO "Sums__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Sums" FROM "Sums__internals";
REVOKE "Sums__internals" FROM CURRENT_USER;
GRANT "Sums__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sums" TO "Sums__internals";
CREATE FUNCTION "__grizzle__Sums".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__Sums".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Sums".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Sums".accepted_contract AS g__1, "__grizzle__Sums".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sums".lease_binding(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sums".lease_binding(text, bytea) TO "l__Sums__till";
ALTER FUNCTION "__grizzle__Sums".lease_binding(text, bytea) OWNER TO "Sums__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Sums" FROM "Sums__internals";
REVOKE "Sums__internals" FROM CURRENT_USER;
GRANT "Sums__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sums" TO "Sums__internals";
CREATE FUNCTION "__grizzle__Sums".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN g__3.c__0 THEN E''Behind'' WHEN g__4.c__0 THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__Sums".installation AS g__0, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Sums".accepted_contract AS g__1, "__grizzle__Sums".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__3, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Sums".generation AS g__1, "__grizzle__Sums".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__4';
REVOKE ALL ON FUNCTION "__grizzle__Sums".diagnose(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sums".diagnose(bytea) TO "l__Sums__till";
ALTER FUNCTION "__grizzle__Sums".diagnose(bytea) OWNER TO "Sums__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Sums" FROM "Sums__internals";
REVOKE "Sums__internals" FROM CURRENT_USER;
GRANT "Sums__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sums" TO "Sums__internals";
CREATE FUNCTION "__grizzle__Sums".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__Sums".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__Sums".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sums".handshake() TO "l__Sums__till";
ALTER FUNCTION "__grizzle__Sums".handshake() OWNER TO "Sums__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Sums" FROM "Sums__internals";
REVOKE "Sums__internals" FROM CURRENT_USER;
GRANT "Sums__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sums" TO "Sums__internals";
CREATE FUNCTION "__grizzle__Sums".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__Sums".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
REVOKE ALL ON FUNCTION "__grizzle__Sums".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sums".cache_probe_bump() TO "l__Sums__till";
ALTER FUNCTION "__grizzle__Sums".cache_probe_bump() OWNER TO "Sums__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Sums" FROM "Sums__internals";
REVOKE "Sums__internals" FROM CURRENT_USER;
GRANT "Sums__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sums" TO "Sums__internals";
CREATE FUNCTION "__grizzle__Sums".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__Sums".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
REVOKE ALL ON FUNCTION "__grizzle__Sums".record_plan_verdict(text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sums".record_plan_verdict(text, text, text, text[]) TO "l__Sums__till";
ALTER FUNCTION "__grizzle__Sums".record_plan_verdict(text, text, text, text[]) OWNER TO "Sums__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Sums" FROM "Sums__internals";
REVOKE "Sums__internals" FROM CURRENT_USER;
CREATE FUNCTION "__grizzle__Sums".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY INVOKER AS E'BEGIN\n\tUPDATE "__grizzle__Sums".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sums".transition(text, text) FROM PUBLIC;
CREATE VIEW "__grizzle__Sums".call_gate WITH (security_barrier = true) AS SELECT true FROM "__grizzle__Sums".accepted_contract AS g__0 WHERE false;
GRANT USAGE ON SCHEMA "__grizzle__Sums" TO "l__Sums__till";
GRANT SELECT (n) ON TABLE "__grizzle__Sums".cache_probe TO "l__Sums__till";
GRANT SELECT ON TABLE "__grizzle__Sums".call_gate TO "l__Sums__till";
CREATE SCHEMA "Sums";
CREATE DOMAIN "Sums"."AllowanceTag" AS int2 NOT NULL CONSTRAINT "live__check" CHECK (VALUE = ANY (ARRAY[0, 1]::int2[]));
CREATE DOMAIN "Sums"."ExtendedTimeTag" AS int2 NOT NULL CONSTRAINT "live__check" CHECK (VALUE = ANY (ARRAY[0, 1, 2, 3]::int2[]));
CREATE DOMAIN "Sums"."ValidityTag" AS int2 NOT NULL CONSTRAINT "live__check" CHECK (VALUE = ANY (ARRAY[0, 1]::int2[]));
CREATE DOMAIN "Sums"."Minutes" AS int8 NOT NULL CONSTRAINT "natural__check" CHECK (VALUE >= 0);
CREATE TYPE "__grizzle__Sums".t__okawcrowt67mfir3l2e73h6bt5lu2636u4yl5xk2c6a6ueqi3a3a AS (c__0 int8);
CREATE TYPE "__grizzle__Sums".t__n5hemwbd2vjvgq27kwnb637msyzthtffvisubzgn6miygpjka2tq AS (c__0 int8);
CREATE TYPE "__grizzle__Sums".t__l4kwi7leax2letvpdvvrdzuf62cjibsl7xktvun54jiy7oiktu5a AS (c__0 "Sums"."ExtendedTimeTag", c__1 "__grizzle__Sums".t__okawcrowt67mfir3l2e73h6bt5lu2636u4yl5xk2c6a6ueqi3a3a[], c__2 "__grizzle__Sums".t__n5hemwbd2vjvgq27kwnb637msyzthtffvisubzgn6miygpjka2tq[]);
CREATE DOMAIN "Sums"."ExtendedTime" AS "__grizzle__Sums".t__l4kwi7leax2letvpdvvrdzuf62cjibsl7xktvun54jiy7oiktu5a NOT NULL CONSTRAINT "arms__check" CHECK (pg_catalog.num_nulls((VALUE).c__1, (VALUE).c__2) = 0 AND CASE (VALUE).c__0 WHEN 0::"Sums"."ExtendedTimeTag" THEN pg_catalog.cardinality((VALUE).c__1) = 1 AND pg_catalog.num_nulls((((VALUE).c__1)[1]).c__0) = 0 AND (((VALUE).c__1)[1]).c__0 >= 0 AND (VALUE).c__2 = '{}'::"__grizzle__Sums".t__n5hemwbd2vjvgq27kwnb637msyzthtffvisubzgn6miygpjka2tq[] WHEN 1::"Sums"."ExtendedTimeTag" THEN true AND (VALUE).c__1 = '{}'::"__grizzle__Sums".t__okawcrowt67mfir3l2e73h6bt5lu2636u4yl5xk2c6a6ueqi3a3a[] AND (VALUE).c__2 = '{}'::"__grizzle__Sums".t__n5hemwbd2vjvgq27kwnb637msyzthtffvisubzgn6miygpjka2tq[] WHEN 2::"Sums"."ExtendedTimeTag" THEN pg_catalog.cardinality((VALUE).c__2) = 1 AND pg_catalog.num_nulls((((VALUE).c__2)[1]).c__0) = 0 AND (VALUE).c__1 = '{}'::"__grizzle__Sums".t__okawcrowt67mfir3l2e73h6bt5lu2636u4yl5xk2c6a6ueqi3a3a[] WHEN 3::"Sums"."ExtendedTimeTag" THEN true AND (VALUE).c__1 = '{}'::"__grizzle__Sums".t__okawcrowt67mfir3l2e73h6bt5lu2636u4yl5xk2c6a6ueqi3a3a[] AND (VALUE).c__2 = '{}'::"__grizzle__Sums".t__n5hemwbd2vjvgq27kwnb637msyzthtffvisubzgn6miygpjka2tq[] ELSE false END);
CREATE TYPE "__grizzle__Sums".t__jilb6rf53usnosqffr4ayiflf4mbtvlki2if76mq7capec76kgya AS (c__0 text, c__1 "Sums"."ExtendedTime");
CREATE TYPE "__grizzle__Sums".t__7nkzorj6l7jvgc3l7za2h7frlc7xlvmcqyjhm33i7z2r3sidsmza AS (c__0 "Sums"."AllowanceTag", c__1 "__grizzle__Sums".t__jilb6rf53usnosqffr4ayiflf4mbtvlki2if76mq7capec76kgya[]);
CREATE DOMAIN "Sums"."Allowance" AS "__grizzle__Sums".t__7nkzorj6l7jvgc3l7za2h7frlc7xlvmcqyjhm33i7z2r3sidsmza NOT NULL CONSTRAINT "arms__check" CHECK (pg_catalog.num_nulls((VALUE).c__1) = 0 AND CASE (VALUE).c__0 WHEN 0::"Sums"."AllowanceTag" THEN pg_catalog.cardinality((VALUE).c__1) = 1 AND pg_catalog.num_nulls((((VALUE).c__1)[1]).c__0, (((VALUE).c__1)[1]).c__1) = 0 AND pg_catalog.octet_length((((VALUE).c__1)[1]).c__0) <= 20 AND (((VALUE).c__1)[1]).c__0 IS NFC NORMALIZED WHEN 1::"Sums"."AllowanceTag" THEN true AND (VALUE).c__1 = '{}'::"__grizzle__Sums".t__jilb6rf53usnosqffr4ayiflf4mbtvlki2if76mq7capec76kgya[] ELSE false END);
CREATE TYPE "__grizzle__Sums".t__dj6k3g4arsq46odlfxmeahc3hzlsxrretzwzvl75jyp7nqgo2q4a AS (c__0 int8, c__1 text);
CREATE TYPE "__grizzle__Sums".t__n6yd2p67asfgkmqugdluczy6jzpcj7ucplhc3k3tvybxjzsa2cxq AS (c__0 "Sums"."ValidityTag", c__1 "__grizzle__Sums".t__dj6k3g4arsq46odlfxmeahc3hzlsxrretzwzvl75jyp7nqgo2q4a[]);
CREATE DOMAIN "Sums"."Validity" AS "__grizzle__Sums".t__n6yd2p67asfgkmqugdluczy6jzpcj7ucplhc3k3tvybxjzsa2cxq NOT NULL CONSTRAINT "arms__check" CHECK (pg_catalog.num_nulls((VALUE).c__1) = 0 AND CASE (VALUE).c__0 WHEN 0::"Sums"."ValidityTag" THEN pg_catalog.cardinality((VALUE).c__1) = 1 AND pg_catalog.num_nulls((((VALUE).c__1)[1]).c__0, (((VALUE).c__1)[1]).c__1) = 0 AND (((VALUE).c__1)[1]).c__0 >= 0 AND pg_catalog.octet_length((((VALUE).c__1)[1]).c__1) <= 40 AND (((VALUE).c__1)[1]).c__1 IS NFC NORMALIZED AND (((VALUE).c__1)[1]).c__0 < 100::int8 WHEN 1::"Sums"."ValidityTag" THEN true AND (VALUE).c__1 = '{}'::"__grizzle__Sums".t__dj6k3g4arsq46odlfxmeahc3hzlsxrretzwzvl75jyp7nqgo2q4a[] ELSE false END);
CREATE TABLE "Sums"."Grant" ("allowance" "Sums"."Allowance" CONSTRAINT "allowance__not_null" NOT NULL, "person" text CONSTRAINT "person__not_null" NOT NULL, CONSTRAINT "Grant__pkey" PRIMARY KEY ("person"), CONSTRAINT "person__bytes__check" CHECK (pg_catalog.octet_length("person") <= 32), CONSTRAINT "person__nfc__check" CHECK ("person" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "Sums"."Person" ("extendedTime" "Sums"."ExtendedTime" CONSTRAINT "extendedTime__not_null" NOT NULL, "person" text CONSTRAINT "person__not_null" NOT NULL, "validity" "Sums"."Validity" CONSTRAINT "validity__not_null" NOT NULL, CONSTRAINT "Person__pkey" PRIMARY KEY ("person"), CONSTRAINT "person__bytes__check" CHECK (pg_catalog.octet_length("person") <= 32), CONSTRAINT "person__nfc__check" CHECK ("person" IS NFC NORMALIZED)) USING heap;
ALTER TABLE "Sums"."Grant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Sums"."Person" ENABLE ROW LEVEL SECURITY;
GRANT SELECT ("allowance") ON TABLE "Sums"."Grant" TO "r__Sums__clerk";
GRANT SELECT ("person") ON TABLE "Sums"."Grant" TO "r__Sums__clerk";
CREATE POLICY "clerk__select__policy" ON "Sums"."Grant" AS PERMISSIVE FOR SELECT TO "r__Sums__clerk" USING (true);
GRANT SELECT ("allowance") ON TABLE "Sums"."Grant" TO "w__Sums__clerk";
GRANT SELECT ("person") ON TABLE "Sums"."Grant" TO "w__Sums__clerk";
CREATE POLICY "clerk__writer_select__policy" ON "Sums"."Grant" AS PERMISSIVE FOR SELECT TO "w__Sums__clerk" USING (true);
GRANT INSERT ("allowance") ON TABLE "Sums"."Grant" TO "w__Sums__clerk";
GRANT INSERT ("person") ON TABLE "Sums"."Grant" TO "w__Sums__clerk";
CREATE POLICY "clerk__insert__policy" ON "Sums"."Grant" AS PERMISSIVE FOR INSERT TO "w__Sums__clerk" WITH CHECK (true);
GRANT SELECT ("person") ON TABLE "Sums"."Person" TO "r__Sums__clerk";
GRANT SELECT ("validity") ON TABLE "Sums"."Person" TO "r__Sums__clerk";
GRANT SELECT ("extendedTime") ON TABLE "Sums"."Person" TO "r__Sums__clerk";
CREATE POLICY "clerk__select__policy" ON "Sums"."Person" AS PERMISSIVE FOR SELECT TO "r__Sums__clerk" USING (true);
GRANT SELECT ("extendedTime") ON TABLE "Sums"."Person" TO "w__Sums__clerk";
GRANT SELECT ("person") ON TABLE "Sums"."Person" TO "w__Sums__clerk";
GRANT SELECT ("validity") ON TABLE "Sums"."Person" TO "w__Sums__clerk";
CREATE POLICY "clerk__writer_select__policy" ON "Sums"."Person" AS PERMISSIVE FOR SELECT TO "w__Sums__clerk" USING (true);
GRANT INSERT ("extendedTime") ON TABLE "Sums"."Person" TO "w__Sums__clerk";
GRANT INSERT ("person") ON TABLE "Sums"."Person" TO "w__Sums__clerk";
GRANT INSERT ("validity") ON TABLE "Sums"."Person" TO "w__Sums__clerk";
CREATE POLICY "clerk__insert__policy" ON "Sums"."Person" AS PERMISSIVE FOR INSERT TO "w__Sums__clerk" WITH CHECK (true);
GRANT USAGE ON SCHEMA "Sums" TO "r__Sums__clerk";
GRANT USAGE ON SCHEMA "Sums" TO "w__Sums__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-1/compiler/lower/test/golden/sums/sums.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE TYPE "__grizzle__Sums".t__4swvdaoh5zh23mum6qoedz7sarq7l6yp2s4oipxrysouxcx6qaoq AS ("allowance" "Sums"."Allowance", "person" text);
CREATE TYPE "__grizzle__Sums".t__2zro2ejxxghpiwkekzauqfiqg7suvyvs6ynxh33j5fgdvqtg6g2a AS ("extendedTime" "Sums"."ExtendedTime", "person" text, "validity" "Sums"."Validity");
GRANT USAGE ON SCHEMA "__grizzle__Sums" TO "r__Sums__clerk";
GRANT "w__Sums__clerk" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sums" TO "w__Sums__clerk";
CREATE FUNCTION "__grizzle__Sums".w__sli4smlwu5g76crrrmyoxuz2lsfnkf73f74qrmpjyjcyapx23ooa(p__1 "__grizzle__Sums".t__4swvdaoh5zh23mum6qoedz7sarq7l6yp2s4oipxrysouxcx6qaoq[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Sums"."Grant" AS g__1 ("allowance", "person") SELECT * FROM (SELECT g__0."allowance" AS "allowance", g__0."person" AS "person" FROM unnest($1) AS g__0("allowance", "person") ORDER BY g__0."person" OFFSET 0) AS q__2 ON CONFLICT ("person") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sums"."Grant__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."person")::text ORDER BY ROW(__v."person")::text), ''{}'') INTO __keys FROM (SELECT g__0."person" AS "person" FROM unnest($1) AS g__0("allowance", "person") JOIN "Sums"."Grant" AS g__1 ON g__1."person" = g__0."person" AND g__1."allowance" <> g__0."allowance" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Grant__pkey'', MESSAGE = E''Grant__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sums".w__sli4smlwu5g76crrrmyoxuz2lsfnkf73f74qrmpjyjcyapx23ooa("__grizzle__Sums".t__4swvdaoh5zh23mum6qoedz7sarq7l6yp2s4oipxrysouxcx6qaoq[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sums".w__sli4smlwu5g76crrrmyoxuz2lsfnkf73f74qrmpjyjcyapx23ooa("__grizzle__Sums".t__4swvdaoh5zh23mum6qoedz7sarq7l6yp2s4oipxrysouxcx6qaoq[]) TO "r__Sums__clerk";
ALTER FUNCTION "__grizzle__Sums".w__sli4smlwu5g76crrrmyoxuz2lsfnkf73f74qrmpjyjcyapx23ooa("__grizzle__Sums".t__4swvdaoh5zh23mum6qoedz7sarq7l6yp2s4oipxrysouxcx6qaoq[]) OWNER TO "w__Sums__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
GRANT USAGE ON SCHEMA "__grizzle__Sums" TO "r__Sums__clerk";
GRANT "w__Sums__clerk" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sums" TO "w__Sums__clerk";
CREATE FUNCTION "__grizzle__Sums".w__hiuhybs2vc44bakcxvv3w5yth4jkjspw74ltvozy52nrplh5qpjq(p__1 "Sums"."Allowance"[], p__2 text[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Sums"."Grant" AS g__1 ("allowance", "person") SELECT * FROM (SELECT g__0."allowance" AS "allowance", g__0."person" AS "person" FROM (SELECT g__0."allowance"::"Sums"."Allowance" AS "allowance", g__0."person" AS "person" FROM unnest($1::text[], $2) AS g__0("allowance", "person") OFFSET 0) AS g__0 ORDER BY g__0."person" OFFSET 0) AS q__2 ON CONFLICT ("person") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sums"."Grant__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."person")::text ORDER BY ROW(__v."person")::text), ''{}'') INTO __keys FROM (SELECT g__0."person" AS "person" FROM (SELECT g__0."allowance"::"Sums"."Allowance" AS "allowance", g__0."person" AS "person" FROM unnest($1::text[], $2) AS g__0("allowance", "person") OFFSET 0) AS g__0 JOIN "Sums"."Grant" AS g__1 ON g__1."person" = g__0."person" AND g__1."allowance" <> g__0."allowance" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Grant__pkey'', MESSAGE = E''Grant__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sums".w__hiuhybs2vc44bakcxvv3w5yth4jkjspw74ltvozy52nrplh5qpjq("Sums"."Allowance"[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sums".w__hiuhybs2vc44bakcxvv3w5yth4jkjspw74ltvozy52nrplh5qpjq("Sums"."Allowance"[], text[]) TO "r__Sums__clerk";
ALTER FUNCTION "__grizzle__Sums".w__hiuhybs2vc44bakcxvv3w5yth4jkjspw74ltvozy52nrplh5qpjq("Sums"."Allowance"[], text[]) OWNER TO "w__Sums__clerk";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CREATE TYPE "__grizzle__Sums".t__4swvdaoh5zh23mum6qoedz7sarq7l6yp2s4oipxrysouxcx6qaoq AS ("allowance" "Sums"."Allowance", "person" text);
CREATE TYPE "__grizzle__Sums".t__2zro2ejxxghpiwkekzauqfiqg7suvyvs6ynxh33j5fgdvqtg6g2a AS ("extendedTime" "Sums"."ExtendedTime", "person" text, "validity" "Sums"."Validity");
GRANT USAGE ON SCHEMA "__grizzle__Sums" TO "r__Sums__clerk";
GRANT "w__Sums__clerk" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sums" TO "w__Sums__clerk";
CREATE FUNCTION "__grizzle__Sums".w__sli4smlwu5g76crrrmyoxuz2lsfnkf73f74qrmpjyjcyapx23ooa(p__1 "__grizzle__Sums".t__4swvdaoh5zh23mum6qoedz7sarq7l6yp2s4oipxrysouxcx6qaoq[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Sums"."Grant" AS g__1 ("allowance", "person") SELECT * FROM (SELECT g__0."allowance" AS "allowance", g__0."person" AS "person" FROM unnest($1) AS g__0("allowance", "person") ORDER BY g__0."person" OFFSET 0) AS q__2 ON CONFLICT ("person") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sums"."Grant__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."person")::text ORDER BY ROW(__v."person")::text), ''{}'') INTO __keys FROM (SELECT g__0."person" AS "person" FROM unnest($1) AS g__0("allowance", "person") JOIN "Sums"."Grant" AS g__1 ON g__1."person" = g__0."person" AND g__1."allowance" <> g__0."allowance" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Grant__pkey'', MESSAGE = E''Grant__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sums".w__sli4smlwu5g76crrrmyoxuz2lsfnkf73f74qrmpjyjcyapx23ooa("__grizzle__Sums".t__4swvdaoh5zh23mum6qoedz7sarq7l6yp2s4oipxrysouxcx6qaoq[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sums".w__sli4smlwu5g76crrrmyoxuz2lsfnkf73f74qrmpjyjcyapx23ooa("__grizzle__Sums".t__4swvdaoh5zh23mum6qoedz7sarq7l6yp2s4oipxrysouxcx6qaoq[]) TO "r__Sums__clerk";
ALTER FUNCTION "__grizzle__Sums".w__sli4smlwu5g76crrrmyoxuz2lsfnkf73f74qrmpjyjcyapx23ooa("__grizzle__Sums".t__4swvdaoh5zh23mum6qoedz7sarq7l6yp2s4oipxrysouxcx6qaoq[]) OWNER TO "w__Sums__clerk";
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/sums/sums.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Sums" FROM "w__Sums__clerk";
REVOKE "w__Sums__clerk" FROM CURRENT_USER;
GRANT "w__Sums__clerk" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Sums" TO "w__Sums__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-1/compiler/lower/test/golden/sums/sums.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/sums/sums.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Sums".w__yu6ya5zeo43qwrp6rotfq7t3gzfipslrzmg35espy52c7lxtg64q(p__1 "__grizzle__Sums".t__2zro2ejxxghpiwkekzauqfiqg7suvyvs6ynxh33j5fgdvqtg6g2a[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Sums"."Person" AS g__1 ("extendedTime", "person", "validity") SELECT * FROM (SELECT g__0."extendedTime" AS "extendedTime", g__0."person" AS "person", g__0."validity" AS "validity" FROM unnest($1) AS g__0("extendedTime", "person", "validity") ORDER BY g__0."person" OFFSET 0) AS q__2 ON CONFLICT ("person") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sums"."Person__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."person")::text ORDER BY ROW(__v."person")::text), ''{}'') INTO __keys FROM (SELECT g__0."person" AS "person" FROM unnest($1) AS g__0("extendedTime", "person", "validity") JOIN "Sums"."Person" AS g__1 ON g__1."person" = g__0."person" AND (g__1."extendedTime" <> g__0."extendedTime" OR g__1."validity" <> g__0."validity") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Person__pkey'', MESSAGE = E''Person__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sums".w__yu6ya5zeo43qwrp6rotfq7t3gzfipslrzmg35espy52c7lxtg64q("__grizzle__Sums".t__2zro2ejxxghpiwkekzauqfiqg7suvyvs6ynxh33j5fgdvqtg6g2a[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sums".w__yu6ya5zeo43qwrp6rotfq7t3gzfipslrzmg35espy52c7lxtg64q("__grizzle__Sums".t__2zro2ejxxghpiwkekzauqfiqg7suvyvs6ynxh33j5fgdvqtg6g2a[]) TO "r__Sums__clerk";
ALTER FUNCTION "__grizzle__Sums".w__yu6ya5zeo43qwrp6rotfq7t3gzfipslrzmg35espy52c7lxtg64q("__grizzle__Sums".t__2zro2ejxxghpiwkekzauqfiqg7suvyvs6ynxh33j5fgdvqtg6g2a[]) OWNER TO "w__Sums__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-1/compiler/lower/test/golden/sums/sums.ddl.sql
=======
CREATE FUNCTION "__grizzle__Sums".w__ozvravwzbjhcak2hxjc5nflloam3nngcxpkgdgugw6d3zqmasesa(p__1 "Sums"."ExtendedTime"[], p__2 text[], p__3 "Sums"."Validity"[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__3), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__3) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__3) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Sums"."Person" AS g__1 ("extendedTime", "person", "validity") SELECT * FROM (SELECT g__0."extendedTime" AS "extendedTime", g__0."person" AS "person", g__0."validity" AS "validity" FROM (SELECT g__0."extendedTime"::"Sums"."ExtendedTime" AS "extendedTime", g__0."person" AS "person", g__0."validity"::"Sums"."Validity" AS "validity" FROM unnest($1::text[], $2, $3::text[]) AS g__0("extendedTime", "person", "validity") OFFSET 0) AS g__0 ORDER BY g__0."person" OFFSET 0) AS q__2 ON CONFLICT ("person") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Sums"."Person__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."person")::text ORDER BY ROW(__v."person")::text), ''{}'') INTO __keys FROM (SELECT g__0."person" AS "person" FROM (SELECT g__0."extendedTime"::"Sums"."ExtendedTime" AS "extendedTime", g__0."person" AS "person", g__0."validity"::"Sums"."Validity" AS "validity" FROM unnest($1::text[], $2, $3::text[]) AS g__0("extendedTime", "person", "validity") OFFSET 0) AS g__0 JOIN "Sums"."Person" AS g__1 ON g__1."person" = g__0."person" AND (g__1."extendedTime" <> g__0."extendedTime" OR g__1."validity" <> g__0."validity") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Person__pkey'', MESSAGE = E''Person__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Sums".w__ozvravwzbjhcak2hxjc5nflloam3nngcxpkgdgugw6d3zqmasesa("Sums"."ExtendedTime"[], text[], "Sums"."Validity"[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Sums".w__ozvravwzbjhcak2hxjc5nflloam3nngcxpkgdgugw6d3zqmasesa("Sums"."ExtendedTime"[], text[], "Sums"."Validity"[]) TO "r__Sums__clerk";
ALTER FUNCTION "__grizzle__Sums".w__ozvravwzbjhcak2hxjc5nflloam3nngcxpkgdgugw6d3zqmasesa("Sums"."ExtendedTime"[], text[], "Sums"."Validity"[]) OWNER TO "w__Sums__clerk";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/sums/sums.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Sums" FROM "w__Sums__clerk";
REVOKE "w__Sums__clerk" FROM CURRENT_USER;
