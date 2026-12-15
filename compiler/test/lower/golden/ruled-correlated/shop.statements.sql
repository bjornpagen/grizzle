SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__ezlgrk6zqxsgpxlpjesq7mett3gve655wju4itrlkhdfje24vava AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 ORDER BY g__0."name", g__0."sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Review__pkey") NO_GATHER(g__0)'; PREPARE s__wz5yks4t7lmjt2ts2rv6kfv7inqligpdwjhrkudg7d2mxih7nssa("Shop"."Sku") AS SELECT g__0."author" AS "author", g__0."body" AS "body" FROM "Shop"."Review" AS g__0 WHERE g__0."sku" = $1::"Shop"."Sku" ORDER BY g__0."author";
<<<<<<< b2786255986217be40918c801099ad0c28f91159:compiler/test/lower/golden/ruled-correlated/shop.statements.sql
<<<<<<< 52f349db3dd425ebe5af6aeddfcc1957f4c15174:compiler/test/lower/golden/ruled-correlated/shop.statements.sql
SET pg_plan_advice.advice = E''; PREPARE s__4tcny5u5f53rz5evndvjne7zcd633hf3as2j62of4uqin6lmc5wq("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__nd4c67nbq3x75cyfcviuiibshj3lbtzoqojsubh43ctgd6dnx7lq($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__6ylkuay4iiigqjx3qkpjni374heod2k3wvuqbysrvw5weoxwa3rq(text, text, "Shop"."Sku") AS SELECT * FROM "__grizzle__Shop".w__vtharbobps2nvqgk77sf4e4ep2p5yfdjr7jcuovk4mtcjgcuwv5a($1::text, $2::text, $3::"Shop"."Sku") AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__ig4n2gmxmh73trczzly6pvt76nxl6m4cazclaefc3xdyumnhulfq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__y2rqpma7xpgfqefkhfr3j3gs7jc662hm5zlfytzkbygnnvxndfja($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__rfc2vdpgtij4ppmkuge2io55mkgtuisuy3o452k4qnxiqxlozjlq(text, text, "Shop"."Sku") AS SELECT * FROM "__grizzle__Shop".w__mrcyasccou2f7i7abpebmjqk2fr747xdn2deuimkhyuxbmz6rtrq($1::text, $2::text, $3::"Shop"."Sku") AS __c;
>>>>>>> 68786c0ce7d1f583a09824a8bbc754e0b4f85675:compiler/lower/test/golden/ruled-correlated/shop.statements.sql
=======
SET pg_plan_advice.advice = E''; PREPARE s__4fal6ixyzeiqusejzceaymfztltjpxiyddmfezxschi7psxetoea("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__iy3xnz4eh5l2oxsywgartkmhoxxhfjwdfkws5yvwpjxncyrevtla($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__rfc2vdpgtij4ppmkuge2io55mkgtuisuy3o452k4qnxiqxlozjlq(text, text, "Shop"."Sku") AS SELECT * FROM "__grizzle__Shop".w__mrcyasccou2f7i7abpebmjqk2fr747xdn2deuimkhyuxbmz6rtrq($1::text, $2::text, $3::"Shop"."Sku") AS __c;
>>>>>>> 2ef411545a0ae1f33b9dbb2e937f4e5bfa48be86:compiler/lower/test/golden/ruled-correlated/shop.statements.sql
