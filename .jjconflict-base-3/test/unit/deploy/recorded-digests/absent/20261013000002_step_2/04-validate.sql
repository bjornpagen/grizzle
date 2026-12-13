ALTER TABLE "shop"."task" VALIDATE CONSTRAINT "weight_non_negative";

ALTER TABLE "shop"."task" VALIDATE CONSTRAINT "__task_fk_id_wse47ev57p";

ALTER TABLE "shop"."task" VALIDATE CONSTRAINT "__task_fk_id_733w36cz6l";

CREATE OR REPLACE FUNCTION "shop"."__recheck"() RETURNS "pg_catalog"."void"
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = "pg_catalog", "pg_temp" SET pg_plan_advice.advice = 'INDEX_SCAN(r4@r3 shop.__task_pk_yo3mvb3hdk) NO_GATHER(r4@r3) SEQ_SCAN(r2@r1) NO_GATHER(r2@r1) NO_GATHER(r1) INDEX_SCAN(r8@r7 shop.__task_pk_yo3mvb3hdk) NO_GATHER(r8@r7) SEQ_SCAN(r6@r5) NO_GATHER(r6@r5) NO_GATHER(r5)'
AS $$
BEGIN
  PERFORM 1 FROM (SELECT "r1"."c13" FROM (SELECT DISTINCT "r2"."task" FROM "shop"."automatic_task" AS "r2" WHERE NOT EXISTS (SELECT 1 FROM (SELECT "r4"."id" FROM "shop"."task" AS "r4" WHERE "r4"."id" = "r2"."task" AND "r4"."kind" = 0::smallint OFFSET 0) AS "r3"("c12"))) AS "r1"("c13")) AS "found"; IF FOUND THEN RAISE EXCEPTION 'law __automatic_task_in_task_mvqtbp22pm is violated by existing rows' USING ERRCODE = 'integrity_constraint_violation'::"pg_catalog"."text", CONSTRAINT = '__automatic_task_in_task_mvqtbp22pm'::"pg_catalog"."text"; END IF; PERFORM 1 FROM (SELECT "r5"."c13" FROM (SELECT DISTINCT "r6"."task" FROM "shop"."manual_task" AS "r6" WHERE NOT EXISTS (SELECT 1 FROM (SELECT "r8"."id" FROM "shop"."task" AS "r8" WHERE "r8"."id" = "r6"."task" AND "r8"."kind" = 1::smallint OFFSET 0) AS "r7"("c12"))) AS "r5"("c13")) AS "found"; IF FOUND THEN RAISE EXCEPTION 'law __manual_task_in_task_f34dsonifp is violated by existing rows' USING ERRCODE = 'integrity_constraint_violation'::"pg_catalog"."text", CONSTRAINT = '__manual_task_in_task_f34dsonifp'::"pg_catalog"."text"; END IF;
END
$$;

REVOKE EXECUTE ON FUNCTION "shop"."__recheck"() FROM PUBLIC;

