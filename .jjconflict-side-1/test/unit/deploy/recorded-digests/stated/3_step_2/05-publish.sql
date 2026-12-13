ALTER TABLE "shop"."account" ADD CONSTRAINT "__account_key_name_sevfzl4hs3" UNIQUE USING INDEX "__account_key_name_sevfzl4hs3";

REVOKE ALL ON TABLE "shop"."booking" FROM PUBLIC;

REVOKE ALL ON DOMAIN "shop"."__domain_iuw2cft7it", "shop"."priority" FROM PUBLIC;

DROP TRIGGER "__immutable" ON "shop"."task";

ALTER TABLE "shop"."task" RESET (autovacuum_freeze_min_age);

DROP FUNCTION "shop"."__immutable_task_xm3egppbou"() RESTRICT;

COMMENT ON CONSTRAINT "__account_key_name_sevfzl4hs3" ON "shop"."account" IS 'key Account(name)';
