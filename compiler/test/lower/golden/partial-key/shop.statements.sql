SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__ezlgrk6zqxsgpxlpjesq7mett3gve655wju4itrlkhdfje24vava AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 ORDER BY g__0."name", g__0."sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Review__pkey") NO_GATHER(g__0)'; PREPARE s__wz5yks4t7lmjt2ts2rv6kfv7inqligpdwjhrkudg7d2mxih7nssa("Shop"."Sku") AS SELECT g__0."author" AS "author", g__0."body" AS "body" FROM "Shop"."Review" AS g__0 WHERE g__0."sku" = $1::"Shop"."Sku" ORDER BY g__0."author";
<<<<<<< 52f349db3dd425ebe5af6aeddfcc1957f4c15174:compiler/test/lower/golden/partial-key/shop.statements.sql
=======
SET pg_plan_advice.advice = E''; PREPARE s__ws7baqjrdoevlf53zqlrszveh3bswlial344sj7wsv3dgbal27oq(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__ws3ilsy2u4latyvbx7xreog3e23urle2ksayzs5wcn7tne4oer4q($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
>>>>>>> 68786c0ce7d1f583a09824a8bbc754e0b4f85675:compiler/lower/test/golden/stored-fill/shop.statements.sql