CREATE OR REPLACE FUNCTION "shop"."__probe_automatic_task_in_task_ydegasqvn6"("__delta_news_automatic_task_o3nmbfxmhv" "shop"."__delta_news_automatic_task_o3nmbfxmhv"[]) RETURNS "pg_catalog"."void"
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = "pg_catalog", "pg_temp" SET pg_plan_advice.advice = 'INDEX_ONLY_SCAN(r4@r3 shop.__automatic_task_pk_ffavqwykru) NO_GATHER(r4@r3) JOIN_ORDER(r2@r1 r3@r1) NESTED_LOOP_PLAIN(r3@r1) NO_GATHER(r3@r1) INDEX_SCAN(r8@r7 shop.__task_pk_yo3mvb3hdk) NO_GATHER(r8@r7) NO_GATHER(r5)'
AS $$
BEGIN
  PERFORM 1 FROM (SELECT "r5"."c13" FROM (SELECT DISTINCT "r6"."c2" FROM "pg_catalog"."unnest"("__delta_news_automatic_task_o3nmbfxmhv") AS "r6"("c1", "c2") WHERE NOT EXISTS (SELECT 1 FROM (SELECT "r8"."id" FROM "shop"."task" AS "r8" WHERE "r8"."id" = "r6"."c2" AND "r8"."kind" = 0::smallint OFFSET 0) AS "r7"("c12"))) AS "r5"("c13")) AS "found"; IF FOUND THEN IF EXISTS (SELECT FROM (SELECT FROM "pg_catalog"."unnest"("__delta_news_automatic_task_o3nmbfxmhv") AS "r2" CROSS JOIN LATERAL (SELECT "r4"."task" FROM "shop"."automatic_task" AS "r4" WHERE "r4"."task" = "r2"."task" LIMIT 1) AS "r3"("task") OFFSET 0) AS "r1") THEN RAISE EXCEPTION 'a write breaks a rule over a query' USING ERRCODE = 'foreign_key_violation'::"pg_catalog"."text", CONSTRAINT = '__rule_automatic_task_in_task_zdezti3poy'::"pg_catalog"."text", SCHEMA = 'shop'::"pg_catalog"."text", TABLE = 'automatic_task'::"pg_catalog"."text"; END IF; END IF;
END
$$;

REVOKE EXECUTE ON FUNCTION "shop"."__probe_automatic_task_in_task_ydegasqvn6"("shop"."__delta_news_automatic_task_o3nmbfxmhv"[]) FROM PUBLIC;

CREATE OR REPLACE FUNCTION "shop"."__probe_automatic_task_4seby3iovz"() RETURNS "pg_catalog"."trigger"
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = "pg_catalog", "pg_temp" SET pg_plan_advice.advice = ''
AS $$
DECLARE
  "__delta_news_automatic_task_o3nmbfxmhv" "shop"."__delta_news_automatic_task_o3nmbfxmhv"[];
BEGIN
  IF TG_OP = 'INSERT'::"pg_catalog"."text" THEN SELECT COALESCE("pg_catalog"."array_agg"((NEW."budget", NEW."task", 1::smallint)::"shop"."__delta_news_automatic_task_o3nmbfxmhv"), '{}'::"shop"."__delta_news_automatic_task_o3nmbfxmhv"[]) INTO "__delta_news_automatic_task_o3nmbfxmhv"; ELSIF TG_OP = 'UPDATE'::"pg_catalog"."text" THEN IF ROW(OLD."task") <> ROW(NEW."task") THEN SELECT COALESCE("pg_catalog"."array_agg"((NEW."budget", NEW."task", 1::smallint)::"shop"."__delta_news_automatic_task_o3nmbfxmhv"), '{}'::"shop"."__delta_news_automatic_task_o3nmbfxmhv"[]) INTO "__delta_news_automatic_task_o3nmbfxmhv"; ELSE "__delta_news_automatic_task_o3nmbfxmhv" := '{}'::"shop"."__delta_news_automatic_task_o3nmbfxmhv"[]; END IF; ELSIF TG_OP = 'DELETE'::"pg_catalog"."text" THEN "__delta_news_automatic_task_o3nmbfxmhv" := '{}'::"shop"."__delta_news_automatic_task_o3nmbfxmhv"[]; END IF;
  IF "pg_catalog"."cardinality"("__delta_news_automatic_task_o3nmbfxmhv") > 0 THEN PERFORM "shop"."__probe_automatic_task_in_task_ydegasqvn6"("__delta_news_automatic_task_o3nmbfxmhv"); END IF;
  RETURN NEW;
END
$$;

REVOKE EXECUTE ON FUNCTION "shop"."__probe_automatic_task_4seby3iovz"() FROM PUBLIC;

