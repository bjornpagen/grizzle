SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__ezlgrk6zqxsgpxlpjesq7mett3gve655wju4itrlkhdfje24vava AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 ORDER BY g__0."name", g__0."sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Review__pkey") NO_GATHER(g__0)'; PREPARE s__wz5yks4t7lmjt2ts2rv6kfv7inqligpdwjhrkudg7d2mxih7nssa("Shop"."Sku") AS SELECT g__0."author" AS "author", g__0."body" AS "body" FROM "Shop"."Review" AS g__0 WHERE g__0."sku" = $1::"Shop"."Sku" ORDER BY g__0."author";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 52f349db3dd425ebe5af6aeddfcc1957f4c15174:.jjconflict-side-1/compiler/lower/test/golden/stored-derived/shop.statements.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
SET pg_plan_advice.advice = E''; PREPARE s__mfvltcmttykhu6z77q47nnqxgfdzov7vlswx3ml2qzkuh66kxqqq("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__2s4q4htxy66hdaf525sksasbs6lem5z5lgxo2sgu4oboiihvzuva($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__qo4uqnv4e7xy7hmug3ife5claahr2cetythsdq2xtpmq2zwmqobq("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__uifrobpuubxwk35245bepvqx5mvprqnupiwwzoq6lwxhi3kqitiq($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__tyz55k5y2ftjullccnc423hclhpr46ekhp4xnfwh2uze72hoyyeq("__grizzle__Shop"."t__ylhgg2x7h7rabkrrpwmvb5vf7vteo4rgjxghvu5tnpksrz5oxvca"[]) AS SELECT * FROM "__grizzle__Shop".w__n43hpm4jww7g3psapc7mamqb5cwyw3rydi5d5jandin7cbeo3bma($1::"__grizzle__Shop".t__ylhgg2x7h7rabkrrpwmvb5vf7vteo4rgjxghvu5tnpksrz5oxvca[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__tk5lrlhyojuyxaja7wsqrn7grj4jfnolumrxryvrlwp6na3gjx2q("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__lum6czjnqjcnfk67dtmokh7xagotautwpstprrvuvj6n3cq3srpq($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
SET pg_plan_advice.advice = E''; PREPARE s__j4lftwznnoruksebftxwowkfjbillfchkaymghuz76yeyt54wrsq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__4po6m2btch6qlmxrud4lemgzn6dsdh7ilq6hp2p35zd4u7etxafa($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__fu27i6vnlhryjah65g72y5blzh3vr7v7w6cylmqsjns2r3psif5a(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__rumcbl43rm67d3rplz473iqowpkwzkns5pkx53v7poixzt6js2ra($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__loxedat3dlu4b4q6yb2hntqc6xpxcsylzb7caortfffcedp3dahq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__6vbtvl7xrjuuzucr25sgh6mgzbz5ie57fa4h2axtvtkxtogirlkq($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__ws7baqjrdoevlf53zqlrszveh3bswlial344sj7wsv3dgbal27oq(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__ws3ilsy2u4latyvbx7xreog3e23urle2ksayzs5wcn7tne4oer4q($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
>>>>>>> 68786c0ce7d1f583a09824a8bbc754e0b4f85675:compiler/lower/test/golden/stored-derived/shop.statements.sql
SET pg_plan_advice.advice = E''; PREPARE s__aurvzcxrefsa3wcfjqo4n7y2yfmi6vfx6mddc3zq7grlrupdzlba("Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__wtfqhtc4vroyksgezzcwvjmq26nctqokjr5x5v2ivexgvxj5qrma($1::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__hnfkn2rgmraha3jae6v6fcnokf4enejcwliqehtvjxfqmbtu6qgq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__umqp62fdtngvt2sllanvgzushysuyh2sbhvojautyo5bk7hou5ka($1::text[], $2::"Shop"."Sku"[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
SET pg_plan_advice.advice = E''; PREPARE s__aanakkmwmwgu6q6jtw5rmf5e2eb77prkseopim3az4lb3hj56xvq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__oayeyx5h3jfixcwz4wldo7ou5p7hmqoxpdfhekehkvrzc2iad6na($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__fu27i6vnlhryjah65g72y5blzh3vr7v7w6cylmqsjns2r3psif5a(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__rumcbl43rm67d3rplz473iqowpkwzkns5pkx53v7poixzt6js2ra($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__mrk47l4zowbfn4vpycx6el2lbrwu7jcuftsnxeoze7aw3blprepq("Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__i2l2qre72ozngintzixxhufprvrptczc6xaqkowkgcv7rllwdnja($1::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__q7k63e2cslaedbcv7ypfq627mph6pmq6sdnxzrwpbfttmuoq7znq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__2kfelwu42kzkoi36gvssyqhgm3sxkgdp4ns64usrn6i6tqyqsofa($1::text[], $2::"Shop"."Sku"[]) AS __c;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
