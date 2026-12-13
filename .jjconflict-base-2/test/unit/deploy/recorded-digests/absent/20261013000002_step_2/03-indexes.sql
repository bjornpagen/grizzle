-- grizzle: no-transaction

DROP INDEX CONCURRENTLY IF EXISTS "shop"."__account_key_name_sevfzl4hs3";

CREATE UNIQUE INDEX CONCURRENTLY "__account_key_name_sevfzl4hs3" ON "shop"."account" USING btree ("name");

DROP INDEX CONCURRENTLY IF EXISTS "shop"."__task_ix_id_7_vuykwvudu_hdzim3sjqd";

CREATE INDEX CONCURRENTLY "__task_ix_id_7_vuykwvudu_hdzim3sjqd" ON "shop"."task" USING btree ("__id_7vuykwvudu");

DROP INDEX CONCURRENTLY IF EXISTS "shop"."__task_ix_id_ivv_67_ion_3_u_mjfv7bp6zo";

CREATE INDEX CONCURRENTLY "__task_ix_id_ivv_67_ion_3_u_mjfv7bp6zo" ON "shop"."task" USING btree ("__id_ivv67ion3u");

COMMENT ON INDEX "shop"."__task_ix_id_7_vuykwvudu_hdzim3sjqd" IS 'btree index Task(__id_7vuykwvudu)';

COMMENT ON INDEX "shop"."__task_ix_id_ivv_67_ion_3_u_mjfv7bp6zo" IS 'btree index Task(__id_ivv67ion3u)';