CREATE OR REPLACE FUNCTION "shop"."__probe_automatic_task_in_task_ytydx24o4i"("__selection_olds_task_at2ykazvz3" "shop"."__delta_olds_task_xk5m6w3fkh"[]) RETURNS "pg_catalog"."void"
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = "pg_catalog", "pg_temp" SET pg_plan_advice.advice = 'NO_GATHER(r3@r2) INDEX_ONLY_SCAN(r6@r5 shop.__automatic_task_pk_ffavqwykru) NO_GATHER(r6@r5) JOIN_ORDER(r2@r1 r5@r1) NESTED_LOOP_PLAIN(r5@r1) NO_GATHER(r2@r1) NO_GATHER(r5@r1) INDEX_SCAN(r8@r7 shop.__task_pk_yo3mvb3hdk) NO_GATHER(r8@r7) NO_GATHER(r1)'
AS $$
BEGIN
  PERFORM 1 FROM (SELECT "r1"."c17" FROM (SELECT "r2"."c9" FROM (SELECT DISTINCT "r3"."c8" FROM (SELECT "r4"."c2" FROM "pg_catalog"."unnest"("__selection_olds_task_at2ykazvz3") AS "r4"("c1", "c2", "c3", "c4") OFFSET 0) AS "r3"("c8")) AS "r2"("c9") CROSS JOIN LATERAL (SELECT true FROM "shop"."automatic_task" AS "r6" WHERE "r6"."task" = "r2"."c9" LIMIT 1) AS "r5"("c14") OFFSET 0) AS "r1"("c17") WHERE NOT EXISTS (SELECT 1 FROM (SELECT true FROM "shop"."task" AS "r8" WHERE "r8"."id" = "r1"."c17" AND "r8"."kind" = 0::smallint LIMIT 1) AS "r7"("c28"))) AS "found"; IF FOUND THEN RAISE EXCEPTION 'a write breaks a rule over a query' USING ERRCODE = 'foreign_key_violation'::"pg_catalog"."text", CONSTRAINT = '__rule_automatic_task_in_task_zdezti3poy'::"pg_catalog"."text", SCHEMA = 'shop'::"pg_catalog"."text", TABLE = 'task'::"pg_catalog"."text"; END IF;
END
$$;

REVOKE EXECUTE ON FUNCTION "shop"."__probe_automatic_task_in_task_ytydx24o4i"("shop"."__delta_olds_task_xk5m6w3fkh"[]) FROM PUBLIC;

CREATE OR REPLACE FUNCTION "shop"."__probe_manual_task_in_task_fsncy2aplm"("__delta_news_manual_task_ndgblpy35s" "shop"."__delta_news_manual_task_ndgblpy35s"[]) RETURNS "pg_catalog"."void"
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = "pg_catalog", "pg_temp" SET pg_plan_advice.advice = 'INDEX_ONLY_SCAN(r4@r3 shop.__manual_task_pk_73mng4taqj) NO_GATHER(r4@r3) JOIN_ORDER(r2@r1 r3@r1) NESTED_LOOP_PLAIN(r3@r1) NO_GATHER(r3@r1) INDEX_SCAN(r8@r7 shop.__task_pk_yo3mvb3hdk) NO_GATHER(r8@r7) NO_GATHER(r5)'
AS $$
BEGIN
  PERFORM 1 FROM (SELECT "r5"."c13" FROM (SELECT DISTINCT "r6"."c2" FROM "pg_catalog"."unnest"("__delta_news_manual_task_ndgblpy35s") AS "r6"("c1", "c2") WHERE NOT EXISTS (SELECT 1 FROM (SELECT "r8"."id" FROM "shop"."task" AS "r8" WHERE "r8"."id" = "r6"."c2" AND "r8"."kind" = 1::smallint OFFSET 0) AS "r7"("c12"))) AS "r5"("c13")) AS "found"; IF FOUND THEN IF EXISTS (SELECT FROM (SELECT FROM "pg_catalog"."unnest"("__delta_news_manual_task_ndgblpy35s") AS "r2" CROSS JOIN LATERAL (SELECT "r4"."task" FROM "shop"."manual_task" AS "r4" WHERE "r4"."task" = "r2"."task" LIMIT 1) AS "r3"("task") OFFSET 0) AS "r1") THEN RAISE EXCEPTION 'a write breaks a rule over a query' USING ERRCODE = 'foreign_key_violation'::"pg_catalog"."text", CONSTRAINT = '__rule_manual_task_in_task_vqjyrwvlhe'::"pg_catalog"."text", SCHEMA = 'shop'::"pg_catalog"."text", TABLE = 'manual_task'::"pg_catalog"."text"; END IF; END IF;
