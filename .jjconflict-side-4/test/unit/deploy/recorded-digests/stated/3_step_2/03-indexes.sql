-- grizzle: no-transaction

DROP INDEX CONCURRENTLY IF EXISTS "shop"."__account_key_name_sevfzl4hs3";

CREATE UNIQUE INDEX CONCURRENTLY "__account_key_name_sevfzl4hs3" ON "shop"."account" USING btree ("name");
