CREATE ROLE "r__Shop__clerk" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__Shop__clerk" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "l__Shop__till" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 10;
ALTER ROLE "l__Shop__till" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__Shop__till" SET TimeZone = 'UTC';
ALTER ROLE "l__Shop__till" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__Shop__till" SET IntervalStyle = 'postgres';
ALTER ROLE "l__Shop__till" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__Shop__till''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__Shop__till'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
GRANT "r__Shop__clerk" TO "l__Shop__till" WITH INHERIT FALSE, SET TRUE;
CREATE SCHEMA "__grizzle__Shop";
CREATE ROLE "Shop__internals" NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA "__grizzle__Shop" TO "Shop__internals";
CREATE TABLE "__grizzle__Shop".contract (id bytea CONSTRAINT id__not_null NOT NULL, CONSTRAINT contract__pkey PRIMARY KEY (id), CONSTRAINT contract__id__check CHECK (pg_catalog.octet_length(id) = 32)) USING heap;
CREATE TABLE "__grizzle__Shop".contract_member (contract bytea CONSTRAINT contract__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT contract_member__pkey PRIMARY KEY (contract, login), CONSTRAINT contract_member__member__check CHECK (pg_catalog.octet_length(member) = 32)) USING heap;
CREATE TABLE "__grizzle__Shop".generation (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT generation__pkey PRIMARY KEY (ordinal), CONSTRAINT generation__folder__key UNIQUE (folder), CONSTRAINT generation__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Shop".migration_history (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, file text CONSTRAINT file__not_null NOT NULL, digest bytea CONSTRAINT digest__not_null NOT NULL, CONSTRAINT migration_history__pkey PRIMARY KEY (ordinal), CONSTRAINT migration_history__folder__file__key UNIQUE (folder, file), CONSTRAINT migration_history__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Shop".installation (id bool CONSTRAINT id__not_null NOT NULL, state text CONSTRAINT state__not_null NOT NULL, advice_mode text CONSTRAINT advice_mode__not_null NOT NULL, CONSTRAINT installation__pkey PRIMARY KEY (id), CONSTRAINT installation__id__check CHECK (id), CONSTRAINT installation__state__check CHECK (state IN (E'ready', E'migrating')), CONSTRAINT installation__advice_mode__check CHECK (advice_mode IN (E'Off', E'On'))) USING heap;
CREATE TABLE "__grizzle__Shop".accepted_contract (contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT accepted_contract__pkey PRIMARY KEY (contract)) USING heap;
CREATE TABLE "__grizzle__Shop".binding_lease (deployment text CONSTRAINT deployment__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT binding_lease__pkey PRIMARY KEY (deployment, login, member)) USING heap;
CREATE TABLE "__grizzle__Shop".plan_verdict (mode text CONSTRAINT mode__not_null NOT NULL, statement text CONSTRAINT statement__not_null NOT NULL, verdict text CONSTRAINT verdict__not_null NOT NULL, notes text[] CONSTRAINT notes__not_null NOT NULL, CONSTRAINT plan_verdict__pkey PRIMARY KEY (mode, statement)) USING heap;
CREATE TABLE "__grizzle__Shop".cache_probe (id bool CONSTRAINT id__not_null NOT NULL, n int8 CONSTRAINT n__not_null NOT NULL, CONSTRAINT cache_probe__pkey PRIMARY KEY (id), CONSTRAINT cache_probe__id__check CHECK (id)) USING heap;
ALTER TABLE "__grizzle__Shop".contract_member ADD CONSTRAINT contract_member__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Shop".contract (id);
ALTER TABLE "__grizzle__Shop".generation ADD CONSTRAINT generation__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Shop".contract (id);
ALTER TABLE "__grizzle__Shop".migration_history ADD CONSTRAINT migration_history__folder__fkey FOREIGN KEY (folder) REFERENCES "__grizzle__Shop".generation (folder);
ALTER TABLE "__grizzle__Shop".accepted_contract ADD CONSTRAINT accepted_contract__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Shop".contract (id);
GRANT SELECT (state) ON TABLE "__grizzle__Shop".installation TO "Shop__internals";
GRANT SELECT (advice_mode) ON TABLE "__grizzle__Shop".installation TO "Shop__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Shop".accepted_contract TO "Shop__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Shop".contract_member TO "Shop__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Shop".contract_member TO "Shop__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Shop".contract_member TO "Shop__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__Shop".generation TO "Shop__internals";
GRANT SELECT (deployment) ON TABLE "__grizzle__Shop".binding_lease TO "Shop__internals";
GRANT SELECT (login) ON TABLE "__grizzle__Shop".binding_lease TO "Shop__internals";
GRANT SELECT (member) ON TABLE "__grizzle__Shop".binding_lease TO "Shop__internals";
GRANT INSERT (deployment) ON TABLE "__grizzle__Shop".binding_lease TO "Shop__internals";
GRANT INSERT (login) ON TABLE "__grizzle__Shop".binding_lease TO "Shop__internals";
GRANT INSERT (member) ON TABLE "__grizzle__Shop".binding_lease TO "Shop__internals";
GRANT SELECT (n) ON TABLE "__grizzle__Shop".cache_probe TO "Shop__internals";
GRANT UPDATE (n) ON TABLE "__grizzle__Shop".cache_probe TO "Shop__internals";
GRANT SELECT (mode) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT SELECT (statement) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT SELECT (verdict) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT SELECT (notes) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT INSERT (mode) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT INSERT (statement) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT INSERT (verdict) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT INSERT (notes) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT UPDATE (verdict) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT UPDATE (notes) ON TABLE "__grizzle__Shop".plan_verdict TO "Shop__internals";
GRANT "Shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Shop".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Shop".accepted_contract AS g__1, "__grizzle__Shop".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".fence(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".fence(bytea) TO "l__Shop__till";
ALTER FUNCTION "__grizzle__Shop".fence(bytea) OWNER TO "Shop__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Shop" FROM "Shop__internals";
REVOKE "Shop__internals" FROM CURRENT_USER;
GRANT "Shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__Shop".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__Shop".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__Shop".accepted_contract AS g__1, "__grizzle__Shop".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".lease_binding(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".lease_binding(text, bytea) TO "l__Shop__till";
ALTER FUNCTION "__grizzle__Shop".lease_binding(text, bytea) OWNER TO "Shop__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Shop" FROM "Shop__internals";
REVOKE "Shop__internals" FROM CURRENT_USER;
GRANT "Shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN g__3.c__0 THEN E''Behind'' WHEN g__4.c__0 THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__Shop".installation AS g__0, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Shop".accepted_contract AS g__1, "__grizzle__Shop".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__3, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__Shop".generation AS g__1, "__grizzle__Shop".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__4';
REVOKE ALL ON FUNCTION "__grizzle__Shop".diagnose(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".diagnose(bytea) TO "l__Shop__till";
ALTER FUNCTION "__grizzle__Shop".diagnose(bytea) OWNER TO "Shop__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Shop" FROM "Shop__internals";
REVOKE "Shop__internals" FROM CURRENT_USER;
GRANT "Shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__Shop".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__Shop".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".handshake() TO "l__Shop__till";
ALTER FUNCTION "__grizzle__Shop".handshake() OWNER TO "Shop__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Shop" FROM "Shop__internals";
REVOKE "Shop__internals" FROM CURRENT_USER;
GRANT "Shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__Shop".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
REVOKE ALL ON FUNCTION "__grizzle__Shop".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".cache_probe_bump() TO "l__Shop__till";
ALTER FUNCTION "__grizzle__Shop".cache_probe_bump() OWNER TO "Shop__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Shop" FROM "Shop__internals";
REVOKE "Shop__internals" FROM CURRENT_USER;
GRANT "Shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__Shop".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
REVOKE ALL ON FUNCTION "__grizzle__Shop".record_plan_verdict(text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".record_plan_verdict(text, text, text, text[]) TO "l__Shop__till";
ALTER FUNCTION "__grizzle__Shop".record_plan_verdict(text, text, text, text[]) OWNER TO "Shop__internals";
REVOKE CREATE ON SCHEMA "__grizzle__Shop" FROM "Shop__internals";
REVOKE "Shop__internals" FROM CURRENT_USER;
CREATE FUNCTION "__grizzle__Shop".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY INVOKER AS E'BEGIN\n\tUPDATE "__grizzle__Shop".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".transition(text, text) FROM PUBLIC;
CREATE VIEW "__grizzle__Shop".call_gate WITH (security_barrier = true) AS SELECT true FROM "__grizzle__Shop".accepted_contract AS g__0 WHERE false;
GRANT USAGE ON SCHEMA "__grizzle__Shop" TO "l__Shop__till";
GRANT SELECT (n) ON TABLE "__grizzle__Shop".cache_probe TO "l__Shop__till";
GRANT SELECT ON TABLE "__grizzle__Shop".call_gate TO "l__Shop__till";
CREATE SCHEMA "Shop";
CREATE DOMAIN "Shop"."Sku" AS text NOT NULL CONSTRAINT "bytes__check" CHECK (pg_catalog.octet_length(VALUE) <= 32) CONSTRAINT "nfc__check" CHECK (VALUE IS NFC NORMALIZED);
CREATE TABLE "Shop"."Review" ("at" timestamptz CONSTRAINT "at__not_null" NOT NULL, "author" text CONSTRAINT "author__not_null" NOT NULL, "body" text CONSTRAINT "body__not_null" NOT NULL, "productName" text CONSTRAINT "productName__not_null" NOT NULL, "sku" text CONSTRAINT "sku__not_null" NOT NULL, CONSTRAINT "Review__pkey" PRIMARY KEY ("sku", "author"), CONSTRAINT "author__bytes__check" CHECK (pg_catalog.octet_length("author") <= 64), CONSTRAINT "author__nfc__check" CHECK ("author" IS NFC NORMALIZED), CONSTRAINT "body__bytes__check" CHECK (pg_catalog.octet_length("body") <= 400), CONSTRAINT "body__nfc__check" CHECK ("body" IS NFC NORMALIZED), CONSTRAINT "productName__bytes__check" CHECK (pg_catalog.octet_length("productName") <= 120), CONSTRAINT "productName__nfc__check" CHECK ("productName" IS NFC NORMALIZED), CONSTRAINT "sku__bytes__check" CHECK (pg_catalog.octet_length("sku") <= 32), CONSTRAINT "sku__nfc__check" CHECK ("sku" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "Shop"."Fan" ("author" text CONSTRAINT "author__not_null" NOT NULL, "club" text CONSTRAINT "club__not_null" NOT NULL, CONSTRAINT "Fan__pkey" PRIMARY KEY ("club", "author"), CONSTRAINT "author__bytes__check" CHECK (pg_catalog.octet_length("author") <= 64), CONSTRAINT "author__nfc__check" CHECK ("author" IS NFC NORMALIZED), CONSTRAINT "club__bytes__check" CHECK (pg_catalog.octet_length("club") <= 32), CONSTRAINT "club__nfc__check" CHECK ("club" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "Shop"."Mention" ("author" text CONSTRAINT "author__not_null" NOT NULL, "sku" text CONSTRAINT "sku__not_null" NOT NULL, CONSTRAINT "Mention__pkey" PRIMARY KEY ("sku", "author"), CONSTRAINT "author__bytes__check" CHECK (pg_catalog.octet_length("author") <= 64), CONSTRAINT "author__nfc__check" CHECK ("author" IS NFC NORMALIZED), CONSTRAINT "sku__bytes__check" CHECK (pg_catalog.octet_length("sku") <= 32), CONSTRAINT "sku__nfc__check" CHECK ("sku" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "Shop"."Product" ("name" text CONSTRAINT "name__not_null" NOT NULL, "sku" text CONSTRAINT "sku__not_null" NOT NULL, CONSTRAINT "Product__pkey" PRIMARY KEY ("sku"), CONSTRAINT "Product__reviewedProduct__key" UNIQUE ("sku", "name"), CONSTRAINT "name__bytes__check" CHECK (pg_catalog.octet_length("name") <= 120), CONSTRAINT "name__nfc__check" CHECK ("name" IS NFC NORMALIZED), CONSTRAINT "sku__bytes__check" CHECK (pg_catalog.octet_length("sku") <= 32), CONSTRAINT "sku__nfc__check" CHECK ("sku" IS NFC NORMALIZED)) USING heap;
ALTER TABLE "Shop"."Review" ADD CONSTRAINT "reviewedProduct" FOREIGN KEY ("sku", "productName") REFERENCES "Shop"."Product" ("sku", "name");
CREATE INDEX "Review__author__idx" ON "Shop"."Review" USING btree ("author");
ALTER TABLE "Shop"."Fan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Shop"."Mention" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Shop"."Product" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Shop"."Review" ENABLE ROW LEVEL SECURITY;
GRANT SELECT ("author") ON TABLE "Shop"."Fan" TO "w__Shop__clerk";
GRANT SELECT ("club") ON TABLE "Shop"."Fan" TO "w__Shop__clerk";
CREATE POLICY "clerk__writer_select__policy" ON "Shop"."Fan" AS PERMISSIVE FOR SELECT TO "w__Shop__clerk" USING (true);
GRANT INSERT ("author") ON TABLE "Shop"."Fan" TO "w__Shop__clerk";
GRANT INSERT ("club") ON TABLE "Shop"."Fan" TO "w__Shop__clerk";
CREATE POLICY "clerk__insert__policy" ON "Shop"."Fan" AS PERMISSIVE FOR INSERT TO "w__Shop__clerk" WITH CHECK (true);
GRANT SELECT ("author") ON TABLE "Shop"."Mention" TO "w__Shop__clerk";
GRANT SELECT ("sku") ON TABLE "Shop"."Mention" TO "w__Shop__clerk";
CREATE POLICY "clerk__writer_select__policy" ON "Shop"."Mention" AS PERMISSIVE FOR SELECT TO "w__Shop__clerk" USING (true);
GRANT INSERT ("author") ON TABLE "Shop"."Mention" TO "w__Shop__clerk";
GRANT INSERT ("sku") ON TABLE "Shop"."Mention" TO "w__Shop__clerk";
CREATE POLICY "clerk__insert__policy" ON "Shop"."Mention" AS PERMISSIVE FOR INSERT TO "w__Shop__clerk" WITH CHECK (true);
GRANT SELECT ("name") ON TABLE "Shop"."Product" TO "r__Shop__clerk";
GRANT SELECT ("sku") ON TABLE "Shop"."Product" TO "r__Shop__clerk";
CREATE POLICY "clerk__select__policy" ON "Shop"."Product" AS PERMISSIVE FOR SELECT TO "r__Shop__clerk" USING (true);
GRANT SELECT ("name") ON TABLE "Shop"."Product" TO "w__Shop__clerk";
GRANT SELECT ("sku") ON TABLE "Shop"."Product" TO "w__Shop__clerk";
CREATE POLICY "clerk__writer_select__policy" ON "Shop"."Product" AS PERMISSIVE FOR SELECT TO "w__Shop__clerk" USING (true);
GRANT INSERT ("name") ON TABLE "Shop"."Product" TO "w__Shop__clerk";
GRANT INSERT ("sku") ON TABLE "Shop"."Product" TO "w__Shop__clerk";
CREATE POLICY "clerk__insert__policy" ON "Shop"."Product" AS PERMISSIVE FOR INSERT TO "w__Shop__clerk" WITH CHECK (true);
GRANT SELECT ("author") ON TABLE "Shop"."Review" TO "r__Shop__clerk";
GRANT SELECT ("body") ON TABLE "Shop"."Review" TO "r__Shop__clerk";
GRANT SELECT ("sku") ON TABLE "Shop"."Review" TO "r__Shop__clerk";
CREATE POLICY "clerk__select__policy" ON "Shop"."Review" AS PERMISSIVE FOR SELECT TO "r__Shop__clerk" USING (true);
GRANT SELECT ("author") ON TABLE "Shop"."Review" TO "w__Shop__clerk";
GRANT SELECT ("sku") ON TABLE "Shop"."Review" TO "w__Shop__clerk";
GRANT SELECT ("at") ON TABLE "Shop"."Review" TO "w__Shop__clerk";
GRANT SELECT ("body") ON TABLE "Shop"."Review" TO "w__Shop__clerk";
GRANT SELECT ("productName") ON TABLE "Shop"."Review" TO "w__Shop__clerk";
CREATE POLICY "clerk__writer_select__policy" ON "Shop"."Review" AS PERMISSIVE FOR SELECT TO "w__Shop__clerk" USING (true);
GRANT INSERT ("at") ON TABLE "Shop"."Review" TO "w__Shop__clerk";
GRANT INSERT ("author") ON TABLE "Shop"."Review" TO "w__Shop__clerk";
GRANT INSERT ("body") ON TABLE "Shop"."Review" TO "w__Shop__clerk";
GRANT INSERT ("productName") ON TABLE "Shop"."Review" TO "w__Shop__clerk";
GRANT INSERT ("sku") ON TABLE "Shop"."Review" TO "w__Shop__clerk";
CREATE POLICY "clerk__insert__policy" ON "Shop"."Review" AS PERMISSIVE FOR INSERT TO "w__Shop__clerk" WITH CHECK (true);
GRANT USAGE ON SCHEMA "Shop" TO "r__Shop__clerk";
GRANT USAGE ON SCHEMA "Shop" TO "w__Shop__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/parent-derived/shop.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/parent-derived/shop.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE TYPE "__grizzle__Shop".t__typogsp6h42iymmmlaj2sgube3petgcqyhozu2kbrutkx2yvf6dq AS ("author" text, "club" text);
CREATE TYPE "__grizzle__Shop".t__ixp3zeraled5tbcvcb4lj5s3bj5ofkuz5inv5pjviurjvjsx6cxa AS ("author" text, "sku" "Shop"."Sku");
CREATE TYPE "__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka AS ("name" text, "sku" "Shop"."Sku");
CREATE TYPE "__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba AS ("author" text, "body" text, "productName" text, "sku" "Shop"."Sku");
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/parent-derived/shop.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT "Shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".j__dvvy7wbgxuq4zefv7eh5uxv5f2ezx4usuqpzfki7fg3azlwzdbtq(p__1 "__grizzle__Shop".t__typogsp6h42iymmmlaj2sgube3petgcqyhozu2kbrutkx2yvf6dq[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Shop"."Review__author__idx") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."author", __v."club")::text ORDER BY ROW(__v."author", __v."club")::text), ''{}'') INTO __keys FROM (SELECT g__0."author" AS "author", g__0."club" AS "club" FROM unnest($1) AS g__0("author", "club") WHERE NOT EXISTS (SELECT 1 FROM "Shop"."Review" AS g__1 WHERE g__1."author" = g__0."author") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".j__dvvy7wbgxuq4zefv7eh5uxv5f2ezx4usuqpzfki7fg3azlwzdbtq("__grizzle__Shop".t__typogsp6h42iymmmlaj2sgube3petgcqyhozu2kbrutkx2yvf6dq[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".j__dvvy7wbgxuq4zefv7eh5uxv5f2ezx4usuqpzfki7fg3azlwzdbtq("__grizzle__Shop".t__typogsp6h42iymmmlaj2sgube3petgcqyhozu2kbrutkx2yvf6dq[]) TO "w__Shop__clerk";
ALTER FUNCTION "__grizzle__Shop".j__dvvy7wbgxuq4zefv7eh5uxv5f2ezx4usuqpzfki7fg3azlwzdbtq("__grizzle__Shop".t__typogsp6h42iymmmlaj2sgube3petgcqyhozu2kbrutkx2yvf6dq[]) OWNER TO "Shop__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
GRANT "Shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".j__tkvc2varohztxu6dhgccnxfym4ud4genwjegtkk7pnrmfcesvxsa(p__1 text[], p__2 text[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Shop"."Review__author__idx") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."author", __v."club")::text ORDER BY ROW(__v."author", __v."club")::text), ''{}'') INTO __keys FROM (SELECT g__0."author" AS "author", g__0."club" AS "club" FROM unnest($1, $2) AS g__0("author", "club") WHERE NOT EXISTS (SELECT 1 FROM "Shop"."Review" AS g__1 WHERE g__1."author" = g__0."author") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".j__tkvc2varohztxu6dhgccnxfym4ud4genwjegtkk7pnrmfcesvxsa(text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".j__tkvc2varohztxu6dhgccnxfym4ud4genwjegtkk7pnrmfcesvxsa(text[], text[]) TO "w__Shop__clerk";
ALTER FUNCTION "__grizzle__Shop".j__tkvc2varohztxu6dhgccnxfym4ud4genwjegtkk7pnrmfcesvxsa(text[], text[]) OWNER TO "Shop__internals";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
GRANT "Shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "Shop__internals";
CREATE FUNCTION "__grizzle__Shop".j__dvvy7wbgxuq4zefv7eh5uxv5f2ezx4usuqpzfki7fg3azlwzdbtq(p__1 "__grizzle__Shop".t__typogsp6h42iymmmlaj2sgube3petgcqyhozu2kbrutkx2yvf6dq[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Shop"."Review__author__idx") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."author", __v."club")::text ORDER BY ROW(__v."author", __v."club")::text), ''{}'') INTO __keys FROM (SELECT g__0."author" AS "author", g__0."club" AS "club" FROM unnest($1) AS g__0("author", "club") WHERE NOT EXISTS (SELECT 1 FROM "Shop"."Review" AS g__1 WHERE g__1."author" = g__0."author") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".j__dvvy7wbgxuq4zefv7eh5uxv5f2ezx4usuqpzfki7fg3azlwzdbtq("__grizzle__Shop".t__typogsp6h42iymmmlaj2sgube3petgcqyhozu2kbrutkx2yvf6dq[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".j__dvvy7wbgxuq4zefv7eh5uxv5f2ezx4usuqpzfki7fg3azlwzdbtq("__grizzle__Shop".t__typogsp6h42iymmmlaj2sgube3petgcqyhozu2kbrutkx2yvf6dq[]) TO "w__Shop__clerk";
ALTER FUNCTION "__grizzle__Shop".j__dvvy7wbgxuq4zefv7eh5uxv5f2ezx4usuqpzfki7fg3azlwzdbtq("__grizzle__Shop".t__typogsp6h42iymmmlaj2sgube3petgcqyhozu2kbrutkx2yvf6dq[]) OWNER TO "Shop__internals";
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/parent-derived/shop.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Shop" FROM "Shop__internals";
REVOKE "Shop__internals" FROM CURRENT_USER;
GRANT "Shop__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "Shop__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/parent-derived/shop.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/parent-derived/shop.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Shop".j__5ee7v4pohpztoga3yxabvmbsoeqkkz7dxrfah7dbel4ozq6y776a(p__1 "__grizzle__Shop".t__ixp3zeraled5tbcvcb4lj5s3bj5ofkuz5inv5pjviurjvjsx6cxa[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Shop"."Review__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."author", __v."sku")::text ORDER BY ROW(__v."author", __v."sku")::text), ''{}'') INTO __keys FROM (SELECT g__0."author" AS "author", g__0."sku" AS "sku" FROM unnest($1) AS g__0("author", "sku") WHERE NOT EXISTS (SELECT 1 FROM "Shop"."Review" AS g__1 WHERE g__1."sku" = g__0."sku" AND g__1."author" = g__0."author") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".j__5ee7v4pohpztoga3yxabvmbsoeqkkz7dxrfah7dbel4ozq6y776a("__grizzle__Shop".t__ixp3zeraled5tbcvcb4lj5s3bj5ofkuz5inv5pjviurjvjsx6cxa[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".j__5ee7v4pohpztoga3yxabvmbsoeqkkz7dxrfah7dbel4ozq6y776a("__grizzle__Shop".t__ixp3zeraled5tbcvcb4lj5s3bj5ofkuz5inv5pjviurjvjsx6cxa[]) TO "w__Shop__clerk";
ALTER FUNCTION "__grizzle__Shop".j__5ee7v4pohpztoga3yxabvmbsoeqkkz7dxrfah7dbel4ozq6y776a("__grizzle__Shop".t__ixp3zeraled5tbcvcb4lj5s3bj5ofkuz5inv5pjviurjvjsx6cxa[]) OWNER TO "Shop__internals";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/parent-derived/shop.ddl.sql
=======
CREATE FUNCTION "__grizzle__Shop".j__nzdtu7ppfqrvhwmvfysrp3oz4z5bqk32lvvst74jjnwuff7a6cfq(p__1 text[], p__2 "Shop"."Sku"[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Shop"."Review__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."author", __v."sku")::text ORDER BY ROW(__v."author", __v."sku")::text), ''{}'') INTO __keys FROM (SELECT g__0."author" AS "author", g__0."sku" AS "sku" FROM unnest($1, $2) AS g__0("author", "sku") WHERE NOT EXISTS (SELECT 1 FROM "Shop"."Review" AS g__1 WHERE g__1."sku" = g__0."sku" AND g__1."author" = g__0."author") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".j__nzdtu7ppfqrvhwmvfysrp3oz4z5bqk32lvvst74jjnwuff7a6cfq(text[], "Shop"."Sku"[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".j__nzdtu7ppfqrvhwmvfysrp3oz4z5bqk32lvvst74jjnwuff7a6cfq(text[], "Shop"."Sku"[]) TO "w__Shop__clerk";
ALTER FUNCTION "__grizzle__Shop".j__nzdtu7ppfqrvhwmvfysrp3oz4z5bqk32lvvst74jjnwuff7a6cfq(text[], "Shop"."Sku"[]) OWNER TO "Shop__internals";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/parent-derived/shop.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Shop" FROM "Shop__internals";
REVOKE "Shop__internals" FROM CURRENT_USER;
GRANT USAGE ON SCHEMA "Shop" TO "Shop__internals";
GRANT SELECT ("at") ON TABLE "Shop"."Review" TO "Shop__internals";
GRANT SELECT ("author") ON TABLE "Shop"."Review" TO "Shop__internals";
GRANT SELECT ("body") ON TABLE "Shop"."Review" TO "Shop__internals";
GRANT SELECT ("productName") ON TABLE "Shop"."Review" TO "Shop__internals";
GRANT SELECT ("sku") ON TABLE "Shop"."Review" TO "Shop__internals";
CREATE POLICY "internals__maintain_select__policy" ON "Shop"."Review" AS PERMISSIVE FOR SELECT TO "Shop__internals" USING (true);
GRANT USAGE ON SCHEMA "__grizzle__Shop" TO "w__Shop__clerk";
GRANT USAGE ON SCHEMA "__grizzle__Shop" TO "r__Shop__clerk";
GRANT "w__Shop__clerk" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "w__Shop__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/parent-derived/shop.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/parent-derived/shop.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Shop".w__srnpadsx7a6q6eoklrlhpvtbrhxucabrqdc7lpbrnp4a62lod5wa(p__1 "__grizzle__Shop".t__typogsp6h42iymmmlaj2sgube3petgcqyhozu2kbrutkx2yvf6dq[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Shop"."Fan" AS g__1 ("author", "club") SELECT * FROM (SELECT g__0."author" AS "author", g__0."club" AS "club" FROM unnest($1) AS g__0("author", "club") ORDER BY g__0."club", g__0."author" OFFSET 0) AS q__2 ON CONFLICT ("club", "author") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\t__keys := "__grizzle__Shop".j__dvvy7wbgxuq4zefv7eh5uxv5f2ezx4usuqpzfki7fg3azlwzdbtq($1);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''fanReviews'', MESSAGE = E''fanReviews'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".w__srnpadsx7a6q6eoklrlhpvtbrhxucabrqdc7lpbrnp4a62lod5wa("__grizzle__Shop".t__typogsp6h42iymmmlaj2sgube3petgcqyhozu2kbrutkx2yvf6dq[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".w__srnpadsx7a6q6eoklrlhpvtbrhxucabrqdc7lpbrnp4a62lod5wa("__grizzle__Shop".t__typogsp6h42iymmmlaj2sgube3petgcqyhozu2kbrutkx2yvf6dq[]) TO "r__Shop__clerk";
ALTER FUNCTION "__grizzle__Shop".w__srnpadsx7a6q6eoklrlhpvtbrhxucabrqdc7lpbrnp4a62lod5wa("__grizzle__Shop".t__typogsp6h42iymmmlaj2sgube3petgcqyhozu2kbrutkx2yvf6dq[]) OWNER TO "w__Shop__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/parent-derived/shop.ddl.sql
=======
CREATE FUNCTION "__grizzle__Shop".w__3s2toib52ope6mbuykzpusqzf2xmvxsasqy2kwrs6jadcbqcaceq(p__1 text[], p__2 text[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Shop"."Fan" AS g__1 ("author", "club") SELECT * FROM (SELECT g__0."author" AS "author", g__0."club" AS "club" FROM unnest($1, $2) AS g__0("author", "club") ORDER BY g__0."club", g__0."author" OFFSET 0) AS q__2 ON CONFLICT ("club", "author") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\t__keys := "__grizzle__Shop".j__tkvc2varohztxu6dhgccnxfym4ud4genwjegtkk7pnrmfcesvxsa($1, $2);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''fanReviews'', MESSAGE = E''fanReviews'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".w__3s2toib52ope6mbuykzpusqzf2xmvxsasqy2kwrs6jadcbqcaceq(text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".w__3s2toib52ope6mbuykzpusqzf2xmvxsasqy2kwrs6jadcbqcaceq(text[], text[]) TO "r__Shop__clerk";
ALTER FUNCTION "__grizzle__Shop".w__3s2toib52ope6mbuykzpusqzf2xmvxsasqy2kwrs6jadcbqcaceq(text[], text[]) OWNER TO "w__Shop__clerk";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/parent-derived/shop.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Shop" FROM "w__Shop__clerk";
REVOKE "w__Shop__clerk" FROM CURRENT_USER;
GRANT "w__Shop__clerk" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "w__Shop__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/parent-derived/shop.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/parent-derived/shop.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Shop".w__dzxwerchench3yvgtwg3r6jaftcwliu65ajetqw5yfhmfk3cxxdq(p__1 "__grizzle__Shop".t__ixp3zeraled5tbcvcb4lj5s3bj5ofkuz5inv5pjviurjvjsx6cxa[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Shop"."Mention" AS g__1 ("author", "sku") SELECT * FROM (SELECT g__0."author" AS "author", g__0."sku" AS "sku" FROM unnest($1) AS g__0("author", "sku") ORDER BY g__0."sku", g__0."author" OFFSET 0) AS q__2 ON CONFLICT ("sku", "author") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\t__keys := "__grizzle__Shop".j__5ee7v4pohpztoga3yxabvmbsoeqkkz7dxrfah7dbel4ozq6y776a($1);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''mentionReviewed'', MESSAGE = E''mentionReviewed'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".w__dzxwerchench3yvgtwg3r6jaftcwliu65ajetqw5yfhmfk3cxxdq("__grizzle__Shop".t__ixp3zeraled5tbcvcb4lj5s3bj5ofkuz5inv5pjviurjvjsx6cxa[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".w__dzxwerchench3yvgtwg3r6jaftcwliu65ajetqw5yfhmfk3cxxdq("__grizzle__Shop".t__ixp3zeraled5tbcvcb4lj5s3bj5ofkuz5inv5pjviurjvjsx6cxa[]) TO "r__Shop__clerk";
ALTER FUNCTION "__grizzle__Shop".w__dzxwerchench3yvgtwg3r6jaftcwliu65ajetqw5yfhmfk3cxxdq("__grizzle__Shop".t__ixp3zeraled5tbcvcb4lj5s3bj5ofkuz5inv5pjviurjvjsx6cxa[]) OWNER TO "w__Shop__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/parent-derived/shop.ddl.sql
=======
CREATE FUNCTION "__grizzle__Shop".w__m7qaz3jxiwhu5qa5pl3gkgeokfudk4ypqg7ztrc2sk4gxacwippq(p__1 text[], p__2 "Shop"."Sku"[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Shop"."Mention" AS g__1 ("author", "sku") SELECT * FROM (SELECT g__0."author" AS "author", g__0."sku" AS "sku" FROM unnest($1, $2) AS g__0("author", "sku") ORDER BY g__0."sku", g__0."author" OFFSET 0) AS q__2 ON CONFLICT ("sku", "author") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\t__keys := "__grizzle__Shop".j__nzdtu7ppfqrvhwmvfysrp3oz4z5bqk32lvvst74jjnwuff7a6cfq($1, $2);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''mentionReviewed'', MESSAGE = E''mentionReviewed'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".w__m7qaz3jxiwhu5qa5pl3gkgeokfudk4ypqg7ztrc2sk4gxacwippq(text[], "Shop"."Sku"[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".w__m7qaz3jxiwhu5qa5pl3gkgeokfudk4ypqg7ztrc2sk4gxacwippq(text[], "Shop"."Sku"[]) TO "r__Shop__clerk";
ALTER FUNCTION "__grizzle__Shop".w__m7qaz3jxiwhu5qa5pl3gkgeokfudk4ypqg7ztrc2sk4gxacwippq(text[], "Shop"."Sku"[]) OWNER TO "w__Shop__clerk";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/parent-derived/shop.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Shop" FROM "w__Shop__clerk";
REVOKE "w__Shop__clerk" FROM CURRENT_USER;
GRANT "w__Shop__clerk" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "w__Shop__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/parent-derived/shop.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/parent-derived/shop.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Shop".w__x2rorgf5wvwg7sylffn3cdymem5n5fqzou7qdqbfhft5qb6ob7sa(p__1 "__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Shop"."Product" AS g__1 ("name", "sku") SELECT * FROM (SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM unnest($1) AS g__0("name", "sku") ORDER BY g__0."sku" OFFSET 0) AS q__2 ON CONFLICT ("sku") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Shop"."Product__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."sku")::text ORDER BY ROW(__v."sku")::text), ''{}'') INTO __keys FROM (SELECT g__0."sku" AS "sku" FROM unnest($1) AS g__0("name", "sku") JOIN "Shop"."Product" AS g__1 ON g__1."sku" = g__0."sku" AND g__1."name" <> g__0."name" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Product__pkey'', MESSAGE = E''Product__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".w__x2rorgf5wvwg7sylffn3cdymem5n5fqzou7qdqbfhft5qb6ob7sa("__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".w__x2rorgf5wvwg7sylffn3cdymem5n5fqzou7qdqbfhft5qb6ob7sa("__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) TO "r__Shop__clerk";
ALTER FUNCTION "__grizzle__Shop".w__x2rorgf5wvwg7sylffn3cdymem5n5fqzou7qdqbfhft5qb6ob7sa("__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) OWNER TO "w__Shop__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/parent-derived/shop.ddl.sql
=======
CREATE FUNCTION "__grizzle__Shop".w__uibzlnckudkdwzvnz23xdr6h54w2jzn5wds6crsacqwtpezoruza(p__1 text[], p__2 "Shop"."Sku"[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Shop"."Product" AS g__1 ("name", "sku") SELECT * FROM (SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM unnest($1, $2) AS g__0("name", "sku") ORDER BY g__0."sku" OFFSET 0) AS q__2 ON CONFLICT ("sku") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Shop"."Product__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."sku")::text ORDER BY ROW(__v."sku")::text), ''{}'') INTO __keys FROM (SELECT g__0."sku" AS "sku" FROM unnest($1, $2) AS g__0("name", "sku") JOIN "Shop"."Product" AS g__1 ON g__1."sku" = g__0."sku" AND g__1."name" <> g__0."name" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Product__pkey'', MESSAGE = E''Product__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".w__uibzlnckudkdwzvnz23xdr6h54w2jzn5wds6crsacqwtpezoruza(text[], "Shop"."Sku"[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".w__uibzlnckudkdwzvnz23xdr6h54w2jzn5wds6crsacqwtpezoruza(text[], "Shop"."Sku"[]) TO "r__Shop__clerk";
ALTER FUNCTION "__grizzle__Shop".w__uibzlnckudkdwzvnz23xdr6h54w2jzn5wds6crsacqwtpezoruza(text[], "Shop"."Sku"[]) OWNER TO "w__Shop__clerk";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/parent-derived/shop.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Shop" FROM "w__Shop__clerk";
REVOKE "w__Shop__clerk" FROM CURRENT_USER;
GRANT "w__Shop__clerk" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Shop" TO "w__Shop__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/parent-derived/shop.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/parent-derived/shop.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__Shop".w__dq5z2pvymjh2iqivsz2dweleohtiy2vl5ppcop6t77ct342new3a(p__1 "__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__constraint text;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tBEGIN\n\t\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\t\tINSERT INTO "Shop"."Review" AS g__1 ("at", "author", "body", "productName", "sku") SELECT * FROM (SELECT pg_catalog.now() AS "at", g__0."author" AS "author", g__0."body" AS "body", g__0."productName" AS "productName", g__0."sku" AS "sku" FROM unnest($1) AS g__0("author", "body", "productName", "sku") ORDER BY g__0."sku", g__0."author" OFFSET 0) AS q__2 ON CONFLICT ("sku", "author") DO NOTHING;\n\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\tEXCEPTION WHEN foreign_key_violation THEN\n\t\tGET STACKED DIAGNOSTICS __constraint = CONSTRAINT_NAME;\n\t\tIF __constraint = E''reviewedProduct'' THEN\n\t\t\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Shop"."Product__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\t\t\tSELECT coalesce(array_agg(DISTINCT ROW(__v."author", __v."sku")::text ORDER BY ROW(__v."author", __v."sku")::text), ''{}'') INTO __keys FROM (SELECT g__0."author" AS "author", g__0."sku" AS "sku" FROM unnest($1) AS g__0("author", "body", "productName", "sku") WHERE NOT EXISTS (SELECT 1 FROM "Shop"."Product" AS g__1 WHERE g__1."sku" = g__0."sku" AND g__1."name" = g__0."productName") OFFSET 0) AS __v;\n\t\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''23503'', CONSTRAINT = E''reviewedProduct'', MESSAGE = E''reviewedProduct'', DETAIL = __keys::text;\n\t\tEND IF;\n\t\tRAISE;\n\tEND;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Shop"."Review__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."author", __v."sku")::text ORDER BY ROW(__v."author", __v."sku")::text), ''{}'') INTO __keys FROM (SELECT g__0."author" AS "author", g__0."sku" AS "sku" FROM unnest($1) AS g__0("author", "body", "productName", "sku") JOIN "Shop"."Review" AS g__1 ON g__1."sku" = g__0."sku" AND g__1."author" = g__0."author" AND (g__1."body" <> g__0."body" OR g__1."productName" <> g__0."productName") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Review__pkey'', MESSAGE = E''Review__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".w__dq5z2pvymjh2iqivsz2dweleohtiy2vl5ppcop6t77ct342new3a("__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".w__dq5z2pvymjh2iqivsz2dweleohtiy2vl5ppcop6t77ct342new3a("__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) TO "r__Shop__clerk";
ALTER FUNCTION "__grizzle__Shop".w__dq5z2pvymjh2iqivsz2dweleohtiy2vl5ppcop6t77ct342new3a("__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) OWNER TO "w__Shop__clerk";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/parent-derived/shop.ddl.sql
=======
CREATE FUNCTION "__grizzle__Shop".w__dsadnjvboopck2n5dpxrvzdulyk3i5ddrffoggv6c7ctd62amzwq(p__1 text[], p__2 text[], p__3 text[], p__4 "Shop"."Sku"[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__constraint text;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__3), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__3) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__3) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__4), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__4) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__4) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tBEGIN\n\t\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\t\tINSERT INTO "Shop"."Review" AS g__1 ("at", "author", "body", "productName", "sku") SELECT * FROM (SELECT pg_catalog.now() AS "at", g__0."author" AS "author", g__0."body" AS "body", g__0."productName" AS "productName", g__0."sku" AS "sku" FROM unnest($1, $2, $3, $4) AS g__0("author", "body", "productName", "sku") ORDER BY g__0."sku", g__0."author" OFFSET 0) AS q__2 ON CONFLICT ("sku", "author") DO NOTHING;\n\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\tEXCEPTION WHEN foreign_key_violation THEN\n\t\tGET STACKED DIAGNOSTICS __constraint = CONSTRAINT_NAME;\n\t\tIF __constraint = E''reviewedProduct'' THEN\n\t\t\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Shop"."Product__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\t\t\tSELECT coalesce(array_agg(DISTINCT ROW(__v."author", __v."sku")::text ORDER BY ROW(__v."author", __v."sku")::text), ''{}'') INTO __keys FROM (SELECT g__0."author" AS "author", g__0."sku" AS "sku" FROM unnest($1, $2, $3, $4) AS g__0("author", "body", "productName", "sku") WHERE NOT EXISTS (SELECT 1 FROM "Shop"."Product" AS g__1 WHERE g__1."sku" = g__0."sku" AND g__1."name" = g__0."productName") OFFSET 0) AS __v;\n\t\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''23503'', CONSTRAINT = E''reviewedProduct'', MESSAGE = E''reviewedProduct'', DETAIL = __keys::text;\n\t\tEND IF;\n\t\tRAISE;\n\tEND;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Shop"."Review__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."author", __v."sku")::text ORDER BY ROW(__v."author", __v."sku")::text), ''{}'') INTO __keys FROM (SELECT g__0."author" AS "author", g__0."sku" AS "sku" FROM unnest($1, $2, $3, $4) AS g__0("author", "body", "productName", "sku") JOIN "Shop"."Review" AS g__1 ON g__1."sku" = g__0."sku" AND g__1."author" = g__0."author" AND (g__1."body" <> g__0."body" OR g__1."productName" <> g__0."productName") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Review__pkey'', MESSAGE = E''Review__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__Shop".w__dsadnjvboopck2n5dpxrvzdulyk3i5ddrffoggv6c7ctd62amzwq(text[], text[], text[], "Shop"."Sku"[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__Shop".w__dsadnjvboopck2n5dpxrvzdulyk3i5ddrffoggv6c7ctd62amzwq(text[], text[], text[], "Shop"."Sku"[]) TO "r__Shop__clerk";
ALTER FUNCTION "__grizzle__Shop".w__dsadnjvboopck2n5dpxrvzdulyk3i5ddrffoggv6c7ctd62amzwq(text[], text[], text[], "Shop"."Sku"[]) OWNER TO "w__Shop__clerk";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/parent-derived/shop.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__Shop" FROM "w__Shop__clerk";
REVOKE "w__Shop__clerk" FROM CURRENT_USER;