END
$$;

REVOKE EXECUTE ON FUNCTION "shop"."__probe_manual_task_in_task_fsncy2aplm"("shop"."__delta_news_manual_task_ndgblpy35s"[]) FROM PUBLIC;

CREATE OR REPLACE FUNCTION "shop"."__probe_manual_task_kitkpv3cda"() RETURNS "pg_catalog"."trigger"
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = "pg_catalog", "pg_temp" SET pg_plan_advice.advice = ''
AS $$
DECLARE
  "__delta_news_manual_task_ndgblpy35s" "shop"."__delta_news_manual_task_ndgblpy35s"[];
BEGIN
  IF TG_OP = 'INSERT'::"pg_catalog"."text" THEN SELECT COALESCE("pg_catalog"."array_agg"((NEW."operator", NEW."task", 1::smallint)::"shop"."__delta_news_manual_task_ndgblpy35s"), '{}'::"shop"."__delta_news_manual_task_ndgblpy35s"[]) INTO "__delta_news_manual_task_ndgblpy35s"; ELSIF TG_OP = 'UPDATE'::"pg_catalog"."text" THEN IF ROW(OLD."task") <> ROW(NEW."task") THEN SELECT COALESCE("pg_catalog"."array_agg"((NEW."operator", NEW."task", 1::smallint)::"shop"."__delta_news_manual_task_ndgblpy35s"), '{}'::"shop"."__delta_news_manual_task_ndgblpy35s"[]) INTO "__delta_news_manual_task_ndgblpy35s"; ELSE "__delta_news_manual_task_ndgblpy35s" := '{}'::"shop"."__delta_news_manual_task_ndgblpy35s"[]; END IF; ELSIF TG_OP = 'DELETE'::"pg_catalog"."text" THEN "__delta_news_manual_task_ndgblpy35s" := '{}'::"shop"."__delta_news_manual_task_ndgblpy35s"[]; END IF;
  IF "pg_catalog"."cardinality"("__delta_news_manual_task_ndgblpy35s") > 0 THEN PERFORM "shop"."__probe_manual_task_in_task_fsncy2aplm"("__delta_news_manual_task_ndgblpy35s"); END IF;
  RETURN NEW;
END
$$;

REVOKE EXECUTE ON FUNCTION "shop"."__probe_manual_task_kitkpv3cda"() FROM PUBLIC;

CREATE OR REPLACE FUNCTION "shop"."__probe_manual_task_in_task_dnydgnp5t6"("__selection_olds_task_5toxt7t2g7" "shop"."__delta_olds_task_xk5m6w3fkh"[]) RETURNS "pg_catalog"."void"
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = "pg_catalog", "pg_temp" SET pg_plan_advice.advice = 'NO_GATHER(r3@r2) INDEX_ONLY_SCAN(r6@r5 shop.__manual_task_pk_73mng4taqj) NO_GATHER(r6@r5) JOIN_ORDER(r2@r1 r5@r1) NESTED_LOOP_PLAIN(r5@r1) NO_GATHER(r2@r1) NO_GATHER(r5@r1) INDEX_SCAN(r8@r7 shop.__task_pk_yo3mvb3hdk) NO_GATHER(r8@r7) NO_GATHER(r1)'
AS $$
BEGIN
  PERFORM 1 FROM (SELECT "r1"."c17" FROM (SELECT "r2"."c9" FROM (SELECT DISTINCT "r3"."c8" FROM (SELECT "r4"."c2" FROM "pg_catalog"."unnest"("__selection_olds_task_5toxt7t2g7") AS "r4"("c1", "c2", "c3", "c4") OFFSET 0) AS "r3"("c8")) AS "r2"("c9") CROSS JOIN LATERAL (SELECT true FROM "shop"."manual_task" AS "r6" WHERE "r6"."task" = "r2"."c9" LIMIT 1) AS "r5"("c14") OFFSET 0) AS "r1"("c17") WHERE NOT EXISTS (SELECT 1 FROM (SELECT true FROM "shop"."task" AS "r8" WHERE "r8"."id" = "r1"."c17" AND "r8"."kind" = 1::smallint LIMIT 1) AS "r7"("c28"))) AS "found"; IF FOUND THEN RAISE EXCEPTION 'a write breaks a rule over a query' USING ERRCODE = 'foreign_key_violation'::"pg_catalog"."text", CONSTRAINT = '__rule_manual_task_in_task_vqjyrwvlhe'::"pg_catalog"."text", SCHEMA = 'shop'::"pg_catalog"."text", TABLE = 'task'::"pg_catalog"."text"; END IF;
