CREATE ROLE "r__CheckPulls__check_loader_loader" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__CheckPulls__check_loader_loader" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "r__CheckPulls__check_reader_reader" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "w__CheckPulls__check_reader_reader" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE "l__CheckPulls__check_loader" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 8;
ALTER ROLE "l__CheckPulls__check_loader" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__CheckPulls__check_loader" SET TimeZone = 'UTC';
ALTER ROLE "l__CheckPulls__check_loader" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__CheckPulls__check_loader" SET IntervalStyle = 'postgres';
ALTER ROLE "l__CheckPulls__check_loader" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__CheckPulls__check_loader''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__CheckPulls__check_loader'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
GRANT "r__CheckPulls__check_loader_loader" TO "l__CheckPulls__check_loader" WITH INHERIT FALSE, SET TRUE;
CREATE ROLE "l__CheckPulls__check_reader" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 8;
ALTER ROLE "l__CheckPulls__check_reader" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__CheckPulls__check_reader" SET TimeZone = 'UTC';
ALTER ROLE "l__CheckPulls__check_reader" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__CheckPulls__check_reader" SET IntervalStyle = 'postgres';
ALTER ROLE "l__CheckPulls__check_reader" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__CheckPulls__check_reader''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__CheckPulls__check_reader'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
GRANT "r__CheckPulls__check_reader_reader" TO "l__CheckPulls__check_reader" WITH INHERIT FALSE, SET TRUE;
CREATE SCHEMA "__grizzle__CheckPulls";
CREATE ROLE "CheckPulls__internals" NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA "__grizzle__CheckPulls" TO "CheckPulls__internals";
CREATE TABLE "__grizzle__CheckPulls".contract (id bytea CONSTRAINT id__not_null NOT NULL, CONSTRAINT contract__pkey PRIMARY KEY (id), CONSTRAINT contract__id__check CHECK (pg_catalog.octet_length(id) = 32)) USING heap;
CREATE TABLE "__grizzle__CheckPulls".contract_member (contract bytea CONSTRAINT contract__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT contract_member__pkey PRIMARY KEY (contract, login), CONSTRAINT contract_member__member__check CHECK (pg_catalog.octet_length(member) = 32)) USING heap;
CREATE TABLE "__grizzle__CheckPulls".generation (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT generation__pkey PRIMARY KEY (ordinal), CONSTRAINT generation__folder__key UNIQUE (folder), CONSTRAINT generation__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__CheckPulls".migration_history (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, file text CONSTRAINT file__not_null NOT NULL, digest bytea CONSTRAINT digest__not_null NOT NULL, CONSTRAINT migration_history__pkey PRIMARY KEY (ordinal), CONSTRAINT migration_history__folder__file__key UNIQUE (folder, file), CONSTRAINT migration_history__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__CheckPulls".installation (id bool CONSTRAINT id__not_null NOT NULL, state text CONSTRAINT state__not_null NOT NULL, advice_mode text CONSTRAINT advice_mode__not_null NOT NULL, CONSTRAINT installation__pkey PRIMARY KEY (id), CONSTRAINT installation__id__check CHECK (id), CONSTRAINT installation__state__check CHECK (state IN (E'ready', E'migrating')), CONSTRAINT installation__advice_mode__check CHECK (advice_mode IN (E'Off', E'On'))) USING heap;
CREATE TABLE "__grizzle__CheckPulls".accepted_contract (contract bytea CONSTRAINT contract__not_null NOT NULL, CONSTRAINT accepted_contract__pkey PRIMARY KEY (contract)) USING heap;
CREATE TABLE "__grizzle__CheckPulls".binding_lease (deployment text CONSTRAINT deployment__not_null NOT NULL, login text CONSTRAINT login__not_null NOT NULL, member bytea CONSTRAINT member__not_null NOT NULL, CONSTRAINT binding_lease__pkey PRIMARY KEY (deployment, login, member)) USING heap;
CREATE TABLE "__grizzle__CheckPulls".plan_verdict (mode text CONSTRAINT mode__not_null NOT NULL, statement text CONSTRAINT statement__not_null NOT NULL, verdict text CONSTRAINT verdict__not_null NOT NULL, notes text[] CONSTRAINT notes__not_null NOT NULL, CONSTRAINT plan_verdict__pkey PRIMARY KEY (mode, statement)) USING heap;
CREATE TABLE "__grizzle__CheckPulls".cache_probe (id bool CONSTRAINT id__not_null NOT NULL, n int8 CONSTRAINT n__not_null NOT NULL, CONSTRAINT cache_probe__pkey PRIMARY KEY (id), CONSTRAINT cache_probe__id__check CHECK (id)) USING heap;
ALTER TABLE "__grizzle__CheckPulls".contract_member ADD CONSTRAINT contract_member__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__CheckPulls".contract (id);
ALTER TABLE "__grizzle__CheckPulls".generation ADD CONSTRAINT generation__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__CheckPulls".contract (id);
ALTER TABLE "__grizzle__CheckPulls".migration_history ADD CONSTRAINT migration_history__folder__fkey FOREIGN KEY (folder) REFERENCES "__grizzle__CheckPulls".generation (folder);
ALTER TABLE "__grizzle__CheckPulls".accepted_contract ADD CONSTRAINT accepted_contract__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__CheckPulls".contract (id);
GRANT SELECT (state) ON TABLE "__grizzle__CheckPulls".installation TO "CheckPulls__internals";
GRANT SELECT (advice_mode) ON TABLE "__grizzle__CheckPulls".installation TO "CheckPulls__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__CheckPulls".accepted_contract TO "CheckPulls__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__CheckPulls".contract_member TO "CheckPulls__internals";
GRANT SELECT (login) ON TABLE "__grizzle__CheckPulls".contract_member TO "CheckPulls__internals";
GRANT SELECT (member) ON TABLE "__grizzle__CheckPulls".contract_member TO "CheckPulls__internals";
GRANT SELECT (contract) ON TABLE "__grizzle__CheckPulls".generation TO "CheckPulls__internals";
GRANT SELECT (deployment) ON TABLE "__grizzle__CheckPulls".binding_lease TO "CheckPulls__internals";
GRANT SELECT (login) ON TABLE "__grizzle__CheckPulls".binding_lease TO "CheckPulls__internals";
GRANT SELECT (member) ON TABLE "__grizzle__CheckPulls".binding_lease TO "CheckPulls__internals";
GRANT INSERT (deployment) ON TABLE "__grizzle__CheckPulls".binding_lease TO "CheckPulls__internals";
GRANT INSERT (login) ON TABLE "__grizzle__CheckPulls".binding_lease TO "CheckPulls__internals";
GRANT INSERT (member) ON TABLE "__grizzle__CheckPulls".binding_lease TO "CheckPulls__internals";
GRANT SELECT (n) ON TABLE "__grizzle__CheckPulls".cache_probe TO "CheckPulls__internals";
GRANT UPDATE (n) ON TABLE "__grizzle__CheckPulls".cache_probe TO "CheckPulls__internals";
GRANT SELECT (mode) ON TABLE "__grizzle__CheckPulls".plan_verdict TO "CheckPulls__internals";
GRANT SELECT (statement) ON TABLE "__grizzle__CheckPulls".plan_verdict TO "CheckPulls__internals";
GRANT SELECT (verdict) ON TABLE "__grizzle__CheckPulls".plan_verdict TO "CheckPulls__internals";
GRANT SELECT (notes) ON TABLE "__grizzle__CheckPulls".plan_verdict TO "CheckPulls__internals";
GRANT INSERT (mode) ON TABLE "__grizzle__CheckPulls".plan_verdict TO "CheckPulls__internals";
GRANT INSERT (statement) ON TABLE "__grizzle__CheckPulls".plan_verdict TO "CheckPulls__internals";
GRANT INSERT (verdict) ON TABLE "__grizzle__CheckPulls".plan_verdict TO "CheckPulls__internals";
GRANT INSERT (notes) ON TABLE "__grizzle__CheckPulls".plan_verdict TO "CheckPulls__internals";
GRANT UPDATE (verdict) ON TABLE "__grizzle__CheckPulls".plan_verdict TO "CheckPulls__internals";
GRANT UPDATE (notes) ON TABLE "__grizzle__CheckPulls".plan_verdict TO "CheckPulls__internals";
GRANT "CheckPulls__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__CheckPulls" TO "CheckPulls__internals";
CREATE FUNCTION "__grizzle__CheckPulls".fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__CheckPulls".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__CheckPulls".accepted_contract AS g__1, "__grizzle__CheckPulls".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__CheckPulls".fence(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__CheckPulls".fence(bytea) TO "l__CheckPulls__check_loader";
GRANT EXECUTE ON FUNCTION "__grizzle__CheckPulls".fence(bytea) TO "l__CheckPulls__check_reader";
ALTER FUNCTION "__grizzle__CheckPulls".fence(bytea) OWNER TO "CheckPulls__internals";
REVOKE CREATE ON SCHEMA "__grizzle__CheckPulls" FROM "CheckPulls__internals";
REVOKE "CheckPulls__internals" FROM CURRENT_USER;
GRANT "CheckPulls__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__CheckPulls" TO "CheckPulls__internals";
CREATE FUNCTION "__grizzle__CheckPulls".lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\n\tINSERT INTO "__grizzle__CheckPulls".binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\n\tIF NOT EXISTS (SELECT true FROM "__grizzle__CheckPulls".installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM "__grizzle__CheckPulls".accepted_contract AS g__1, "__grizzle__CheckPulls".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__CheckPulls".lease_binding(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__CheckPulls".lease_binding(text, bytea) TO "l__CheckPulls__check_loader";
GRANT EXECUTE ON FUNCTION "__grizzle__CheckPulls".lease_binding(text, bytea) TO "l__CheckPulls__check_reader";
ALTER FUNCTION "__grizzle__CheckPulls".lease_binding(text, bytea) OWNER TO "CheckPulls__internals";
REVOKE CREATE ON SCHEMA "__grizzle__CheckPulls" FROM "CheckPulls__internals";
REVOKE "CheckPulls__internals" FROM CURRENT_USER;
GRANT "CheckPulls__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__CheckPulls" TO "CheckPulls__internals";
CREATE FUNCTION "__grizzle__CheckPulls".diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN g__3.c__0 THEN E''Behind'' WHEN g__4.c__0 THEN E''Migrated'' ELSE E''NotInstalled'' END FROM "__grizzle__CheckPulls".installation AS g__0, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__CheckPulls".accepted_contract AS g__1, "__grizzle__CheckPulls".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__3, (SELECT count(*) > 0 AS c__0 FROM "__grizzle__CheckPulls".generation AS g__1, "__grizzle__CheckPulls".contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__4';
REVOKE ALL ON FUNCTION "__grizzle__CheckPulls".diagnose(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__CheckPulls".diagnose(bytea) TO "l__CheckPulls__check_loader";
GRANT EXECUTE ON FUNCTION "__grizzle__CheckPulls".diagnose(bytea) TO "l__CheckPulls__check_reader";
ALTER FUNCTION "__grizzle__CheckPulls".diagnose(bytea) OWNER TO "CheckPulls__internals";
REVOKE CREATE ON SCHEMA "__grizzle__CheckPulls" FROM "CheckPulls__internals";
REVOKE "CheckPulls__internals" FROM CURRENT_USER;
GRANT "CheckPulls__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__CheckPulls" TO "CheckPulls__internals";
CREATE FUNCTION "__grizzle__CheckPulls".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__CheckPulls".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__CheckPulls".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__CheckPulls".handshake() TO "l__CheckPulls__check_loader";
GRANT EXECUTE ON FUNCTION "__grizzle__CheckPulls".handshake() TO "l__CheckPulls__check_reader";
ALTER FUNCTION "__grizzle__CheckPulls".handshake() OWNER TO "CheckPulls__internals";
REVOKE CREATE ON SCHEMA "__grizzle__CheckPulls" FROM "CheckPulls__internals";
REVOKE "CheckPulls__internals" FROM CURRENT_USER;
GRANT "CheckPulls__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__CheckPulls" TO "CheckPulls__internals";
CREATE FUNCTION "__grizzle__CheckPulls".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__CheckPulls".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
REVOKE ALL ON FUNCTION "__grizzle__CheckPulls".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__CheckPulls".cache_probe_bump() TO "l__CheckPulls__check_loader";
GRANT EXECUTE ON FUNCTION "__grizzle__CheckPulls".cache_probe_bump() TO "l__CheckPulls__check_reader";
ALTER FUNCTION "__grizzle__CheckPulls".cache_probe_bump() OWNER TO "CheckPulls__internals";
REVOKE CREATE ON SCHEMA "__grizzle__CheckPulls" FROM "CheckPulls__internals";
REVOKE "CheckPulls__internals" FROM CURRENT_USER;
GRANT "CheckPulls__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__CheckPulls" TO "CheckPulls__internals";
CREATE FUNCTION "__grizzle__CheckPulls".record_plan_verdict(p__0 text, p__1 text, p__2 text, p__3 text[]) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'INSERT INTO "__grizzle__CheckPulls".plan_verdict AS g__0 (mode, statement, verdict, notes) VALUES (p__0, p__1, p__2, p__3) ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes RETURNING true';
REVOKE ALL ON FUNCTION "__grizzle__CheckPulls".record_plan_verdict(text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__CheckPulls".record_plan_verdict(text, text, text, text[]) TO "l__CheckPulls__check_loader";
GRANT EXECUTE ON FUNCTION "__grizzle__CheckPulls".record_plan_verdict(text, text, text, text[]) TO "l__CheckPulls__check_reader";
ALTER FUNCTION "__grizzle__CheckPulls".record_plan_verdict(text, text, text, text[]) OWNER TO "CheckPulls__internals";
REVOKE CREATE ON SCHEMA "__grizzle__CheckPulls" FROM "CheckPulls__internals";
REVOKE "CheckPulls__internals" FROM CURRENT_USER;
CREATE FUNCTION "__grizzle__CheckPulls".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY INVOKER AS E'BEGIN\n\tUPDATE "__grizzle__CheckPulls".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E''ready'' OR p__1 = E''ready'');\n\tIF NOT FOUND THEN\n\t\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\n\tEND IF;\n\tRETURN true;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__CheckPulls".transition(text, text) FROM PUBLIC;
CREATE VIEW "__grizzle__CheckPulls".call_gate WITH (security_barrier = true) AS SELECT true FROM "__grizzle__CheckPulls".accepted_contract AS g__0 WHERE false;
GRANT USAGE ON SCHEMA "__grizzle__CheckPulls" TO "l__CheckPulls__check_loader";
GRANT SELECT (n) ON TABLE "__grizzle__CheckPulls".cache_probe TO "l__CheckPulls__check_loader";
GRANT SELECT ON TABLE "__grizzle__CheckPulls".call_gate TO "l__CheckPulls__check_loader";
GRANT USAGE ON SCHEMA "__grizzle__CheckPulls" TO "l__CheckPulls__check_reader";
GRANT SELECT (n) ON TABLE "__grizzle__CheckPulls".cache_probe TO "l__CheckPulls__check_reader";
GRANT SELECT ON TABLE "__grizzle__CheckPulls".call_gate TO "l__CheckPulls__check_reader";
CREATE SCHEMA "Checks";
CREATE SCHEMA "CheckPulls";
CREATE DOMAIN "Checks"."Check" AS int2 NOT NULL CONSTRAINT "live__check" CHECK (VALUE = ANY (ARRAY[0, 1, 2, 3, 4]::int2[]));
CREATE DOMAIN "Checks"."Code" AS int2 NOT NULL CONSTRAINT "live__check" CHECK (VALUE = ANY (ARRAY[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]::int2[]));
CREATE DOMAIN "Checks"."GateGrade" AS int2 NOT NULL CONSTRAINT "live__check" CHECK (VALUE = ANY (ARRAY[0, 1, 2, 3, 4, 5, 6, 7, 8]::int2[]));
CREATE DOMAIN "Checks"."PullKind" AS int2 NOT NULL CONSTRAINT "live__check" CHECK (VALUE = ANY (ARRAY[0, 1, 2]::int2[]));
CREATE DOMAIN "Checks"."RecordRefusal" AS int2 NOT NULL CONSTRAINT "live__check" CHECK (VALUE = ANY (ARRAY[0, 1, 2]::int2[]));
CREATE TABLE "Checks"."Refusal" ("check" "Checks"."Check" CONSTRAINT "check__not_null" NOT NULL, "code" "Checks"."Code" CONSTRAINT "code__not_null" NOT NULL, "digest" bytea CONSTRAINT "digest__not_null" NOT NULL, "path" text CONSTRAINT "path__not_null" NOT NULL, "why" text CONSTRAINT "why__not_null" NOT NULL, CONSTRAINT "Refusal__pkey" PRIMARY KEY ("digest", "check", "code", "path"), CONSTRAINT "in_8" CHECK ("check" = 0::"Checks"."Check" AND "code" = 7::"Checks"."Code" OR "check" = 0::"Checks"."Check" AND "code" = 8::"Checks"."Code" OR "check" = 0::"Checks"."Check" AND "code" = 9::"Checks"."Code" OR "check" = 0::"Checks"."Check" AND "code" = 10::"Checks"."Code" OR "check" = 0::"Checks"."Check" AND "code" = 11::"Checks"."Code" OR "check" = 1::"Checks"."Check" AND "code" = 3::"Checks"."Code" OR "check" = 2::"Checks"."Check" AND "code" = 0::"Checks"."Code" OR "check" = 3::"Checks"."Check" AND "code" = 1::"Checks"."Code" OR "check" = 3::"Checks"."Check" AND "code" = 2::"Checks"."Code" OR "check" = 4::"Checks"."Check" AND "code" = 4::"Checks"."Code" OR "check" = 4::"Checks"."Check" AND "code" = 5::"Checks"."Code" OR "check" = 4::"Checks"."Check" AND "code" = 6::"Checks"."Code" OR "check" = 4::"Checks"."Check" AND "code" = 12::"Checks"."Code" OR "check" = 4::"Checks"."Check" AND "code" = 13::"Checks"."Code"), CONSTRAINT "digest__sha256__check" CHECK (pg_catalog.octet_length("digest") = 32), CONSTRAINT "path__bytes__check" CHECK (pg_catalog.octet_length("path") <= 256), CONSTRAINT "path__pattern__check" CHECK ("path" ~ E'^[\\u002D-\\u0039\\u0041-\\u005B\\u005D\\u0061-\\u007A]*$'), CONSTRAINT "why__nfc__check" CHECK ("why" IS NFC NORMALIZED), CONSTRAINT "why__pattern__check" CHECK ("why" ~ E'^[\\u0001-\\uD7FF\\uE000-\\U0010FFFF]+$')) USING heap;
CREATE TABLE "Checks"."Ran" ("check" "Checks"."Check" CONSTRAINT "check__not_null" NOT NULL, "digest" bytea CONSTRAINT "digest__not_null" NOT NULL, CONSTRAINT "Ran__pkey" PRIMARY KEY ("digest", "check"), CONSTRAINT "digest__sha256__check" CHECK (pg_catalog.octet_length("digest") = 32)) USING heap;
CREATE TABLE "Checks"."SubjectGate" ("digest" bytea CONSTRAINT "digest__not_null" NOT NULL, "grade" "Checks"."GateGrade" CONSTRAINT "grade__not_null" NOT NULL, CONSTRAINT "SubjectGate__pkey" PRIMARY KEY ("digest"), CONSTRAINT "digest__sha256__check" CHECK (pg_catalog.octet_length("digest") = 32)) USING heap;
CREATE TABLE "Checks"."PullTest" ("digest" bytea CONSTRAINT "digest__not_null" NOT NULL, "registry" bytea CONSTRAINT "registry__not_null" NOT NULL, "source" int8 CONSTRAINT "source__not_null" NOT NULL, "store" text CONSTRAINT "store__not_null" NOT NULL, "test" text CONSTRAINT "test__not_null" NOT NULL, CONSTRAINT "PullTest__pkey" PRIMARY KEY ("store", "source", "test"), CONSTRAINT "digest__sha256__check" CHECK (pg_catalog.octet_length("digest") = 32), CONSTRAINT "registry__sha256__check" CHECK (pg_catalog.octet_length("registry") = 32), CONSTRAINT "source__natural__check" CHECK ("source" >= 0), CONSTRAINT "store__bytes__check" CHECK (pg_catalog.octet_length("store") <= 63), CONSTRAINT "store__pattern__check" CHECK ("store" ~ E'^[\\u0061-\\u007A][\\u002D\\u0030-\\u0039\\u0061-\\u007A]{0,62}$'), CONSTRAINT "test__bytes__check" CHECK (pg_catalog.octet_length("test") <= 256), CONSTRAINT "test__pattern__check" CHECK ("test" ~ E'^[\\u002D-\\u002E\\u0030-\\u0039\\u0041-\\u005A\\u005F\\u0061-\\u007A]+$')) USING heap;
CREATE TABLE "Checks"."Subject" ("digest" bytea CONSTRAINT "digest__not_null" NOT NULL, "registry" bytea CONSTRAINT "registry__not_null" NOT NULL, "test" text CONSTRAINT "test__not_null" NOT NULL, CONSTRAINT "Subject__pkey" PRIMARY KEY ("digest"), CONSTRAINT "Subject__in_2__key" UNIQUE ("digest", "test", "registry"), CONSTRAINT "digest__sha256__check" CHECK (pg_catalog.octet_length("digest") = 32), CONSTRAINT "registry__sha256__check" CHECK (pg_catalog.octet_length("registry") = 32), CONSTRAINT "test__bytes__check" CHECK (pg_catalog.octet_length("test") <= 256), CONSTRAINT "test__pattern__check" CHECK ("test" ~ E'^[\\u002D-\\u002E\\u0030-\\u0039\\u0041-\\u005A\\u005F\\u0061-\\u007A]+$')) USING heap;
CREATE TABLE "Checks"."Pull" ("kind" "Checks"."PullKind" CONSTRAINT "kind__not_null" NOT NULL, "registry" bytea CONSTRAINT "registry__not_null" NOT NULL, "source" int8 CONSTRAINT "source__not_null" NOT NULL, "store" text CONSTRAINT "store__not_null" NOT NULL, CONSTRAINT "Pull__pkey" PRIMARY KEY ("store", "source"), CONSTRAINT "Pull__in_1__key" UNIQUE ("store", "source", "registry"), CONSTRAINT "registry__sha256__check" CHECK (pg_catalog.octet_length("registry") = 32), CONSTRAINT "source__natural__check" CHECK ("source" >= 0), CONSTRAINT "store__bytes__check" CHECK (pg_catalog.octet_length("store") <= 63), CONSTRAINT "store__pattern__check" CHECK ("store" ~ E'^[\\u0061-\\u007A][\\u002D\\u0030-\\u0039\\u0061-\\u007A]{0,62}$')) USING heap;
CREATE TABLE "Checks"."PullDone" ("refused" int8 CONSTRAINT "refused__not_null" NOT NULL, "source" int8 CONSTRAINT "source__not_null" NOT NULL, "store" text CONSTRAINT "store__not_null" NOT NULL, "tests" int8 CONSTRAINT "tests__not_null" NOT NULL, CONSTRAINT "PullDone__pkey" PRIMARY KEY ("store", "source"), CONSTRAINT "refused__natural__check" CHECK ("refused" >= 0), CONSTRAINT "source__natural__check" CHECK ("source" >= 0), CONSTRAINT "store__bytes__check" CHECK (pg_catalog.octet_length("store") <= 63), CONSTRAINT "store__pattern__check" CHECK ("store" ~ E'^[\\u0061-\\u007A][\\u002D\\u0030-\\u0039\\u0061-\\u007A]{0,62}$'), CONSTRAINT "tests__natural__check" CHECK ("tests" >= 0)) USING heap;
ALTER TABLE "Checks"."Refusal" ADD CONSTRAINT "in_7" FOREIGN KEY ("digest", "check") REFERENCES "Checks"."Ran" ("digest", "check");
ALTER TABLE "Checks"."Ran" ADD CONSTRAINT "in_6" FOREIGN KEY ("digest") REFERENCES "Checks"."Subject" ("digest");
ALTER TABLE "Checks"."SubjectGate" ADD CONSTRAINT "in_5" FOREIGN KEY ("digest") REFERENCES "Checks"."Subject" ("digest");
ALTER TABLE "Checks"."PullTest" ADD CONSTRAINT "in_1" FOREIGN KEY ("store", "source", "registry") REFERENCES "Checks"."Pull" ("store", "source", "registry");
ALTER TABLE "Checks"."PullTest" ADD CONSTRAINT "in_2" FOREIGN KEY ("digest", "test", "registry") REFERENCES "Checks"."Subject" ("digest", "test", "registry");
ALTER TABLE "Checks"."PullDone" ADD CONSTRAINT "in_0" FOREIGN KEY ("store", "source") REFERENCES "Checks"."Pull" ("store", "source");
ALTER TABLE "Checks"."Pull" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Checks"."PullDone" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Checks"."PullTest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Checks"."Ran" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Checks"."Refusal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Checks"."Subject" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Checks"."SubjectGate" ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA "Checks" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("kind") ON TABLE "Checks"."Pull" TO "r__CheckPulls__check_loader_loader";
GRANT SELECT ("registry") ON TABLE "Checks"."Pull" TO "r__CheckPulls__check_loader_loader";
GRANT SELECT ("source") ON TABLE "Checks"."Pull" TO "r__CheckPulls__check_loader_loader";
GRANT SELECT ("store") ON TABLE "Checks"."Pull" TO "r__CheckPulls__check_loader_loader";
CREATE POLICY "check_loader_loader__select__policy" ON "Checks"."Pull" AS PERMISSIVE FOR SELECT TO "r__CheckPulls__check_loader_loader" USING (true);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
GRANT SELECT ("kind") ON TABLE "Checks"."Pull" TO "w__CheckPulls__check_loader_loader";
GRANT SELECT ("registry") ON TABLE "Checks"."Pull" TO "w__CheckPulls__check_loader_loader";
GRANT SELECT ("source") ON TABLE "Checks"."Pull" TO "w__CheckPulls__check_loader_loader";
GRANT SELECT ("store") ON TABLE "Checks"."Pull" TO "w__CheckPulls__check_loader_loader";
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT SELECT ("store") ON TABLE "Checks"."Pull" TO "w__CheckPulls__check_loader_loader";
GRANT SELECT ("source") ON TABLE "Checks"."Pull" TO "w__CheckPulls__check_loader_loader";
GRANT SELECT ("kind") ON TABLE "Checks"."Pull" TO "w__CheckPulls__check_loader_loader";
GRANT SELECT ("registry") ON TABLE "Checks"."Pull" TO "w__CheckPulls__check_loader_loader";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE POLICY "check_loader_loader__writer_select__policy" ON "Checks"."Pull" AS PERMISSIVE FOR SELECT TO "w__CheckPulls__check_loader_loader" USING (true);
GRANT INSERT ("kind") ON TABLE "Checks"."Pull" TO "w__CheckPulls__check_loader_loader";
GRANT INSERT ("registry") ON TABLE "Checks"."Pull" TO "w__CheckPulls__check_loader_loader";
GRANT INSERT ("source") ON TABLE "Checks"."Pull" TO "w__CheckPulls__check_loader_loader";
GRANT INSERT ("store") ON TABLE "Checks"."Pull" TO "w__CheckPulls__check_loader_loader";
CREATE POLICY "check_loader_loader__insert__policy" ON "Checks"."Pull" AS PERMISSIVE FOR INSERT TO "w__CheckPulls__check_loader_loader" WITH CHECK (true);
GRANT SELECT ("refused") ON TABLE "Checks"."PullDone" TO "r__CheckPulls__check_loader_loader";
GRANT SELECT ("source") ON TABLE "Checks"."PullDone" TO "r__CheckPulls__check_loader_loader";
GRANT SELECT ("store") ON TABLE "Checks"."PullDone" TO "r__CheckPulls__check_loader_loader";
GRANT SELECT ("tests") ON TABLE "Checks"."PullDone" TO "r__CheckPulls__check_loader_loader";
CREATE POLICY "check_loader_loader__select__policy" ON "Checks"."PullDone" AS PERMISSIVE FOR SELECT TO "r__CheckPulls__check_loader_loader" USING (true);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT SELECT ("refused") ON TABLE "Checks"."PullDone" TO "w__CheckPulls__check_loader_loader";
GRANT SELECT ("source") ON TABLE "Checks"."PullDone" TO "w__CheckPulls__check_loader_loader";
GRANT SELECT ("store") ON TABLE "Checks"."PullDone" TO "w__CheckPulls__check_loader_loader";
GRANT SELECT ("tests") ON TABLE "Checks"."PullDone" TO "w__CheckPulls__check_loader_loader";
CREATE POLICY "check_loader_loader__writer_select__policy" ON "Checks"."PullDone" AS PERMISSIVE FOR SELECT TO "w__CheckPulls__check_loader_loader" USING (true);
GRANT INSERT ("refused") ON TABLE "Checks"."PullDone" TO "w__CheckPulls__check_loader_loader";
GRANT INSERT ("source") ON TABLE "Checks"."PullDone" TO "w__CheckPulls__check_loader_loader";
GRANT INSERT ("store") ON TABLE "Checks"."PullDone" TO "w__CheckPulls__check_loader_loader";
GRANT INSERT ("tests") ON TABLE "Checks"."PullDone" TO "w__CheckPulls__check_loader_loader";
CREATE POLICY "check_loader_loader__insert__policy" ON "Checks"."PullDone" AS PERMISSIVE FOR INSERT TO "w__CheckPulls__check_loader_loader" WITH CHECK (true);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT SELECT ("digest") ON TABLE "Checks"."PullTest" TO "r__CheckPulls__check_loader_loader";
GRANT SELECT ("registry") ON TABLE "Checks"."PullTest" TO "r__CheckPulls__check_loader_loader";
GRANT SELECT ("source") ON TABLE "Checks"."PullTest" TO "r__CheckPulls__check_loader_loader";
GRANT SELECT ("store") ON TABLE "Checks"."PullTest" TO "r__CheckPulls__check_loader_loader";
GRANT SELECT ("test") ON TABLE "Checks"."PullTest" TO "r__CheckPulls__check_loader_loader";
CREATE POLICY "check_loader_loader__select__policy" ON "Checks"."PullTest" AS PERMISSIVE FOR SELECT TO "r__CheckPulls__check_loader_loader" USING (true);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
GRANT SELECT ("source") ON TABLE "Checks"."PullTest" TO "w__CheckPulls__check_loader_loader";
GRANT SELECT ("store") ON TABLE "Checks"."PullTest" TO "w__CheckPulls__check_loader_loader";
CREATE POLICY "check_loader_loader__writer_select__policy" ON "Checks"."PullTest" AS PERMISSIVE FOR SELECT TO "w__CheckPulls__check_loader_loader" USING (true);
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
GRANT SELECT ("source") ON TABLE "Checks"."PullTest" TO "w__CheckPulls__check_loader_loader";
GRANT SELECT ("store") ON TABLE "Checks"."PullTest" TO "w__CheckPulls__check_loader_loader";
CREATE POLICY "check_loader_loader__writer_select__policy" ON "Checks"."PullTest" AS PERMISSIVE FOR SELECT TO "w__CheckPulls__check_loader_loader" USING (true);
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
GRANT SELECT ("source") ON TABLE "Checks"."PullTest" TO "w__CheckPulls__check_loader_loader";
GRANT SELECT ("store") ON TABLE "Checks"."PullTest" TO "w__CheckPulls__check_loader_loader";
CREATE POLICY "check_loader_loader__writer_select__policy" ON "Checks"."PullTest" AS PERMISSIVE FOR SELECT TO "w__CheckPulls__check_loader_loader" USING (true);
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT SELECT ("check") ON TABLE "Checks"."Ran" TO "r__CheckPulls__check_loader_loader";
GRANT SELECT ("digest") ON TABLE "Checks"."Ran" TO "r__CheckPulls__check_loader_loader";
CREATE POLICY "check_loader_loader__select__policy" ON "Checks"."Ran" AS PERMISSIVE FOR SELECT TO "r__CheckPulls__check_loader_loader" USING (true);
GRANT SELECT ("check") ON TABLE "Checks"."Refusal" TO "r__CheckPulls__check_loader_loader";
GRANT SELECT ("code") ON TABLE "Checks"."Refusal" TO "r__CheckPulls__check_loader_loader";
GRANT SELECT ("digest") ON TABLE "Checks"."Refusal" TO "r__CheckPulls__check_loader_loader";
GRANT SELECT ("path") ON TABLE "Checks"."Refusal" TO "r__CheckPulls__check_loader_loader";
GRANT SELECT ("why") ON TABLE "Checks"."Refusal" TO "r__CheckPulls__check_loader_loader";
CREATE POLICY "check_loader_loader__select__policy" ON "Checks"."Refusal" AS PERMISSIVE FOR SELECT TO "r__CheckPulls__check_loader_loader" USING (true);
GRANT SELECT ("digest") ON TABLE "Checks"."Subject" TO "r__CheckPulls__check_loader_loader";
GRANT SELECT ("registry") ON TABLE "Checks"."Subject" TO "r__CheckPulls__check_loader_loader";
GRANT SELECT ("test") ON TABLE "Checks"."Subject" TO "r__CheckPulls__check_loader_loader";
CREATE POLICY "check_loader_loader__select__policy" ON "Checks"."Subject" AS PERMISSIVE FOR SELECT TO "r__CheckPulls__check_loader_loader" USING (true);
GRANT SELECT ("digest") ON TABLE "Checks"."SubjectGate" TO "r__CheckPulls__check_loader_loader";
GRANT SELECT ("grade") ON TABLE "Checks"."SubjectGate" TO "r__CheckPulls__check_loader_loader";
CREATE POLICY "check_loader_loader__select__policy" ON "Checks"."SubjectGate" AS PERMISSIVE FOR SELECT TO "r__CheckPulls__check_loader_loader" USING (true);
GRANT USAGE ON SCHEMA "Checks" TO "r__CheckPulls__check_loader_loader";
GRANT USAGE ON SCHEMA "Checks" TO "w__CheckPulls__check_loader_loader";
GRANT SELECT ("kind") ON TABLE "Checks"."Pull" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("registry") ON TABLE "Checks"."Pull" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("source") ON TABLE "Checks"."Pull" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("store") ON TABLE "Checks"."Pull" TO "r__CheckPulls__check_reader_reader";
CREATE POLICY "check_reader_reader__select__policy" ON "Checks"."Pull" AS PERMISSIVE FOR SELECT TO "r__CheckPulls__check_reader_reader" USING (true);
GRANT SELECT ("refused") ON TABLE "Checks"."PullDone" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("source") ON TABLE "Checks"."PullDone" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("store") ON TABLE "Checks"."PullDone" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("tests") ON TABLE "Checks"."PullDone" TO "r__CheckPulls__check_reader_reader";
CREATE POLICY "check_reader_reader__select__policy" ON "Checks"."PullDone" AS PERMISSIVE FOR SELECT TO "r__CheckPulls__check_reader_reader" USING (true);
GRANT SELECT ("digest") ON TABLE "Checks"."PullTest" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("registry") ON TABLE "Checks"."PullTest" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("source") ON TABLE "Checks"."PullTest" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("store") ON TABLE "Checks"."PullTest" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("test") ON TABLE "Checks"."PullTest" TO "r__CheckPulls__check_reader_reader";
CREATE POLICY "check_reader_reader__select__policy" ON "Checks"."PullTest" AS PERMISSIVE FOR SELECT TO "r__CheckPulls__check_reader_reader" USING (true);
GRANT SELECT ("check") ON TABLE "Checks"."Ran" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("digest") ON TABLE "Checks"."Ran" TO "r__CheckPulls__check_reader_reader";
CREATE POLICY "check_reader_reader__select__policy" ON "Checks"."Ran" AS PERMISSIVE FOR SELECT TO "r__CheckPulls__check_reader_reader" USING (true);
GRANT SELECT ("check") ON TABLE "Checks"."Refusal" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("code") ON TABLE "Checks"."Refusal" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("digest") ON TABLE "Checks"."Refusal" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("path") ON TABLE "Checks"."Refusal" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("why") ON TABLE "Checks"."Refusal" TO "r__CheckPulls__check_reader_reader";
CREATE POLICY "check_reader_reader__select__policy" ON "Checks"."Refusal" AS PERMISSIVE FOR SELECT TO "r__CheckPulls__check_reader_reader" USING (true);
GRANT SELECT ("digest") ON TABLE "Checks"."Subject" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("registry") ON TABLE "Checks"."Subject" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("test") ON TABLE "Checks"."Subject" TO "r__CheckPulls__check_reader_reader";
CREATE POLICY "check_reader_reader__select__policy" ON "Checks"."Subject" AS PERMISSIVE FOR SELECT TO "r__CheckPulls__check_reader_reader" USING (true);
GRANT SELECT ("digest") ON TABLE "Checks"."SubjectGate" TO "r__CheckPulls__check_reader_reader";
GRANT SELECT ("grade") ON TABLE "Checks"."SubjectGate" TO "r__CheckPulls__check_reader_reader";
CREATE POLICY "check_reader_reader__select__policy" ON "Checks"."SubjectGate" AS PERMISSIVE FOR SELECT TO "r__CheckPulls__check_reader_reader" USING (true);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 63474151a5d491fc86114bf0b3b03f338fed91a6:.jjconflict-base-0/compiler/lower/test/golden/pull-tally/checks.ddl.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
GRANT USAGE ON SCHEMA "__grizzle__CheckPulls" TO "r__CheckPulls__check_loader_loader";
GRANT "w__CheckPulls__check_loader_loader" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__CheckPulls" TO "w__CheckPulls__check_loader_loader";
=======
=======
CREATE TYPE "__grizzle__CheckPulls".t__o5a34dxt2s2cvynfno3mql3dwamkytstdaonohydugwnxvxhua5q AS ("refused" int8, "source" int8, "store" text, "tests" int8);
CREATE TYPE "__grizzle__CheckPulls".t__wcwfw24usmf6cl3trlkuiskhhmz4yqft5uekzt7gyeckfplfk7tq AS ("kind" "Checks"."PullKind", "registry" bytea, "source" int8, "store" text);
>>>>>>> 0648abf12f0c3ef66a6a3a6e0b6a0cb31b671e00:compiler/lower/test/golden/pull-tally/checks.ddl.sql
=======
CREATE TYPE "__grizzle__CheckPulls".t__o5a34dxt2s2cvynfno3mql3dwamkytstdaonohydugwnxvxhua5q AS ("refused" int8, "source" int8, "store" text, "tests" int8);
CREATE TYPE "__grizzle__CheckPulls".t__wcwfw24usmf6cl3trlkuiskhhmz4yqft5uekzt7gyeckfplfk7tq AS ("kind" "Checks"."PullKind", "registry" bytea, "source" int8, "store" text);
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
CREATE TYPE "__grizzle__CheckPulls".t__o5a34dxt2s2cvynfno3mql3dwamkytstdaonohydugwnxvxhua5q AS ("refused" int8, "source" int8, "store" text, "tests" int8);
CREATE TYPE "__grizzle__CheckPulls".t__wcwfw24usmf6cl3trlkuiskhhmz4yqft5uekzt7gyeckfplfk7tq AS ("kind" "Checks"."PullKind", "registry" bytea, "source" int8, "store" text);
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
GRANT "CheckPulls__internals" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__CheckPulls" TO "CheckPulls__internals";
CREATE FUNCTION "__grizzle__CheckPulls".j__v6nbbio4ujvlygpr4v6yzxrmjn63xduztcx4itwe4rv3fmzzhanq(p__1 "__grizzle__CheckPulls".t__o5a34dxt2s2cvynfno3mql3dwamkytstdaonohydugwnxvxhua5q[]) RETURNS text[] LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[];\nBEGIN\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__3) JOIN_ORDER(q__3@q__8 g__1@q__8) NO_GATHER(q__3@q__8) INDEX_SCAN(g__1@q__8 "Checks"."PullTest__pkey") NO_GATHER(g__1@q__8) NESTED_LOOP_PLAIN(g__1@q__8) JOIN_ORDER(g__4@__v q__8@__v (g__5@__v g__6@__v)) NO_GATHER(g__4@__v) NO_GATHER(q__8@__v) NESTED_LOOP_MATERIALIZE(q__8@__v) INDEX_SCAN(g__5@__v "Checks"."Pull__pkey") NO_GATHER(g__5@__v) INDEX_SCAN(g__6@__v "Checks"."PullTest__pkey") NO_GATHER(g__6@__v) NESTED_LOOP_PLAIN(g__6@__v) NESTED_LOOP_PLAIN((g__5@__v g__6@__v)) NO_GATHER(__v)'';\n\tWITH q__8(c__0, c__1, c__2) AS MATERIALIZED (WITH q__3(c__0, c__1) AS MATERIALIZED (SELECT DISTINCT g__0."source" AS "source", g__0."store" AS "store" FROM unnest($1) AS g__0("refused", "source", "store", "tests")) SELECT count(*) AS "n", g__1."source" AS "source", g__1."store" AS "store" FROM q__3 AS q__3 JOIN "Checks"."PullTest" AS g__1 ON g__1."source" = q__3.c__0 AND g__1."store" = q__3.c__1 GROUP BY g__1."source", g__1."store") SELECT coalesce(array_agg(DISTINCT ROW(__v."source", __v."store")::text ORDER BY ROW(__v."source", __v."store")::text), ''{}'') INTO __keys FROM (SELECT g__4."source" AS "source", g__4."store" AS "store" FROM unnest($1) AS g__4("refused", "source", "store", "tests") WHERE NOT EXISTS (SELECT 1 FROM q__8 AS q__8 WHERE q__8.c__2 = g__4."store" AND q__8.c__1 = g__4."source" AND q__8.c__0 = g__4."tests"::int8) AND NOT EXISTS (SELECT 1 FROM "Checks"."Pull" AS g__5 WHERE NOT EXISTS (SELECT 1 FROM "Checks"."PullTest" AS g__6 WHERE g__6."source" = g__5."source" AND g__6."store" = g__5."store") AND (g__5."store" = g__4."store" AND g__5."source" = g__4."source" AND 0::int8 = g__4."tests"::int8)) OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tRETURN __keys;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__CheckPulls".j__v6nbbio4ujvlygpr4v6yzxrmjn63xduztcx4itwe4rv3fmzzhanq("__grizzle__CheckPulls".t__o5a34dxt2s2cvynfno3mql3dwamkytstdaonohydugwnxvxhua5q[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__CheckPulls".j__v6nbbio4ujvlygpr4v6yzxrmjn63xduztcx4itwe4rv3fmzzhanq("__grizzle__CheckPulls".t__o5a34dxt2s2cvynfno3mql3dwamkytstdaonohydugwnxvxhua5q[]) TO "w__CheckPulls__check_loader_loader";
ALTER FUNCTION "__grizzle__CheckPulls".j__v6nbbio4ujvlygpr4v6yzxrmjn63xduztcx4itwe4rv3fmzzhanq("__grizzle__CheckPulls".t__o5a34dxt2s2cvynfno3mql3dwamkytstdaonohydugwnxvxhua5q[]) OWNER TO "CheckPulls__internals";
REVOKE CREATE ON SCHEMA "__grizzle__CheckPulls" FROM "CheckPulls__internals";
REVOKE "CheckPulls__internals" FROM CURRENT_USER;
GRANT USAGE ON SCHEMA "Checks" TO "CheckPulls__internals";
GRANT SELECT ("digest") ON TABLE "Checks"."PullTest" TO "CheckPulls__internals";
GRANT SELECT ("registry") ON TABLE "Checks"."PullTest" TO "CheckPulls__internals";
GRANT SELECT ("source") ON TABLE "Checks"."PullTest" TO "CheckPulls__internals";
GRANT SELECT ("store") ON TABLE "Checks"."PullTest" TO "CheckPulls__internals";
GRANT SELECT ("test") ON TABLE "Checks"."PullTest" TO "CheckPulls__internals";
CREATE POLICY "internals__maintain_select__policy" ON "Checks"."PullTest" AS PERMISSIVE FOR SELECT TO "CheckPulls__internals" USING (true);
GRANT SELECT ("kind") ON TABLE "Checks"."Pull" TO "CheckPulls__internals";
GRANT SELECT ("registry") ON TABLE "Checks"."Pull" TO "CheckPulls__internals";
GRANT SELECT ("source") ON TABLE "Checks"."Pull" TO "CheckPulls__internals";
GRANT SELECT ("store") ON TABLE "Checks"."Pull" TO "CheckPulls__internals";
CREATE POLICY "internals__maintain_select__policy" ON "Checks"."Pull" AS PERMISSIVE FOR SELECT TO "CheckPulls__internals" USING (true);
GRANT USAGE ON SCHEMA "__grizzle__CheckPulls" TO "w__CheckPulls__check_loader_loader";
GRANT USAGE ON SCHEMA "__grizzle__CheckPulls" TO "r__CheckPulls__check_loader_loader";
GRANT "w__CheckPulls__check_loader_loader" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__CheckPulls" TO "w__CheckPulls__check_loader_loader";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 52f349db3dd425ebe5af6aeddfcc1957f4c15174:.jjconflict-base-0/compiler/lower/test/golden/pull-tally/checks.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__CheckPulls".w__z6bwq67iopd2jjduzpvtacfcmymptf5mmzdqeqg2hxwyxnh3m7oq(p__1 "__grizzle__CheckPulls".t__o5a34dxt2s2cvynfno3mql3dwamkytstdaonohydugwnxvxhua5q[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__constraint text;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tBEGIN\n\t\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\t\tINSERT INTO "Checks"."PullDone" AS g__1 ("refused", "source", "store", "tests") SELECT * FROM (SELECT g__0."refused" AS "refused", g__0."source" AS "source", g__0."store" AS "store", g__0."tests" AS "tests" FROM unnest($1) AS g__0("refused", "source", "store", "tests") ORDER BY g__0."store", g__0."source" OFFSET 0) AS q__2 ON CONFLICT ("store", "source") DO NOTHING;\n\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\tEXCEPTION WHEN foreign_key_violation THEN\n\t\tGET STACKED DIAGNOSTICS __constraint = CONSTRAINT_NAME;\n\t\tIF __constraint = E''in_0'' THEN\n\t\t\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Checks"."Pull__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\t\t\tSELECT coalesce(array_agg(DISTINCT ROW(__v."source", __v."store")::text ORDER BY ROW(__v."source", __v."store")::text), ''{}'') INTO __keys FROM (SELECT g__0."source" AS "source", g__0."store" AS "store" FROM unnest($1) AS g__0("refused", "source", "store", "tests") WHERE NOT EXISTS (SELECT 1 FROM "Checks"."Pull" AS g__1 WHERE g__1."store" = g__0."store" AND g__1."source" = g__0."source") OFFSET 0) AS __v;\n\t\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''23503'', CONSTRAINT = E''in_0'', MESSAGE = E''in_0'', DETAIL = __keys::text;\n\t\tEND IF;\n\t\tRAISE;\n\tEND;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Checks"."PullDone__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."source", __v."store")::text ORDER BY ROW(__v."source", __v."store")::text), ''{}'') INTO __keys FROM (SELECT g__0."source" AS "source", g__0."store" AS "store" FROM unnest($1) AS g__0("refused", "source", "store", "tests") JOIN "Checks"."PullDone" AS g__1 ON g__1."store" = g__0."store" AND g__1."source" = g__0."source" AND (g__1."refused" <> g__0."refused" OR g__1."tests" <> g__0."tests") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''PullDone__pkey'', MESSAGE = E''PullDone__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__CheckPulls".j__v6nbbio4ujvlygpr4v6yzxrmjn63xduztcx4itwe4rv3fmzzhanq($1);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''in_10'', MESSAGE = E''in_10'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__CheckPulls".w__z6bwq67iopd2jjduzpvtacfcmymptf5mmzdqeqg2hxwyxnh3m7oq("__grizzle__CheckPulls".t__o5a34dxt2s2cvynfno3mql3dwamkytstdaonohydugwnxvxhua5q[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__CheckPulls".w__z6bwq67iopd2jjduzpvtacfcmymptf5mmzdqeqg2hxwyxnh3m7oq("__grizzle__CheckPulls".t__o5a34dxt2s2cvynfno3mql3dwamkytstdaonohydugwnxvxhua5q[]) TO "r__CheckPulls__check_loader_loader";
ALTER FUNCTION "__grizzle__CheckPulls".w__z6bwq67iopd2jjduzpvtacfcmymptf5mmzdqeqg2hxwyxnh3m7oq("__grizzle__CheckPulls".t__o5a34dxt2s2cvynfno3mql3dwamkytstdaonohydugwnxvxhua5q[]) OWNER TO "w__CheckPulls__check_loader_loader";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
CREATE FUNCTION "__grizzle__CheckPulls".w__ysbeooaz5z446ukm7tdizuuadl5tfgdzll7ijnrweer34emwbfga(p__1 int8[], p__2 int8[], p__3 text[], p__4 int8[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\n\t__constraint text;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__3), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__3) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__3) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__4), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__4) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__4) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tBEGIN\n\t\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\t\tINSERT INTO "Checks"."PullDone" AS g__1 ("refused", "source", "store", "tests") SELECT * FROM (SELECT g__0."refused" AS "refused", g__0."source" AS "source", g__0."store" AS "store", g__0."tests" AS "tests" FROM unnest($1, $2, $3, $4) AS g__0("refused", "source", "store", "tests") ORDER BY g__0."store", g__0."source" OFFSET 0) AS q__2 ON CONFLICT DO NOTHING;\n\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\tEXCEPTION WHEN foreign_key_violation THEN\n\t\tGET STACKED DIAGNOSTICS __constraint = CONSTRAINT_NAME;\n\t\tIF __constraint = E''in_0'' THEN\n\t\t\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Checks"."Pull__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\t\t\tSELECT coalesce(array_agg(DISTINCT ROW(__v."source", __v."store")::text ORDER BY ROW(__v."source", __v."store")::text), ''{}'') INTO __keys FROM (SELECT g__0."source" AS "source", g__0."store" AS "store" FROM unnest($1, $2, $3, $4) AS g__0("refused", "source", "store", "tests") WHERE NOT EXISTS (SELECT 1 FROM "Checks"."Pull" AS g__1 WHERE g__1."store" = g__0."store" AND g__1."source" = g__0."source") OFFSET 0) AS __v;\n\t\t\tSET LOCAL pg_plan_advice.advice = E'''';\n\t\t\tRAISE EXCEPTION USING ERRCODE = ''23503'', CONSTRAINT = E''in_0'', MESSAGE = E''in_0'', DETAIL = __keys::text;\n\t\tEND IF;\n\t\tRAISE;\n\tEND;\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Checks"."PullDone__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."source", __v."store")::text ORDER BY ROW(__v."source", __v."store")::text), ''{}'') INTO __keys FROM (SELECT g__0."source" AS "source", g__0."store" AS "store" FROM unnest($1, $2, $3, $4) AS g__0("refused", "source", "store", "tests") JOIN "Checks"."PullDone" AS g__1 ON g__1."store" = g__0."store" AND g__1."source" = g__0."source" AND (g__1."refused" <> g__0."refused" OR g__1."tests" <> g__0."tests") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''PullDone__pkey'', MESSAGE = E''PullDone__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\t__keys := "__grizzle__CheckPulls".j__447nnjo3ays3hkzde6jhwztc4ijgddgn3i52wf23liz3jduc6pma($1, $2, $3, $4);\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23514'', CONSTRAINT = E''in_10'', MESSAGE = E''in_10'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__CheckPulls".w__ysbeooaz5z446ukm7tdizuuadl5tfgdzll7ijnrweer34emwbfga(int8[], int8[], text[], int8[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__CheckPulls".w__ysbeooaz5z446ukm7tdizuuadl5tfgdzll7ijnrweer34emwbfga(int8[], int8[], text[], int8[]) TO "r__CheckPulls__check_loader_loader";
ALTER FUNCTION "__grizzle__CheckPulls".w__ysbeooaz5z446ukm7tdizuuadl5tfgdzll7ijnrweer34emwbfga(int8[], int8[], text[], int8[]) OWNER TO "w__CheckPulls__check_loader_loader";
>>>>>>> 68786c0ce7d1f583a09824a8bbc754e0b4f85675:compiler/lower/test/golden/pull-tally/checks.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__CheckPulls" FROM "w__CheckPulls__check_loader_loader";
REVOKE "w__CheckPulls__check_loader_loader" FROM CURRENT_USER;
GRANT "w__CheckPulls__check_loader_loader" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__CheckPulls" TO "w__CheckPulls__check_loader_loader";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 52f349db3dd425ebe5af6aeddfcc1957f4c15174:.jjconflict-base-0/compiler/lower/test/golden/pull-tally/checks.ddl.sql
<<<<<<< 63474151a5d491fc86114bf0b3b03f338fed91a6:.jjconflict-base-0/compiler/lower/test/golden/pull-tally/checks.ddl.sql
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
CREATE FUNCTION "__grizzle__CheckPulls".w__543fwodh7u22gxsimp43aq2xjkwnzcc2xi5tfxusrj3ui6etyxka(p__1 "Checks"."PullKind"[], p__2 bytea[], p__3 int8[], p__4 text[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__3), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__3) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__3) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__4), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__4) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__4) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Checks"."Pull" AS g__1 ("kind", "registry", "source", "store") SELECT * FROM (SELECT g__0."kind" AS "kind", g__0."registry" AS "registry", g__0."source" AS "source", g__0."store" AS "store" FROM unnest($1, $2, $3, $4) AS g__0("kind", "registry", "source", "store") ORDER BY g__0."store", g__0."source" OFFSET 0) AS q__2 ON CONFLICT ("store", "source") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Checks"."Pull__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."source", __v."store")::text ORDER BY ROW(__v."source", __v."store")::text), ''{}'') INTO __keys FROM (SELECT g__0."source" AS "source", g__0."store" AS "store" FROM unnest($1, $2, $3, $4) AS g__0("kind", "registry", "source", "store") JOIN "Checks"."Pull" AS g__1 ON g__1."store" = g__0."store" AND g__1."source" = g__0."source" AND (g__1."kind" <> g__0."kind" OR g__1."registry" <> g__0."registry") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Pull__pkey'', MESSAGE = E''Pull__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__CheckPulls".w__543fwodh7u22gxsimp43aq2xjkwnzcc2xi5tfxusrj3ui6etyxka("Checks"."PullKind"[], bytea[], int8[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__CheckPulls".w__543fwodh7u22gxsimp43aq2xjkwnzcc2xi5tfxusrj3ui6etyxka("Checks"."PullKind"[], bytea[], int8[], text[]) TO "r__CheckPulls__check_loader_loader";
ALTER FUNCTION "__grizzle__CheckPulls".w__543fwodh7u22gxsimp43aq2xjkwnzcc2xi5tfxusrj3ui6etyxka("Checks"."PullKind"[], bytea[], int8[], text[]) OWNER TO "w__CheckPulls__check_loader_loader";
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
CREATE FUNCTION "__grizzle__CheckPulls".w__zpst36a7fk2t5s54io3hn7ozlin2i67sbobj25qtzubx374d3qmq(p__1 "__grizzle__CheckPulls".t__wcwfw24usmf6cl3trlkuiskhhmz4yqft5uekzt7gyeckfplfk7tq[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tIF EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e WHERE NOT (__e IS NOT NULL)) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s rows are not one array of whole rows'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Checks"."Pull" AS g__1 ("kind", "registry", "source", "store") SELECT * FROM (SELECT g__0."kind" AS "kind", g__0."registry" AS "registry", g__0."source" AS "source", g__0."store" AS "store" FROM unnest($1) AS g__0("kind", "registry", "source", "store") ORDER BY g__0."store", g__0."source" OFFSET 0) AS q__2 ON CONFLICT ("store", "source") DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Checks"."Pull__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."source", __v."store")::text ORDER BY ROW(__v."source", __v."store")::text), ''{}'') INTO __keys FROM (SELECT g__0."source" AS "source", g__0."store" AS "store" FROM unnest($1) AS g__0("kind", "registry", "source", "store") JOIN "Checks"."Pull" AS g__1 ON g__1."store" = g__0."store" AND g__1."source" = g__0."source" AND (g__1."kind" <> g__0."kind" OR g__1."registry" <> g__0."registry") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Pull__pkey'', MESSAGE = E''Pull__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__CheckPulls".w__zpst36a7fk2t5s54io3hn7ozlin2i67sbobj25qtzubx374d3qmq("__grizzle__CheckPulls".t__wcwfw24usmf6cl3trlkuiskhhmz4yqft5uekzt7gyeckfplfk7tq[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__CheckPulls".w__zpst36a7fk2t5s54io3hn7ozlin2i67sbobj25qtzubx374d3qmq("__grizzle__CheckPulls".t__wcwfw24usmf6cl3trlkuiskhhmz4yqft5uekzt7gyeckfplfk7tq[]) TO "r__CheckPulls__check_loader_loader";
ALTER FUNCTION "__grizzle__CheckPulls".w__zpst36a7fk2t5s54io3hn7ozlin2i67sbobj25qtzubx374d3qmq("__grizzle__CheckPulls".t__wcwfw24usmf6cl3trlkuiskhhmz4yqft5uekzt7gyeckfplfk7tq[]) OWNER TO "w__CheckPulls__check_loader_loader";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> 0648abf12f0c3ef66a6a3a6e0b6a0cb31b671e00:compiler/lower/test/golden/pull-tally/checks.ddl.sql
=======
CREATE FUNCTION "__grizzle__CheckPulls".w__arhpxeb5xrfm6u3vvfmmkmpgs6ip4xadf23pbasf4hx7rukx4weq(p__1 "Checks"."PullKind"[], p__2 bytea[], p__3 int8[], p__4 text[], OUT o__0 xid8) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'DECLARE\n\t__keys text[] := ''{}'';\n\t__lock record;\n\t__n bigint;\nBEGIN\n\tPERFORM set_config(''grizzle_w.claims'', current_setting(''grizzle_r.claims''), true);\n\tIF current_setting(''transaction_isolation'') <> ''read committed'' THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''25Z01'', MESSAGE = ''grizzle writes run under READ COMMITTED'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__1), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__1) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__2), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__2) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__2) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__3), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__3) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__3) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF coalesce(array_ndims(p__4), 1) <> 1 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tIF cardinality(p__4) <> cardinality(p__1) OR EXISTS (SELECT FROM pg_catalog.unnest(p__4) AS __e(__v) WHERE __e.__v IS NULL) THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''22023'', MESSAGE = ''grizzle: a relation parameter''''s arrays are not one row each'';\n\tEND IF;\n\tSET LOCAL pg_plan_advice.advice = E''NO_GATHER(g__0@q__2) NO_GATHER(q__2)'';\n\tINSERT INTO "Checks"."Pull" AS g__1 ("kind", "registry", "source", "store") SELECT * FROM (SELECT g__0."kind" AS "kind", g__0."registry" AS "registry", g__0."source" AS "source", g__0."store" AS "store" FROM unnest($1, $2, $3, $4) AS g__0("kind", "registry", "source", "store") ORDER BY g__0."store", g__0."source" OFFSET 0) AS q__2 ON CONFLICT DO NOTHING;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(g__0@__v g__1@__v) NO_GATHER(g__0@__v) INDEX_SCAN(g__1@__v "Checks"."Pull__pkey") NO_GATHER(g__1@__v) NESTED_LOOP_PLAIN(g__1@__v) NO_GATHER(__v)'';\n\tSELECT coalesce(array_agg(DISTINCT ROW(__v."source", __v."store")::text ORDER BY ROW(__v."source", __v."store")::text), ''{}'') INTO __keys FROM (SELECT g__0."source" AS "source", g__0."store" AS "store" FROM unnest($1, $2, $3, $4) AS g__0("kind", "registry", "source", "store") JOIN "Checks"."Pull" AS g__1 ON g__1."store" = g__0."store" AND g__1."source" = g__0."source" AND (g__1."kind" <> g__0."kind" OR g__1."registry" <> g__0."registry") OFFSET 0) AS __v;\n\tSET LOCAL pg_plan_advice.advice = E'''';\n\tIF cardinality(__keys) > 0 THEN\n\t\tRAISE EXCEPTION USING ERRCODE = ''23505'', CONSTRAINT = E''Pull__pkey'', MESSAGE = E''Pull__pkey'', DETAIL = __keys::text;\n\tEND IF;\n\to__0 := pg_current_xact_id();\n\tRETURN;\nEND';
REVOKE ALL ON FUNCTION "__grizzle__CheckPulls".w__arhpxeb5xrfm6u3vvfmmkmpgs6ip4xadf23pbasf4hx7rukx4weq("Checks"."PullKind"[], bytea[], int8[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__CheckPulls".w__arhpxeb5xrfm6u3vvfmmkmpgs6ip4xadf23pbasf4hx7rukx4weq("Checks"."PullKind"[], bytea[], int8[], text[]) TO "r__CheckPulls__check_loader_loader";
ALTER FUNCTION "__grizzle__CheckPulls".w__arhpxeb5xrfm6u3vvfmmkmpgs6ip4xadf23pbasf4hx7rukx4weq("Checks"."PullKind"[], bytea[], int8[], text[]) OWNER TO "w__CheckPulls__check_loader_loader";
>>>>>>> 68786c0ce7d1f583a09824a8bbc754e0b4f85675:compiler/lower/test/golden/pull-tally/checks.ddl.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
REVOKE CREATE ON SCHEMA "__grizzle__CheckPulls" FROM "w__CheckPulls__check_loader_loader";
REVOKE "w__CheckPulls__check_loader_loader" FROM CURRENT_USER;
