SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__ezlgrk6zqxsgpxlpjesq7mett3gve655wju4itrlkhdfje24vava AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 ORDER BY g__0."name", g__0."sku";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 52f349db3dd425ebe5af6aeddfcc1957f4c15174:.jjconflict-side-1/compiler/lower/test/golden/added-strata/shop.statements.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E''; PREPARE s__qeavq77wdkfuqqt6d6nhvk6ckvkctw4ervhddhlat7tbo7w4kwxa("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__fn3bieuqik4626f6r4t4dezmoczl4nyplf4iynfk24v4xf5qobba($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__afzwan65qidqxwe5vd6yal42bfe7nhmnimejkwtbendab4knnkpq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__wvhyp5hqqou2apc5puk3rodflwgohvlzwpuz3kz6mzro5raukuha($1::text[], $2::"Shop"."Sku"[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
SET pg_plan_advice.advice = E''; PREPARE s__w6vn5a5343l7mb6hm2acb6p6zju3bhyezwnnjgyvc3hahlc6gxuq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__tyi3d2y3z2avukqc77lqdtla4kemg3nym3x4fjlutnjxzduf7mfq($1::text[], $2::"Shop"."Sku"[]) AS __c;
>>>>>>> 68786c0ce7d1f583a09824a8bbc754e0b4f85675:compiler/lower/test/golden/added-strata/shop.statements.sql
=======
SET pg_plan_advice.advice = E''; PREPARE s__qeavq77wdkfuqqt6d6nhvk6ckvkctw4ervhddhlat7tbo7w4kwxa("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__fn3bieuqik4626f6r4t4dezmoczl4nyplf4iynfk24v4xf5qobba($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
SET pg_plan_advice.advice = E''; PREPARE s__qeavq77wdkfuqqt6d6nhvk6ckvkctw4ervhddhlat7tbo7w4kwxa("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__fn3bieuqik4626f6r4t4dezmoczl4nyplf4iynfk24v4xf5qobba($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