END
$$;

REVOKE EXECUTE ON FUNCTION "shop"."__probe_manual_task_in_task_dnydgnp5t6"("shop"."__delta_olds_task_xk5m6w3fkh"[]) FROM PUBLIC;

CREATE OR REPLACE FUNCTION "shop"."__probe_task_5ni73agrol"() RETURNS "pg_catalog"."trigger"
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = "pg_catalog", "pg_temp" SET pg_plan_advice.advice = ''
AS $$
DECLARE
  "__delta_olds_task_xk5m6w3fkh" "shop"."__delta_olds_task_xk5m6w3fkh"[];
  "__selection_olds_task_at2ykazvz3" "shop"."__delta_olds_task_xk5m6w3fkh"[];
  "__selection_olds_task_5toxt7t2g7" "shop"."__delta_olds_task_xk5m6w3fkh"[];
  "__group_key_1" smallint;
  "__group_rows_1" "shop"."__delta_olds_task_xk5m6w3fkh"[];
BEGIN
  IF TG_OP = 'INSERT'::"pg_catalog"."text" THEN "__delta_olds_task_xk5m6w3fkh" := '{}'::"shop"."__delta_olds_task_xk5m6w3fkh"[]; ELSIF TG_OP = 'UPDATE'::"pg_catalog"."text" THEN IF (OLD."id", OLD."kind") <> (NEW."id", NEW."kind") THEN SELECT COALESCE("pg_catalog"."array_agg"((OLD."account", OLD."id", OLD."kind", OLD."weight")::"shop"."__delta_olds_task_xk5m6w3fkh"), '{}'::"shop"."__delta_olds_task_xk5m6w3fkh"[]) INTO "__delta_olds_task_xk5m6w3fkh"; ELSE "__delta_olds_task_xk5m6w3fkh" := '{}'::"shop"."__delta_olds_task_xk5m6w3fkh"[]; END IF; ELSIF TG_OP = 'DELETE'::"pg_catalog"."text" THEN SELECT COALESCE("pg_catalog"."array_agg"((OLD."account", OLD."id", OLD."kind", OLD."weight")::"shop"."__delta_olds_task_xk5m6w3fkh"), '{}'::"shop"."__delta_olds_task_xk5m6w3fkh"[]) INTO "__delta_olds_task_xk5m6w3fkh"; END IF;
  SELECT '{}'::"shop"."__delta_olds_task_xk5m6w3fkh"[] AS "c1", '{}'::"shop"."__delta_olds_task_xk5m6w3fkh"[] AS "c2" INTO "__selection_olds_task_at2ykazvz3", "__selection_olds_task_5toxt7t2g7";
  FOR "__group_key_1", "__group_rows_1" IN SELECT "r1"."kind" AS "c1", "pg_catalog"."array_agg"(("r1"."account", "r1"."id", "r1"."kind", "r1"."weight")::"shop"."__delta_olds_task_xk5m6w3fkh") AS "c2" FROM "pg_catalog"."unnest"("__delta_olds_task_xk5m6w3fkh") AS "r1" WHERE "r1"."kind" IN (0::smallint, 1::smallint) GROUP BY "r1"."kind" LOOP CASE "__group_key_1" WHEN 0::smallint THEN "__selection_olds_task_at2ykazvz3" := "__group_rows_1"; WHEN 1::smallint THEN "__selection_olds_task_5toxt7t2g7" := "__group_rows_1"; END CASE; END LOOP;
  IF "pg_catalog"."cardinality"("__selection_olds_task_at2ykazvz3") > 0 THEN PERFORM "shop"."__probe_automatic_task_in_task_ytydx24o4i"("__selection_olds_task_at2ykazvz3"); END IF;
  IF "pg_catalog"."cardinality"("__selection_olds_task_5toxt7t2g7") > 0 THEN PERFORM "shop"."__probe_manual_task_in_task_dnydgnp5t6"("__selection_olds_task_5toxt7t2g7"); END IF;
  RETURN NEW;
