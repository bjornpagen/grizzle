ALTER TABLE "shop"."automatic_task" ALTER COLUMN "budget" TYPE "shop"."__domain_iuw2cft7it" USING "budget"::"shop"."__domain_iuw2cft7it";

CREATE TABLE "shop"."booking" (
  "room" "shop"."__domain_gajpnwlokh" NOT NULL,
  "during" "pg_catalog"."int4range" NOT NULL,
  "id" "shop"."__domain_gajpnwlokh" NOT NULL,
  CONSTRAINT "__booking_pk_tzyi2pgieq" PRIMARY KEY ("room", "during" WITHOUT OVERLAPS),
  CONSTRAINT "__booking_during_range_ifjmkoftm6" CHECK ((NOT "pg_catalog"."isempty"("during") AND NOT "pg_catalog"."lower_inf"("during") AND NOT "pg_catalog"."upper_inf"("during") AND "pg_catalog"."lower_inc"("during") AND NOT "pg_catalog"."upper_inc"("during")) IS TRUE)
);

-- grizzle: placeholder: every existing row of "shop"."task" needs a value for the new column "weight" (integer); replace the placeholder below with it, or with any value and compute the real one by an UPDATE written right after the SET CONSTRAINTS ALL IMMEDIATE below, which every data step follows; then delete this line.
ALTER TABLE "shop"."task"
  ADD COLUMN "weight" integer DEFAULT __GRIZZLE_PLACEHOLDER__ NOT NULL,
  ADD COLUMN "__id_ivv67ion3u" "pg_catalog"."uuid" GENERATED ALWAYS AS (CASE WHEN "kind" = 0::smallint THEN "id" END) STORED,
  ADD COLUMN "__id_7vuykwvudu" "pg_catalog"."uuid" GENERATED ALWAYS AS (CASE WHEN "kind" = 1::smallint THEN "id" END) STORED;
ALTER TABLE "shop"."task" ALTER COLUMN "weight" DROP DEFAULT;

DO $$
DECLARE
  "recorded" "pg_catalog"."text";
  "dropping" "pg_catalog"."text";
BEGIN
  SELECT "pg_catalog"."set_config"('grizzle.guards'::"pg_catalog"."text", COALESCE("pg_catalog"."string_agg"(DISTINCT "pg_catalog"."concat_ws"(':'::"pg_catalog"."text", "g"."tgrelid"::"pg_catalog"."text", "g"."tgfoid"::"pg_catalog"."text", "g"."tgname"::"pg_catalog"."text"), ','::"pg_catalog"."text" ORDER BY "pg_catalog"."concat_ws"(':'::"pg_catalog"."text", "g"."tgrelid"::"pg_catalog"."text", "g"."tgfoid"::"pg_catalog"."text", "g"."tgname"::"pg_catalog"."text")), ''::"pg_catalog"."text"), true), COALESCE("pg_catalog"."string_agg"(DISTINCT "pg_catalog"."format"('DROP TRIGGER %I ON %I.%I'::"pg_catalog"."text", "g"."tgname", "n"."nspname", "c"."relname"), '; '::"pg_catalog"."text" ORDER BY "pg_catalog"."format"('DROP TRIGGER %I ON %I.%I'::"pg_catalog"."text", "g"."tgname", "n"."nspname", "c"."relname")), 'SELECT'::"pg_catalog"."text") INTO "recorded", "dropping" FROM "pg_catalog"."pg_trigger" AS "g" JOIN "pg_catalog"."pg_class" AS "c" ON "c"."oid" = "g"."tgrelid" JOIN "pg_catalog"."pg_namespace" AS "n" ON "n"."oid" = "c"."relnamespace" WHERE "g"."tgname" = ANY (ARRAY['__immutable'::"pg_catalog"."name", '__immutable_truncate'::"pg_catalog"."name"]::"pg_catalog"."name"[]) AND "g"."tgrelid" = ANY (ARRAY['"shop"."account"'::"pg_catalog"."regclass", '"shop"."automatic_task"'::"pg_catalog"."regclass", '"shop"."manual_task"'::"pg_catalog"."regclass", '"shop"."task"'::"pg_catalog"."regclass"]::"pg_catalog"."regclass"[]);
  EXECUTE "dropping";
END
$$;

SET CONSTRAINTS ALL IMMEDIATE;

-- grizzle: reviewer re-check: every rule over a closed relation checked and every stored relation over one made again, which grizzle migrate runs only where a statement of your own stands in this file.
DO $$
BEGIN
  PERFORM 1 FROM (SELECT "r12"."c13" FROM (SELECT DISTINCT "r1"."task" FROM "shop"."automatic_task" AS "r1" WHERE NOT EXISTS (SELECT 1 FROM (SELECT "r5"."id" FROM "shop"."task" AS "r5" WHERE "r5"."id" = "r1"."task" AND "r5"."kind" = 0::smallint OFFSET 0) AS "r11"("c12"))) AS "r12"("c13")) AS "found"; IF FOUND THEN RAISE EXCEPTION 'law __automatic_task_in_task_mvqtbp22pm is violated by existing rows' USING ERRCODE = 'integrity_constraint_violation'::"pg_catalog"."text", CONSTRAINT = '__automatic_task_in_task_mvqtbp22pm'::"pg_catalog"."text"; END IF; PERFORM 1 FROM (SELECT "r12"."c13" FROM (SELECT DISTINCT "r1"."task" FROM "shop"."manual_task" AS "r1" WHERE NOT EXISTS (SELECT 1 FROM (SELECT "r5"."id" FROM "shop"."task" AS "r5" WHERE "r5"."id" = "r1"."task" AND "r5"."kind" = 1::smallint OFFSET 0) AS "r11"("c12"))) AS "r12"("c13")) AS "found"; IF FOUND THEN RAISE EXCEPTION 'law __manual_task_in_task_f34dsonifp is violated by existing rows' USING ERRCODE = 'integrity_constraint_violation'::"pg_catalog"."text", CONSTRAINT = '__manual_task_in_task_f34dsonifp'::"pg_catalog"."text"; END IF;
