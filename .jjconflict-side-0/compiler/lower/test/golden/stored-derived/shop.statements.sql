SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__ezlgrk6zqxsgpxlpjesq7mett3gve655wju4itrlkhdfje24vava AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 ORDER BY g__0."name", g__0."sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Review__pkey") NO_GATHER(g__0)'; PREPARE s__wz5yks4t7lmjt2ts2rv6kfv7inqligpdwjhrkudg7d2mxih7nssa("Shop"."Sku") AS SELECT g__0."author" AS "author", g__0."body" AS "body" FROM "Shop"."Review" AS g__0 WHERE g__0."sku" = $1::"Shop"."Sku" ORDER BY g__0."author";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/stored-derived/shop.statements.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/stored-derived/shop.statements.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
SET pg_plan_advice.advice = E''; PREPARE s__mfvltcmttykhu6z77q47nnqxgfdzov7vlswx3ml2qzkuh66kxqqq("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__2s4q4htxy66hdaf525sksasbs6lem5z5lgxo2sgu4oboiihvzuva($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__qo4uqnv4e7xy7hmug3ife5claahr2cetythsdq2xtpmq2zwmqobq("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__uifrobpuubxwk35245bepvqx5mvprqnupiwwzoq6lwxhi3kqitiq($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__tyz55k5y2ftjullccnc423hclhpr46ekhp4xnfwh2uze72hoyyeq("__grizzle__Shop"."t__ylhgg2x7h7rabkrrpwmvb5vf7vteo4rgjxghvu5tnpksrz5oxvca"[]) AS SELECT * FROM "__grizzle__Shop".w__n43hpm4jww7g3psapc7mamqb5cwyw3rydi5d5jandin7cbeo3bma($1::"__grizzle__Shop".t__ylhgg2x7h7rabkrrpwmvb5vf7vteo4rgjxghvu5tnpksrz5oxvca[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__tk5lrlhyojuyxaja7wsqrn7grj4jfnolumrxryvrlwp6na3gjx2q("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__lum6czjnqjcnfk67dtmokh7xagotautwpstprrvuvj6n3cq3srpq($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/stored-derived/shop.statements.sql
=======
SET pg_plan_advice.advice = E''; PREPARE s__j4lftwznnoruksebftxwowkfjbillfchkaymghuz76yeyt54wrsq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__4po6m2btch6qlmxrud4lemgzn6dsdh7ilq6hp2p35zd4u7etxafa($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__fu27i6vnlhryjah65g72y5blzh3vr7v7w6cylmqsjns2r3psif5a(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__rumcbl43rm67d3rplz473iqowpkwzkns5pkx53v7poixzt6js2ra($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__aurvzcxrefsa3wcfjqo4n7y2yfmi6vfx6mddc3zq7grlrupdzlba("Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__wtfqhtc4vroyksgezzcwvjmq26nctqokjr5x5v2ivexgvxj5qrma($1::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__hnfkn2rgmraha3jae6v6fcnokf4enejcwliqehtvjxfqmbtu6qgq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__umqp62fdtngvt2sllanvgzushysuyh2sbhvojautyo5bk7hou5ka($1::text[], $2::"Shop"."Sku"[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/stored-derived/shop.statements.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