END
$$;

REVOKE EXECUTE ON FUNCTION "shop"."__probe_task_5ni73agrol"() FROM PUBLIC;

CREATE CONSTRAINT TRIGGER "__row_probe"
  AFTER INSERT OR UPDATE OF "task" ON "shop"."automatic_task"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION "shop"."__probe_automatic_task_4seby3iovz"();

CREATE CONSTRAINT TRIGGER "__row_probe"
  AFTER INSERT OR UPDATE OF "task" ON "shop"."manual_task"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION "shop"."__probe_manual_task_kitkpv3cda"();

CREATE CONSTRAINT TRIGGER "__row_probe"
  AFTER UPDATE OF "id", "kind" OR DELETE ON "shop"."task"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION "shop"."__probe_task_5ni73agrol"();

CREATE OR REPLACE FUNCTION "shop"."__immutable_booking_kpeqb4lmwm"() RETURNS "pg_catalog"."trigger"
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = "pg_catalog", "pg_temp" SET pg_plan_advice.advice = ''
AS $$
BEGIN
  IF TG_OP = 'TRUNCATE'::"pg_catalog"."text" THEN RAISE EXCEPTION 'a TRUNCATE of an immutable relation removes its rows' USING ERRCODE = 'insufficient_privilege'::"pg_catalog"."text", SCHEMA = TG_TABLE_SCHEMA, TABLE = TG_TABLE_NAME, HINT = 'declare mutable(Booking) among the schema''s rules: a closed relation''s facts are never removed'::"pg_catalog"."text"; ELSIF TG_OP = 'DELETE'::"pg_catalog"."text" THEN RAISE EXCEPTION 'a DELETE of an immutable relation removes its row' USING ERRCODE = 'insufficient_privilege'::"pg_catalog"."text", SCHEMA = TG_TABLE_SCHEMA, TABLE = TG_TABLE_NAME, HINT = 'declare mutable(Booking) among the schema''s rules: a closed relation''s facts are never removed'::"pg_catalog"."text"; END IF;
  IF "pg_catalog"."record_image_ne"((OLD."room", OLD."during", OLD."id"), (NEW."room", NEW."during", NEW."id")) THEN RAISE EXCEPTION 'an UPDATE of an immutable relation changes its row' USING ERRCODE = 'insufficient_privilege'::"pg_catalog"."text", SCHEMA = TG_TABLE_SCHEMA, TABLE = TG_TABLE_NAME, HINT = 'declare mutable(Booking) among the schema''s rules, or insert a fact that supersedes it'::"pg_catalog"."text"; END IF;
  RETURN NEW;
END
$$;

REVOKE EXECUTE ON FUNCTION "shop"."__immutable_booking_kpeqb4lmwm"() FROM PUBLIC;

CREATE TRIGGER "__immutable"
  BEFORE UPDATE OR DELETE ON "shop"."booking"
  FOR EACH ROW EXECUTE FUNCTION "shop"."__immutable_booking_kpeqb4lmwm"();