END
$$;

ALTER TABLE "shop"."task"
  ADD CONSTRAINT "weight_non_negative" CHECK (("weight" >= 0) IS TRUE) NOT VALID,
  ADD CONSTRAINT "__task_fk_id_wse47ev57p" FOREIGN KEY ("__id_ivv67ion3u") REFERENCES "shop"."automatic_task" ("task") MATCH SIMPLE DEFERRABLE INITIALLY DEFERRED NOT VALID,
  ADD CONSTRAINT "__task_fk_id_733w36cz6l" FOREIGN KEY ("__id_7vuykwvudu") REFERENCES "shop"."manual_task" ("task") MATCH SIMPLE DEFERRABLE INITIALLY DEFERRED NOT VALID;

DO $$
DECLARE
  "restoring" "pg_catalog"."text";
BEGIN
  SELECT COALESCE("pg_catalog"."string_agg"(DISTINCT "pg_catalog"."format"(CASE "pg_catalog"."split_part"("r"."guard", ':'::"pg_catalog"."text", 3) WHEN '__immutable'::"pg_catalog"."text" THEN 'CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I.%I FOR EACH ROW EXECUTE FUNCTION %I.%I()'::"pg_catalog"."text" ELSE 'CREATE TRIGGER %I BEFORE TRUNCATE ON %I.%I FOR EACH STATEMENT EXECUTE FUNCTION %I.%I()'::"pg_catalog"."text" END, "pg_catalog"."split_part"("r"."guard", ':'::"pg_catalog"."text", 3), "n"."nspname", "c"."relname", "pn"."nspname", "p"."proname"), '; '::"pg_catalog"."text" ORDER BY "pg_catalog"."format"(CASE "pg_catalog"."split_part"("r"."guard", ':'::"pg_catalog"."text", 3) WHEN '__immutable'::"pg_catalog"."text" THEN 'CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I.%I FOR EACH ROW EXECUTE FUNCTION %I.%I()'::"pg_catalog"."text" ELSE 'CREATE TRIGGER %I BEFORE TRUNCATE ON %I.%I FOR EACH STATEMENT EXECUTE FUNCTION %I.%I()'::"pg_catalog"."text" END, "pg_catalog"."split_part"("r"."guard", ':'::"pg_catalog"."text", 3), "n"."nspname", "c"."relname", "pn"."nspname", "p"."proname")), 'SELECT'::"pg_catalog"."text") INTO "restoring" FROM "pg_catalog"."unnest"("pg_catalog"."string_to_array"("pg_catalog"."current_setting"('grizzle.guards'::"pg_catalog"."text"), ','::"pg_catalog"."text")) AS "r"("guard") JOIN "pg_catalog"."pg_class" AS "c" ON "c"."oid" = "pg_catalog"."split_part"("r"."guard", ':'::"pg_catalog"."text", 1)::"pg_catalog"."oid" JOIN "pg_catalog"."pg_namespace" AS "n" ON "n"."oid" = "c"."relnamespace" JOIN "pg_catalog"."pg_proc" AS "p" ON "p"."oid" = "pg_catalog"."split_part"("r"."guard", ':'::"pg_catalog"."text", 2)::"pg_catalog"."oid" JOIN "pg_catalog"."pg_namespace" AS "pn" ON "pn"."oid" = "p"."pronamespace";
  EXECUTE "restoring";
END
$$;

COMMENT ON CONSTRAINT "__booking_pk_tzyi2pgieq" ON "shop"."booking" IS 'primary key of Booking';

COMMENT ON CONSTRAINT "__booking_during_range_ifjmkoftm6" ON "shop"."booking" IS 'range shape check of Booking.during';

COMMENT ON COLUMN "shop"."task"."__id_ivv67ion3u" IS 'id where Logic.eq(kind, "Automatic")';

COMMENT ON COLUMN "shop"."task"."__id_7vuykwvudu" IS 'id where Logic.eq(kind, "Manual")';

COMMENT ON CONSTRAINT "__task_fk_id_wse47ev57p" ON "shop"."task" IS 'foreign key Task(id where Logic.eq(kind, "Automatic")) to AutomaticTask(task)';

COMMENT ON CONSTRAINT "__task_fk_id_733w36cz6l" ON "shop"."task" IS 'foreign key Task(id where Logic.eq(kind, "Manual")) to ManualTask(task)';
