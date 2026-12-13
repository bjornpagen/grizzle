SELECT "pg_catalog"."pg_advisory_xact_lock"(5448515225636816524::bigint);
CREATE EXTENSION IF NOT EXISTS "btree_gist" SCHEMA "public";

CREATE FUNCTION "shop"."__priority_names_4swuyckjxj"() RETURNS "pg_catalog"."name"[]
LANGUAGE sql IMMUTABLE PARALLEL SAFE
RETURN '{"low","high"}'::"pg_catalog"."name"[];

REVOKE ALL ON FUNCTION "shop"."__priority_names_4swuyckjxj"() FROM PUBLIC;

CREATE FUNCTION "shop"."__priority_live_2jw7j7cjyu"() RETURNS bit varying
LANGUAGE sql IMMUTABLE PARALLEL SAFE
RETURN X'C0'::bit varying;

REVOKE ALL ON FUNCTION "shop"."__priority_live_2jw7j7cjyu"() FROM PUBLIC;

CREATE DOMAIN "shop"."priority" AS smallint CONSTRAINT "check" CHECK (VALUE IS NOT DISTINCT FROM NULL OR (CASE WHEN VALUE >= 0 AND VALUE < 8 THEN "pg_catalog"."get_bit"("shop"."__priority_live_2jw7j7cjyu"(), VALUE::integer) = 1 ELSE false END) IS TRUE);

CREATE DOMAIN "shop"."__domain_iuw2cft7it" AS bigint CONSTRAINT "check" CHECK (VALUE IS NOT DISTINCT FROM NULL OR (VALUE >= 1::bigint) IS TRUE);

CREATE TYPE "shop"."__delta_news_automatic_task_o3nmbfxmhv" AS ("budget" bigint, "task" "pg_catalog"."uuid", "__count" smallint);

REVOKE ALL ON TYPE "shop"."__delta_news_automatic_task_o3nmbfxmhv" FROM PUBLIC;

CREATE TYPE "shop"."__delta_news_manual_task_ndgblpy35s" AS ("operator" "pg_catalog"."text" COLLATE "pg_catalog"."pg_c_utf8", "task" "pg_catalog"."uuid", "__count" smallint);

REVOKE ALL ON TYPE "shop"."__delta_news_manual_task_ndgblpy35s" FROM PUBLIC;

CREATE TYPE "shop"."__delta_olds_task_xk5m6w3fkh" AS ("account" "pg_catalog"."uuid", "id" "pg_catalog"."uuid", "kind" smallint, "weight" integer);

REVOKE ALL ON TYPE "shop"."__delta_olds_task_xk5m6w3fkh" FROM PUBLIC;

COMMENT ON FUNCTION "shop"."__priority_names_4swuyckjxj"() IS 'names of roster Priority (98aee3aa11699d9d389bb7ede1d76c8aaea614e9328192ff174467fcaf4226b9)';

COMMENT ON FUNCTION "shop"."__priority_live_2jw7j7cjyu"() IS 'live codes of roster Priority (f80b6953419f9aa8ea93323a6d5e3f06182c57018d537842383ceca681622491)';

COMMENT ON DOMAIN "shop"."__domain_iuw2cft7it" IS 'domain of definition c7127174385081eaf669b08e8d0805ea2cecb078debeec899094c45683f22f0d';

COMMENT ON TYPE "shop"."__delta_news_automatic_task_o3nmbfxmhv" IS 'delta of news of AutomaticTask';

COMMENT ON TYPE "shop"."__delta_news_manual_task_ndgblpy35s" IS 'delta of news of ManualTask';

COMMENT ON TYPE "shop"."__delta_olds_task_xk5m6w3fkh" IS 'delta of olds of Task';
