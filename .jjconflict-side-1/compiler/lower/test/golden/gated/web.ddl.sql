CREATE ROLE "r__NGates__member" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__NGates__member" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "r__NGates__visitor" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__NGates__visitor" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "l__NGates__site" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 10;
ALTER ROLE "l__NGates__site" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__NGates__site" SET TimeZone = 'UTC';
ALTER ROLE "l__NGates__site" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__NGates__site" SET IntervalStyle = 'postgres';
ALTER ROLE "l__NGates__site" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__NGates__site''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__NGates__site'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
GRANT "r__NGates__visitor" TO "l__NGates__site" WITH INHERIT FALSE, SET TRUE;
CREATE ROLE "l__NGates__staff" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 5;
ALTER ROLE "l__NGates__staff" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__NGates__staff" SET TimeZone = 'UTC';
ALTER ROLE "l__NGates__staff" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__NGates__staff" SET IntervalStyle = 'postgres';
ALTER ROLE "l__NGates__staff" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__NGates__staff''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__NGates__staff'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
GRANT "r__NGates__member" TO "l__NGates__staff" WITH INHERIT FALSE, SET TRUE;
CREATE SCHEMA "__grizzle__NGates";
CREATE ROLE "NGates__internals" NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA "__grizzle__NGates" TO "NGates__internals";
CREATE TABLE "__grizzle__NGates".contract (id bytea CONSTRAINT id__not_null NOT NULL, CONSTRAINT contract__pkey PRIMARY KEY (id), CONSTRAINT contract__id__check CHECK (pg_catalog.octet_length(id) = 32)) USING heap;
CREATE TABLE "__grizzle__NGates".contract_member (contract bytea CONSTRAINT contract__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT contract_member__pkey PRIMARY KEY (contract, login), CONSTRAINT contract_member__member__check CHECK (pg_catalog.octet_length(member) = 32)) USING heap;
CREATE TABLE "__grizzle__NGates".generation (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT generation__pkey PRIMARY KEY (ordinal), CONSTRAINT generation__folder__key UNIQUE (folder), CONSTRAINT generation__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__NGates".migration_history (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, file text CONSTRAINT file__not_null NOT NULL, digest bytea CONSTRAINT digest__not_null NOT NULL, CONSTRAINT migration_history__pkey PRIMARY KEY (ordinal), CONSTRAINT migration_history__folder__file__key UNIQUE (folder, file), CONSTRAINT migration_history__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__NGates".installation (id bool CONSTRAINT id__not_null NOT NULL, state text CONSTRAINT state__not_null NOT NULL, advice_mode text CONSTRAINT advice_mode__not_null NOT NULL, CONSTRAINT installation__pkey PRIMARY KEY (id), CONSTRAINT installation__id__check CHECK (id), CONSTRAINT installation__state__check CHECK (state IN (E'ready', E'migrating')), CONSTRAINT installation__advice_mode__check CHECK (advice_mode IN (E'Off', E'On'))) USING heap;
CREATE TABLE "__grizzle__NGates".accepted_contract (contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT accepted_contract__pkey PRIMARY KEY (contract)) USING heap;
CREATE TABLE "__grizzle__NGates".binding_lease (deployment text CONSTRAINT deployment__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT binding_lease__pkey PRIMARY KEY (deployment, login, member)) USING heap;
CREATE TABLE "__grizzle__NGates".plan_verdict (mode text CONSTRAINT mode__not_null NOT NULL, statement text CONSTRAINT statement__not_null NOT NULL, verdict text CONSTRAINT verdict__not_null NOT NULL, notes text[] CONSTRAINT notes__not_null NOT NULL, CONSTRAINT plan_verdict__pkey PRIMARY KEY (mode, statement)) USING heap;
CREATE TABLE "__grizzle__NGates".cache_probe (id bool CONSTRAINT id__not_null NOT NULL, n int8 CONSTRAINT n__not_null NOT NULL, CONSTRAINT cache_probe__pkey PRIMARY KEY (id), CONSTRAINT cache_probe__id__check CHECK (id)) USING heap;
ALTER TABLE "__grizzle__NGates".contract_member ADD CONSTRAINT contract_member__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__NGates".contract (id);
ALTER TABLE "__grizzle__NGates".generation ADD CONSTRAINT generation__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__NGates".contract (id);
ALTER TABLE "__grizzle__NGates".migration_history ADD CONSTRAINT migration_history__folder__fkey FOREIGN KEY (folder) REFERENCES "__grizzle__NGates".generation (folder);
ALTER TABLE "__grizzle__NGates".accepted_contract ADD CONSTRAINT accepted_contract__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__NGates".contract (id);
GRANT SELECT (state) ON TABLE "__grizzle__NGates".installation TO "NGates__internals";
GRANT SELECT (advice_mode) ON TABLE "__grizzle__NGates".installation TO "NGates__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__NGates".accepted_contract TO "NGates__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__NGates".contract_member TO "NGates__internals";
GRANT SELECT (login) ON TABLE "__grizzle__NGates".contract_member TO "NGates__internals";
GRANT SELECT (member) ON TABLE "__grizzle__NGates".contract_member TO "NGates__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__NGates".generation TO "NGates__internals";
GRANT SELECT (deployment) ON TABLE "__grizzle__NGates".binding_lease TO "NGates__internals";
GRANT SELECT (login) ON TABLE "__grizzle__NGates".binding_lease TO "NGates__internals";
GRANT SELECT (member) ON TABLE "__grizzle__NGates".binding_lease TO "NGates__internals";
GRANT INSERT (deployment) ON TABLE "__grizzle__NGates".binding_lease TO "NGates__internals";
GRANT INSERT (login) ON TABLE "__grizzle__NGates".binding_lease TO "NGates__internals";
GRANT INSERT (member) ON TABLE "__grizzle__NGates".binding_lease TO "NGates__internals";
GRANT SELECT (n) ON TABLE "__grizzle__NGates".cache_probe TO "NGates__internals";
GRANT UPDATE (n) ON TABLE "__grizzle__NGates".cache_probe TO "NGates__internals";
GRANT SELECT (mode) ON TABLE "__grizzle__NGates".plan_verdict TO "NGates__internals";
GRANT SELECT (statement) ON TABLE "__grizzle__NGates".plan_verdict TO "NGates__internals";
GRANT SELECT (verdict) ON TABLE "__grizzle__NGates".plan_verdict TO "NGates__internals";
GRANT SELECT (notes) ON TABLE "__grizzle__NGates".plan_verdict TO "NGates__internals";
GRANT INSERT (mode) ON TABLE "__grizzle__NGates".plan_verdict TO "NGates__internals";
GRANT INSERT (statement) ON TABLE "__grizzle__NGates".plan_verdict TO "NGates__internals";
GRANT INSERT (verdict) ON TABLE "__grizzle__NGates".plan_verdict TO "NGates__internals";
GRANT INSERT (notes) ON TABLE "__grizzle__NGates".plan_verdict TO "NGates__internals";
GRANT UPDATE (verdict) ON TABLE "__grizzle__NGates".plan_verdict TO "NGates__internals";
GRANT UPDATE (notes) ON TABLE "__grizzle__NGates".plan_verdict TO "NGates__internals";
GRANT "NGates__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__NGates" TO "NGates__internals";
CREATE FUNCTION "__grizzle__NGates".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__NGates".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__NGates".accepted_contract AS g__1, "__grizzle__NGates".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__NGates".fence(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".fence(bytea) TO "l__NGates__site";
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".fence(bytea) TO "l__NGates__staff";
ALTER FUNCTION "__grizzle__NGates".fence(bytea) OWNER TO "NGates__internals";
REVOKE CREATE ON SCHEMA "__grizzle__NGates" FROM "NGates__internals";
REVOKE "NGates__internals" FROM CURRENT_USER;
GRANT "NGates__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__NGates" TO "NGates__internals";
CREATE FUNCTION "__grizzle__NGates".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__NGates".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__NGates".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__NGates".accepted_contract AS g__1, "__grizzle__NGates".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__NGates".lease_binding(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".lease_binding(text, bytea) TO "l__NGates__site";
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".lease_binding(text, bytea) TO "l__NGates__staff";
ALTER FUNCTION "__grizzle__NGates".lease_binding(text, bytea) OWNER TO "NGates__internals";
REVOKE CREATE ON SCHEMA "__grizzle__NGates" FROM "NGates__internals";
REVOKE "NGates__internals" FROM CURRENT_USER;
GRANT "NGates__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__NGates" TO "NGates__internals";
CREATE FUNCTION "__grizzle__NGates".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN g__3.c__0 THEN E''Behind'' WHEN g__4.c__0 THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__NGates".installation AS g__0, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__NGates".accepted_contract AS g__1, "__grizzle__NGates".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__3, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__NGates".generation AS g__1, "__grizzle__NGates".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__4';
REVOKE ALL ON FUNCTION "__grizzle__NGates".diagnose(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".diagnose(bytea) TO "l__NGates__site";
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".diagnose(bytea) TO "l__NGates__staff";
ALTER FUNCTION "__grizzle__NGates".diagnose(bytea) OWNER TO "NGates__internals";
REVOKE CREATE ON SCHEMA "__grizzle__NGates" FROM "NGates__internals";
REVOKE "NGates__internals" FROM CURRENT_USER;
GRANT "NGates__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__NGates" TO "NGates__internals";
CREATE FUNCTION "__grizzle__NGates".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__NGates".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__NGates".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".handshake() TO "l__NGates__site";
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".handshake() TO "l__NGates__staff";
ALTER FUNCTION "__grizzle__NGates".handshake() OWNER TO "NGates__internals";
REVOKE CREATE ON SCHEMA "__grizzle__NGates" FROM "NGates__internals";
REVOKE "NGates__internals" FROM CURRENT_USER;
GRANT "NGates__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__NGates" TO "NGates__internals";
CREATE FUNCTION "__grizzle__NGates".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__NGates".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
REVOKE ALL ON FUNCTION "__grizzle__NGates".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".cache_probe_bump() TO "l__NGates__site";
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".cache_probe_bump() TO "l__NGates__staff";
ALTER FUNCTION "__grizzle__NGates".cache_probe_bump() OWNER TO "NGates__internals";
REVOKE CREATE ON SCHEMA "__grizzle__NGates" FROM "NGates__internals";
REVOKE "NGates__internals" FROM CURRENT_USER;
GRANT "NGates__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__NGates" TO "NGates__internals";
CREATE FUNCTION "__grizzle__NGates".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__NGates".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
REVOKE ALL ON FUNCTION "__grizzle__NGates".record_plan_verdict(text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".record_plan_verdict(text, text, text, text[]) TO "l__NGates__site";
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".record_plan_verdict(text, text, text, text[]) TO "l__NGates__staff";
ALTER FUNCTION "__grizzle__NGates".record_plan_verdict(text, text, text, text[]) OWNER TO "NGates__internals";
REVOKE CREATE ON SCHEMA "__grizzle__NGates" FROM "NGates__internals";
REVOKE "NGates__internals" FROM CURRENT_USER;
CREATE FUNCTION "__grizzle__NGates".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY INVOKER AS E'BEGIN\n\tUPDATE "__grizzle__NGates".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__NGates".transition(text, text) FROM PUBLIC;
CREATE VIEW "__grizzle__NGates".call_gate WITH (security_barrier = true) AS SELECT true FROM "__grizzle__NGates".accepted_contract AS g__0 WHERE false;
GRANT USAGE ON SCHEMA "__grizzle__NGates" TO "l__NGates__site";
GRANT SELECT (n) ON TABLE "__grizzle__NGates".cache_probe TO "l__NGates__site";
GRANT SELECT ON TABLE "__grizzle__NGates".call_gate TO "l__NGates__site";
GRANT USAGE ON SCHEMA "__grizzle__NGates" TO "l__NGates__staff";
GRANT SELECT (n) ON TABLE "__grizzle__NGates".cache_probe TO "l__NGates__staff";
GRANT SELECT ON TABLE "__grizzle__NGates".call_gate TO "l__NGates__staff";
CREATE SCHEMA "NGates";
CREATE DOMAIN "NGates"."ItemId" AS text NOT NULL CONSTRAINT "bytes__check" CHECK (pg_catalog.octet_length(VALUE) <= 64) CONSTRAINT "nfc__check" CHECK (VALUE IS NFC NORMALIZED);
CREATE DOMAIN "NGates"."UserId" AS text NOT NULL CONSTRAINT "bytes__check" CHECK (pg_catalog.octet_length(VALUE) <= 64) CONSTRAINT "nfc__check" CHECK (VALUE IS NFC NORMALIZED);
CREATE TABLE "NGates"."Note" ("body" text CONSTRAINT "body__not_null" NOT NULL, "org" text CONSTRAINT "org__not_null" NOT NULL, "owner" text CONSTRAINT "owner__not_null" NOT NULL, CONSTRAINT "Note__pkey" PRIMARY KEY ("owner", "body"), CONSTRAINT "body__bytes__check" CHECK (pg_catalog.octet_length("body") <= 200), CONSTRAINT "body__nfc__check" CHECK ("body" IS NFC NORMALIZED), CONSTRAINT "org__bytes__check" CHECK (pg_catalog.octet_length("org") <= 64), CONSTRAINT "org__nfc__check" CHECK ("org" IS NFC NORMALIZED), CONSTRAINT "owner__bytes__check" CHECK (pg_catalog.octet_length("owner") <= 64), CONSTRAINT "owner__nfc__check" CHECK ("owner" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "NGates"."Item" ("id" text CONSTRAINT "id__not_null" NOT NULL, "title" text CONSTRAINT "title__not_null" NOT NULL, CONSTRAINT "Item__pkey" PRIMARY KEY ("id"), CONSTRAINT "id__bytes__check" CHECK (pg_catalog.octet_length("id") <= 64), CONSTRAINT "id__nfc__check" CHECK ("id" IS NFC NORMALIZED), CONSTRAINT "title__bytes__check" CHECK (pg_catalog.octet_length("title") <= 200), CONSTRAINT "title__nfc__check" CHECK ("title" IS NFC NORMALIZED)) USING heap;
CREATE TABLE "NGates"."Tag" ("item" text CONSTRAINT "item__not_null" NOT NULL, "tag" text CONSTRAINT "tag__not_null" NOT NULL, CONSTRAINT "Tag__pkey" PRIMARY KEY ("item", "tag"), CONSTRAINT "item__bytes__check" CHECK (pg_catalog.octet_length("item") <= 64), CONSTRAINT "item__nfc__check" CHECK ("item" IS NFC NORMALIZED), CONSTRAINT "tag__bytes__check" CHECK (pg_catalog.octet_length("tag") <= 32), CONSTRAINT "tag__nfc__check" CHECK ("tag" IS NFC NORMALIZED)) USING heap;
ALTER TABLE "NGates"."Tag" ADD CONSTRAINT "taggedItem" FOREIGN KEY ("item") REFERENCES "NGates"."Item" ("id");
CREATE INDEX "Tag__tag__idx" ON "NGates"."Tag" USING btree ("tag");
CREATE DOMAIN "__grizzle__NGates"."cd__Org__id" AS text NOT NULL;
CREATE DOMAIN "__grizzle__NGates"."cd__Session__sub" AS "NGates"."UserId" NOT NULL;
CREATE DOMAIN "__grizzle__NGates"."cd__Staff__role" AS text NOT NULL;
GRANT USAGE ON SCHEMA "__grizzle__NGates" TO "r__NGates__member";
GRANT USAGE ON SCHEMA "__grizzle__NGates" TO "w__NGates__member";
CREATE FUNCTION "__grizzle__NGates"."cr__Org__id"() RETURNS "__grizzle__NGates"."cd__Org__id" LANGUAGE sql STABLE SECURITY INVOKER AS E'SELECT pg_catalog.jsonb_extract_path_text(current_setting(E''grizzle_r.claims'')::jsonb, E''Org__id'')::"__grizzle__NGates"."cd__Org__id"';
REVOKE ALL ON FUNCTION "__grizzle__NGates"."cr__Org__id"() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates"."cr__Org__id"() TO "r__NGates__member";
CREATE FUNCTION "__grizzle__NGates"."cw__Org__id"() RETURNS "__grizzle__NGates"."cd__Org__id" LANGUAGE sql STABLE SECURITY INVOKER AS E'SELECT pg_catalog.jsonb_extract_path_text(current_setting(E''grizzle_w.claims'')::jsonb, E''Org__id'')::"__grizzle__NGates"."cd__Org__id"';
REVOKE ALL ON FUNCTION "__grizzle__NGates"."cw__Org__id"() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates"."cw__Org__id"() TO "w__NGates__member";
CREATE FUNCTION "__grizzle__NGates"."cr__Session__sub"() RETURNS "__grizzle__NGates"."cd__Session__sub" LANGUAGE sql STABLE SECURITY INVOKER AS E'SELECT pg_catalog.jsonb_extract_path_text(current_setting(E''grizzle_r.claims'')::jsonb, E''Session__sub'')::"__grizzle__NGates"."cd__Session__sub"';
REVOKE ALL ON FUNCTION "__grizzle__NGates"."cr__Session__sub"() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates"."cr__Session__sub"() TO "r__NGates__member";
CREATE FUNCTION "__grizzle__NGates"."cw__Session__sub"() RETURNS "__grizzle__NGates"."cd__Session__sub" LANGUAGE sql STABLE SECURITY INVOKER AS E'SELECT pg_catalog.jsonb_extract_path_text(current_setting(E''grizzle_w.claims'')::jsonb, E''Session__sub'')::"__grizzle__NGates"."cd__Session__sub"';
REVOKE ALL ON FUNCTION "__grizzle__NGates"."cw__Session__sub"() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates"."cw__Session__sub"() TO "w__NGates__member";
CREATE FUNCTION "__grizzle__NGates"."cr__Staff__role"() RETURNS "__grizzle__NGates"."cd__Staff__role" LANGUAGE sql STABLE SECURITY INVOKER AS E'SELECT pg_catalog.jsonb_extract_path_text(current_setting(E''grizzle_r.claims'')::jsonb, E''Staff__role'')::"__grizzle__NGates"."cd__Staff__role"';
REVOKE ALL ON FUNCTION "__grizzle__NGates"."cr__Staff__role"() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates"."cr__Staff__role"() TO "r__NGates__member";
CREATE FUNCTION "__grizzle__NGates"."cw__Staff__role"() RETURNS "__grizzle__NGates"."cd__Staff__role" LANGUAGE sql STABLE SECURITY INVOKER AS E'SELECT pg_catalog.jsonb_extract_path_text(current_setting(E''grizzle_w.claims'')::jsonb, E''Staff__role'')::"__grizzle__NGates"."cd__Staff__role"';
REVOKE ALL ON FUNCTION "__grizzle__NGates"."cw__Staff__role"() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates"."cw__Staff__role"() TO "w__NGates__member";
CREATE FUNCTION "__grizzle__NGates".gate(p__0 bool) RETURNS bool LANGUAGE plpgsql STABLE SECURITY INVOKER AS E'BEGIN\n\tIF NOT EXISTS (SELECT true WHERE p__0) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ004'', CONSTRAINT = E''grizzle__gate'', MESSAGE = E''grizzle: the caller does not meet the program''''s gate'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__NGates".gate(bool) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".gate(bool) TO "r__NGates__member";
ALTER TABLE "NGates"."Item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "NGates"."Tag" ENABLE ROW LEVEL SECURITY;
GRANT SELECT ("id") ON TABLE "NGates"."Item" TO "r__NGates__member";
GRANT SELECT ("title") ON TABLE "NGates"."Item" TO "r__NGates__member";
CREATE POLICY "member__select__policy" ON "NGates"."Item" AS PERMISSIVE FOR SELECT TO "r__NGates__member" USING (true);
GRANT SELECT ("id") ON TABLE "NGates"."Item" TO "w__NGates__member";
GRANT SELECT ("title") ON TABLE "NGates"."Item" TO "w__NGates__member";
CREATE POLICY "member__writer_select__policy" ON "NGates"."Item" AS PERMISSIVE FOR SELECT TO "w__NGates__member" USING (true);
GRANT INSERT ("id") ON TABLE "NGates"."Item" TO "w__NGates__member";
GRANT INSERT ("title") ON TABLE "NGates"."Item" TO "w__NGates__member";
CREATE POLICY "member__insert__policy" ON "NGates"."Item" AS PERMISSIVE FOR INSERT TO "w__NGates__member" WITH CHECK (true);
GRANT USAGE ON SCHEMA "NGates" TO "r__NGates__member";
GRANT USAGE ON SCHEMA "NGates" TO "w__NGates__member";
GRANT SELECT ("id") ON TABLE "NGates"."Item" TO "r__NGates__visitor";
GRANT SELECT ("title") ON TABLE "NGates"."Item" TO "r__NGates__visitor";
CREATE POLICY "visitor__select__policy" ON "NGates"."Item" AS PERMISSIVE FOR SELECT TO "r__NGates__visitor" USING (true);
GRANT SELECT ("id") ON TABLE "NGates"."Item" TO "w__NGates__visitor";
CREATE POLICY "visitor__writer_select__policy" ON "NGates"."Item" AS PERMISSIVE FOR SELECT TO "w__NGates__visitor" USING (true);
GRANT SELECT ("item") ON TABLE "NGates"."Tag" TO "r__NGates__visitor";
GRANT SELECT ("tag") ON TABLE "NGates"."Tag" TO "r__NGates__visitor";
CREATE POLICY "visitor__select__policy" ON "NGates"."Tag" AS PERMISSIVE FOR SELECT TO "r__NGates__visitor" USING (true);
GRANT SELECT ("item") ON TABLE "NGates"."Tag" TO "w__NGates__visitor";
GRANT SELECT ("tag") ON TABLE "NGates"."Tag" TO "w__NGates__visitor";
CREATE POLICY "visitor__writer_select__policy" ON "NGates"."Tag" AS PERMISSIVE FOR SELECT TO "w__NGates__visitor" USING (true);
GRANT INSERT ("item") ON TABLE "NGates"."Tag" TO "w__NGates__visitor";
GRANT INSERT ("tag") ON TABLE "NGates"."Tag" TO "w__NGates__visitor";
CREATE POLICY "visitor__insert__policy" ON "NGates"."Tag" AS PERMISSIVE FOR INSERT TO "w__NGates__visitor" WITH CHECK (true);
GRANT USAGE ON SCHEMA "NGates" TO "r__NGates__visitor";
GRANT USAGE ON SCHEMA "NGates" TO "w__NGates__visitor";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
CREATE TYPE "__grizzle__NGates".t__rfvaqbmmwhm2y62f5jwllcbk2ly2rsx3kvydcuext3kcwzdbsada AS ("item" "NGates"."ItemId", "tag" text);
CREATE TYPE "__grizzle__NGates".t__hsouvqurwnshurg65n2k422phyae2pfebcqe4j3x5hkarb4m3yqq AS ("id" "NGates"."ItemId", "title" text);
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CREATE TYPE "__grizzle__NGates".t__rfvaqbmmwhm2y62f5jwllcbk2ly2rsx3kvydcuext3kcwzdbsada AS ("item" "NGates"."ItemId", "tag" text);
CREATE TYPE "__grizzle__NGates".t__hsouvqurwnshurg65n2k422phyae2pfebcqe4j3x5hkarb4m3yqq AS ("id" "NGates"."ItemId", "title" text);
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
CREATE TYPE "__grizzle__NGates".t__rfvaqbmmwhm2y62f5jwllcbk2ly2rsx3kvydcuext3kcwzdbsada AS ("item" "NGates"."ItemId", "tag" text);
CREATE TYPE "__grizzle__NGates".t__hsouvqurwnshurg65n2k422phyae2pfebcqe4j3x5hkarb4m3yqq AS ("id" "NGates"."ItemId", "title" text);
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT USAGE ON SCHEMA "__grizzle__NGates" TO "r__NGates__visitor";
GRANT USAGE ON SCHEMA "__grizzle__NGates" TO "r__NGates__member";
GRANT "w__NGates__visitor" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__NGates" TO "w__NGates__visitor";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 52f349db3dd425ebe5af6aeddfcc1957f4c15174:.jjconflict-side-1/compiler/lower/test/golden/gated/web.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__NGates".w__ndpidamr3ddu6zyswq7j3kg6r2tvzyitm2ztzfo2z7lttxwgt7eq(p__1 "__grizzle__NGates".t__rfvaqbmmwhm2y62f5jwllcbk2ly2rsx3kvydcuext3kcwzdbsada[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__constraint text;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tBEGIN\n\t\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\t\tINSERT INTO "NGates"."Tag" AS g__1 ("item", "tag") SELECT * FROM (SELECT g__0."item" AS "item", g__0."tag" AS "tag" FROM unnest($1) AS g__0("item", "tag") ORDER BY g__0."item", g__0."tag" OFFSET 0) AS q__2 ON CONFLICT ("item", "tag") DO NOTHING;\n\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\tEXCEPTION WHEN foreign_key_violation THEN\n\t\tGET STACKED DIAGNOSTICS __constraint = CONSTRAINT_NAME;\n\t\tIF __constraint = E''taggedItem'' THEN\n\t\t\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "NGates"."Item__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\t\t\tSELECT coalesce(array_agg(DISTINCT ROW(__v."item", __v."tag")::text ORDER BY ROW(__v."item", __v."tag")::text), ''{}'') INTO __keys FROM (SELECT g__0."item" AS "item", g__0."tag" AS "tag" FROM unnest($1) AS g__0("item", "tag") WHERE NOT EXISTS (SELECT 1 FROM "NGates"."Item" AS g__1 WHERE g__1."id" = g__0."item") OFFSET 0) AS __v;\n\t\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''23503'', CONSTRAINT = E''taggedItem'', MESSAGE = E''taggedItem'', DETAIL = __keys::text;\n\t\tEND IF;\n\t\tRAISE;\n\tEND;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__NGates".w__ndpidamr3ddu6zyswq7j3kg6r2tvzyitm2ztzfo2z7lttxwgt7eq("__grizzle__NGates".t__rfvaqbmmwhm2y62f5jwllcbk2ly2rsx3kvydcuext3kcwzdbsada[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".w__ndpidamr3ddu6zyswq7j3kg6r2tvzyitm2ztzfo2z7lttxwgt7eq("__grizzle__NGates".t__rfvaqbmmwhm2y62f5jwllcbk2ly2rsx3kvydcuext3kcwzdbsada[]) TO "r__NGates__visitor";
ALTER FUNCTION "__grizzle__NGates".w__ndpidamr3ddu6zyswq7j3kg6r2tvzyitm2ztzfo2z7lttxwgt7eq("__grizzle__NGates".t__rfvaqbmmwhm2y62f5jwllcbk2ly2rsx3kvydcuext3kcwzdbsada[]) OWNER TO "w__NGates__visitor";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
CREATE FUNCTION "__grizzle__NGates".w__xio7llmijnla2qhs45kdmlplwuxhqdn2ct5twrqhgwteabi2d33q(p__1 "NGates"."ItemId"[], p__2 text[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__constraint text;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tBEGIN\n\t\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\t\tINSERT INTO "NGates"."Tag" AS g__1 ("item", "tag") SELECT * FROM (SELECT g__0."item" AS "item", g__0."tag" AS "tag" FROM unnest($1, $2) AS g__0("item", "tag") ORDER BY g__0."item", g__0."tag" OFFSET 0) AS q__2 ON CONFLICT ("item", "tag") DO NOTHING;\n\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\tEXCEPTION WHEN foreign_key_violation THEN\n\t\tGET STACKED DIAGNOSTICS __constraint = CONSTRAINT_NAME;\n\t\tIF __constraint = E''taggedItem'' THEN\n\t\t\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "NGates"."Item__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\t\t\tSELECT coalesce(array_agg(DISTINCT ROW(__v."item", __v."tag")::text ORDER BY ROW(__v."item", __v."tag")::text), ''{}'') INTO __keys FROM (SELECT g__0."item" AS "item", g__0."tag" AS "tag" FROM unnest($1, $2) AS g__0("item", "tag") WHERE NOT EXISTS (SELECT 1 FROM "NGates"."Item" AS g__1 WHERE g__1."id" = g__0."item") OFFSET 0) AS __v;\n\t\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''23503'', CONSTRAINT = E''taggedItem'', MESSAGE = E''taggedItem'', DETAIL = __keys::text;\n\t\tEND IF;\n\t\tRAISE;\n\tEND;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__NGates".w__xio7llmijnla2qhs45kdmlplwuxhqdn2ct5twrqhgwteabi2d33q("NGates"."ItemId"[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".w__xio7llmijnla2qhs45kdmlplwuxhqdn2ct5twrqhgwteabi2d33q("NGates"."ItemId"[], text[]) TO "r__NGates__visitor";
ALTER FUNCTION "__grizzle__NGates".w__xio7llmijnla2qhs45kdmlplwuxhqdn2ct5twrqhgwteabi2d33q("NGates"."ItemId"[], text[]) OWNER TO "w__NGates__visitor";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CREATE FUNCTION "__grizzle__NGates".w__wbz4cm762r3mkco4cir3oqsx4xx7gp5poznub7vph4nixqyihdka(p__1 "NGates"."ItemId"[], p__2 text[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__constraint text;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tBEGIN\n\t\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\t\tINSERT INTO "NGates"."Tag" AS g__1 ("item", "tag") SELECT * FROM (SELECT g__0."item" AS "item", g__0."tag" AS "tag" FROM unnest($1, $2) AS g__0("item", "tag") ORDER BY g__0."item", g__0."tag" OFFSET 0) AS q__2 ON CONFLICT DO NOTHING;\n\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\tEXCEPTION WHEN foreign_key_violation THEN\n\t\tGET STACKED DIAGNOSTICS __constraint = CONSTRAINT_NAME;\n\t\tIF __constraint = E''taggedItem'' THEN\n\t\t\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "NGates"."Item__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\t\t\tSELECT coalesce(array_agg(DISTINCT ROW(__v."item", __v."tag")::text ORDER BY ROW(__v."item", __v."tag")::text), ''{}'') INTO __keys FROM (SELECT g__0."item" AS "item", g__0."tag" AS "tag" FROM unnest($1, $2) AS g__0("item", "tag") WHERE NOT EXISTS (SELECT 1 FROM "NGates"."Item" AS g__1 WHERE g__1."id" = g__0."item") OFFSET 0) AS __v;\n\t\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''23503'', CONSTRAINT = E''taggedItem'', MESSAGE = E''taggedItem'', DETAIL = __keys::text;\n\t\tEND IF;\n\t\tRAISE;\n\tEND;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__NGates".w__wbz4cm762r3mkco4cir3oqsx4xx7gp5poznub7vph4nixqyihdka("NGates"."ItemId"[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".w__wbz4cm762r3mkco4cir3oqsx4xx7gp5poznub7vph4nixqyihdka("NGates"."ItemId"[], text[]) TO "r__NGates__visitor";
ALTER FUNCTION "__grizzle__NGates".w__wbz4cm762r3mkco4cir3oqsx4xx7gp5poznub7vph4nixqyihdka("NGates"."ItemId"[], text[]) OWNER TO "w__NGates__visitor";
>>>>>>> 68786c0ce7d1f583a09824a8bbc754e0b4f85675:compiler/lower/test/golden/gated/web.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__NGates" FROM "w__NGates__visitor";
REVOKE "w__NGates__visitor" FROM CURRENT_USER;
GRANT "w__NGates__member" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__NGates" TO "w__NGates__member";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 52f349db3dd425ebe5af6aeddfcc1957f4c15174:.jjconflict-side-1/compiler/lower/test/golden/gated/web.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__NGates".w__rg6aj35ts5xfw3uhy67xuhtuljtb2h2tldefz56vziru5bnx5ubq(p__1 "__grizzle__NGates".t__hsouvqurwnshurg65n2k422phyae2pfebcqe4j3x5hkarb4m3yqq[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF NOT ("__grizzle__NGates"."cw__Staff__role"() IN (E''admin''::text, E''editor''::text)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''GZ004'', MESSAGE = ''grizzle: the caller does not meet the program''''s gate'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "NGates"."Item" AS g__1 ("id", "title") SELECT * FROM (SELECT g__0."id" AS "id", g__0."title" AS "title" FROM unnest($1) AS g__0("id", "title") ORDER BY g__0."id" OFFSET 0) AS q__2 ON CONFLICT ("id") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "NGates"."Item__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."id")::text ORDER BY ROW(__v."id")::text), ''{}'') INTO __keys FROM (SELECT g__0."id" AS "id" FROM unnest($1) AS g__0("id", "title") JOIN "NGates"."Item" AS g__1 ON g__1."id" = g__0."id" AND g__1."title" <> g__0."title" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Item__pkey'', MESSAGE = E''Item__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__NGates".w__rg6aj35ts5xfw3uhy67xuhtuljtb2h2tldefz56vziru5bnx5ubq("__grizzle__NGates".t__hsouvqurwnshurg65n2k422phyae2pfebcqe4j3x5hkarb4m3yqq[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".w__rg6aj35ts5xfw3uhy67xuhtuljtb2h2tldefz56vziru5bnx5ubq("__grizzle__NGates".t__hsouvqurwnshurg65n2k422phyae2pfebcqe4j3x5hkarb4m3yqq[]) TO "r__NGates__member";
ALTER FUNCTION "__grizzle__NGates".w__rg6aj35ts5xfw3uhy67xuhtuljtb2h2tldefz56vziru5bnx5ubq("__grizzle__NGates".t__hsouvqurwnshurg65n2k422phyae2pfebcqe4j3x5hkarb4m3yqq[]) OWNER TO "w__NGates__member";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
CREATE FUNCTION "__grizzle__NGates".w__ytpyqco4hszkbbkg6llvipbce6kqumijnrbbsfr5mivdnwjtreaq(p__1 "NGates"."ItemId"[], p__2 text[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF NOT ("__grizzle__NGates"."cw__Staff__role"() IN (E''admin''::text, E''editor''::text)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''GZ004'', MESSAGE = ''grizzle: the caller does not meet the program''''s gate'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "NGates"."Item" AS g__1 ("id", "title") SELECT * FROM (SELECT g__0."id" AS "id", g__0."title" AS "title" FROM unnest($1, $2) AS g__0("id", "title") ORDER BY g__0."id" OFFSET 0) AS q__2 ON CONFLICT ("id") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "NGates"."Item__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."id")::text ORDER BY ROW(__v."id")::text), ''{}'') INTO __keys FROM (SELECT g__0."id" AS "id" FROM unnest($1, $2) AS g__0("id", "title") JOIN "NGates"."Item" AS g__1 ON g__1."id" = g__0."id" AND g__1."title" <> g__0."title" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Item__pkey'', MESSAGE = E''Item__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__NGates".w__ytpyqco4hszkbbkg6llvipbce6kqumijnrbbsfr5mivdnwjtreaq("NGates"."ItemId"[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".w__ytpyqco4hszkbbkg6llvipbce6kqumijnrbbsfr5mivdnwjtreaq("NGates"."ItemId"[], text[]) TO "r__NGates__member";
ALTER FUNCTION "__grizzle__NGates".w__ytpyqco4hszkbbkg6llvipbce6kqumijnrbbsfr5mivdnwjtreaq("NGates"."ItemId"[], text[]) OWNER TO "w__NGates__member";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
CREATE FUNCTION "__grizzle__NGates".w__6l7knov6mktgaushpurho7ky42m7hup3bmxfsthhnls3gi2wb26q(p__1 "NGates"."ItemId"[], p__2 text[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF NOT ("__grizzle__NGates"."cw__Staff__role"() IN (E''admin''::text, E''editor''::text)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''GZ004'', MESSAGE = ''grizzle: the caller does not meet the program''''s gate'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "NGates"."Item" AS g__1 ("id", "title") SELECT * FROM (SELECT g__0."id" AS "id", g__0."title" AS "title" FROM unnest($1, $2) AS g__0("id", "title") ORDER BY g__0."id" OFFSET 0) AS q__2 ON CONFLICT DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "NGates"."Item__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."id")::text ORDER BY ROW(__v."id")::text), ''{}'') INTO __keys FROM (SELECT g__0."id" AS "id" FROM unnest($1, $2) AS g__0("id", "title") JOIN "NGates"."Item" AS g__1 ON g__1."id" = g__0."id" AND g__1."title" <> g__0."title" OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Item__pkey'', MESSAGE = E''Item__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__NGates".w__6l7knov6mktgaushpurho7ky42m7hup3bmxfsthhnls3gi2wb26q("NGates"."ItemId"[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__NGates".w__6l7knov6mktgaushpurho7ky42m7hup3bmxfsthhnls3gi2wb26q("NGates"."ItemId"[], text[]) TO "r__NGates__member";
ALTER FUNCTION "__grizzle__NGates".w__6l7knov6mktgaushpurho7ky42m7hup3bmxfsthhnls3gi2wb26q("NGates"."ItemId"[], text[]) OWNER TO "w__NGates__member";
>>>>>>> 68786c0ce7d1f583a09824a8bbc754e0b4f85675:compiler/lower/test/golden/gated/web.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__NGates" FROM "w__NGates__member";
REVOKE "w__NGates__member" FROM CURRENT_USER;