CREATE TRIGGER "__immutable_truncate"
  BEFORE TRUNCATE ON "shop"."booking"
  FOR EACH STATEMENT EXECUTE FUNCTION "shop"."__immutable_booking_kpeqb4lmwm"();

-- The full violation query of law __automatic_task_in_task_mvqtbp22pm.
DO $$
BEGIN
  PERFORM 1 FROM (SELECT "r1"."c13" FROM (SELECT DISTINCT "r2"."task" FROM "shop"."automatic_task" AS "r2" WHERE NOT EXISTS (SELECT 1 FROM (SELECT "r4"."id" FROM "shop"."task" AS "r4" WHERE "r4"."id" = "r2"."task" AND "r4"."kind" = 0::smallint OFFSET 0) AS "r3"("c12"))) AS "r1"("c13")) AS "found"; IF FOUND THEN RAISE EXCEPTION 'law __automatic_task_in_task_mvqtbp22pm is violated by existing rows' USING ERRCODE = 'integrity_constraint_violation'::"pg_catalog"."text", CONSTRAINT = '__automatic_task_in_task_mvqtbp22pm'::"pg_catalog"."text"; END IF;
END
$$;

-- The full violation query of law __manual_task_in_task_f34dsonifp.
DO $$
BEGIN
  PERFORM 1 FROM (SELECT "r5"."c13" FROM (SELECT DISTINCT "r6"."task" FROM "shop"."manual_task" AS "r6" WHERE NOT EXISTS (SELECT 1 FROM (SELECT "r8"."id" FROM "shop"."task" AS "r8" WHERE "r8"."id" = "r6"."task" AND "r8"."kind" = 1::smallint OFFSET 0) AS "r7"("c12"))) AS "r5"("c13")) AS "found"; IF FOUND THEN RAISE EXCEPTION 'law __manual_task_in_task_f34dsonifp is violated by existing rows' USING ERRCODE = 'integrity_constraint_violation'::"pg_catalog"."text", CONSTRAINT = '__manual_task_in_task_f34dsonifp'::"pg_catalog"."text"; END IF;
END
$$;

COMMENT ON FUNCTION "shop"."__probe_automatic_task_in_task_ydegasqvn6"("shop"."__delta_news_automatic_task_o3nmbfxmhv"[]) IS 'the row probe of rule AutomaticTask(task) in Task(id) where Logic.eq(kind, "Automatic") over the rows a write adds to AutomaticTask';

COMMENT ON FUNCTION "shop"."__probe_automatic_task_4seby3iovz"() IS 'row probe of AutomaticTask';

COMMENT ON FUNCTION "shop"."__probe_automatic_task_in_task_ytydx24o4i"("shop"."__delta_olds_task_xk5m6w3fkh"[]) IS 'the row probe of rule AutomaticTask(task) in Task(id) where Logic.eq(kind, "Automatic") over the rows a write removes from Task';

COMMENT ON FUNCTION "shop"."__probe_manual_task_in_task_fsncy2aplm"("shop"."__delta_news_manual_task_ndgblpy35s"[]) IS 'the row probe of rule ManualTask(task) in Task(id) where Logic.eq(kind, "Manual") over the rows a write adds to ManualTask';

COMMENT ON FUNCTION "shop"."__probe_manual_task_kitkpv3cda"() IS 'row probe of ManualTask';

COMMENT ON FUNCTION "shop"."__probe_manual_task_in_task_dnydgnp5t6"("shop"."__delta_olds_task_xk5m6w3fkh"[]) IS 'the row probe of rule ManualTask(task) in Task(id) where Logic.eq(kind, "Manual") over the rows a write removes from Task';

COMMENT ON FUNCTION "shop"."__probe_task_5ni73agrol"() IS 'row probe of Task';

COMMENT ON FUNCTION "shop"."__immutable_booking_kpeqb4lmwm"() IS 'immutability guard of Booking';
